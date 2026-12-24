// One bounded sweep. Every step is safe to repeat, and a missed run only delays it.
import { DAY, Db, Fail, newId, secret } from './core.ts'
import type { Env } from './core.ts'
import { Ctx } from './bus.ts'
import { closeOrder } from './books.ts'
import { expirePoints } from './public.ts'
import { Timeout, transports } from './adapters.ts'
import { confirmAllocation, ingest } from './commands/channels.ts'
import type { Mode } from './usage.ts'

export const systemCtx = async (env: Env, entity: string, now: number) => { const db = new Db(env.DB), e = await db.must('ENTITY', 'SELECT * FROM entity WHERE id=?', entity); return new Ctx(env, { staff: 'system', person: 'system', name: '', entity, market: e.market, currency: e.currency, grants: [], session: '', stepUp: 0, lang: 2 }, now) }
export async function sweep(env: Env, now: number, mode: Mode = 'NORMAL') {
  const db = new Db(env.DB), done = { expired: 0, sent: 0, unknown: 0, pulled: 0 }
  for (const o of await db.all("SELECT * FROM orders WHERE state='open' AND pay IN ('unpaid','part') AND fulfil IN ('pickup','delivery') AND expires<=? ORDER BY expires LIMIT 2", now)) {
    const c = await systemCtx(env, o.entity, now)
    try { await closeOrder(c, o, 'expired', 'expired'); c.add("INSERT INTO audit(id,at,entity,person,op,object) VALUES(?,?,?,'system','order.expire',?)", newId('a'), now, o.entity, o.id); await db.batch(c.stmts); done.expired++ } catch (e) { if (!(e instanceof Fail)) throw e }
  }
  await db.batch([
    db.q("UPDATE approval SET state='expired' WHERE state='pending' AND expires<=?", now), db.q("UPDATE benefit SET state='expired' WHERE state='granted' AND expires<=?", now), db.q("DELETE FROM quote WHERE id IN (SELECT id FROM quote WHERE expires<? LIMIT 100)", now - DAY),
    db.q('DELETE FROM session WHERE expires<?', now - DAY), db.q('DELETE FROM oauth_state WHERE expires<?', now), db.q('DELETE FROM basket WHERE expires<?', now),
    db.q("UPDATE trade_parcel SET recipient_enc=NULL,problem=CASE WHEN state='sent' THEN problem ELSE 'EXPIRED' END,state=CASE WHEN state='sent' THEN 'purged' ELSE state END WHERE purge_at<=? AND recipient_enc IS NOT NULL", now),
    db.q("UPDATE connection SET grant_state='expired',mode='paused',last_error='grant expired' WHERE grant_state='verified' AND grant_expires<=?", now)])
  await expireContent(db, now); await expirePoints(db, now)
  if (mode === 'NORMAL' || mode === 'REVIEW') Object.assign(done, await dispatch(env, now), { pulled: await pull(env, now) })
  return done
}
/** Expired creator work leaves our own pages by query. Third-party copies need a tracked takedown. */
async function expireContent(db: Db, now: number) {
  for (const d of await db.all("SELECT * FROM doc d WHERE kind IN ('creator','media') AND state='approved' AND expires<=? AND NOT EXISTS(SELECT 1 FROM doc t WHERE t.entity=d.entity AND t.kind='takedown' AND t.subject=d.id) LIMIT 2", now))
    await db.batch([db.q("INSERT INTO doc VALUES(?,?,'takedown',?,'open',1,NULL,?,NULL,'system',NULL,?)", newId('dc'), d.entity, d.id, JSON.stringify({ where: d.kind === 'creator' ? 'Creator channels' : 'Marketplace and partner copies', item: d.id, verified: '', due: new Date(now + 7 * DAY).toISOString().slice(0, 10) }), now)])
}
export async function dispatch(env: Env, now: number) {
  const db = new Db(env.DB), lease = secret(8); let sent = 0, unknown = 0
  const rows = await db.all("UPDATE outbox SET state='leased',lease=?1,lease_until=?2,attempts=attempts+1 WHERE id IN (SELECT id FROM outbox WHERE (state IN ('queued','unknown') AND next_at<=?3) OR (state='leased' AND lease_until<?3) ORDER BY next_at LIMIT 2) RETURNING *", lease, now + 60000, now)
  for (const b of rows) {
    const n = await db.must('CONNECTION', 'SELECT * FROM connection WHERE id=?', b.connection), t = transports[n.provider], p = JSON.parse(b.payload), c = await systemCtx(env, b.entity, now)
    const settle = async (state: string, receipt = '', next = now) => { c.guard('LEASE', 'EXISTS(SELECT 1 FROM outbox WHERE id=? AND lease=?)', b.id, lease); c.add('UPDATE outbox SET state=?,receipt=?,next_at=?,lease=NULL WHERE id=?', state, receipt, next, b.id); await db.batch(c.stmts) }
    // Rights are checked again right before sending.
    if (!t || !['limited', 'monitored'].includes(n.mode) || !JSON.parse(n.ops).includes('stock') || n.grant_state !== 'verified' || n.grant_expires <= now || b.op !== 'publishAllocation') { await settle('blocked', 'not permitted'); continue }
    try {
      // After an unknown outcome read the seller's state before sending again.
      const seen = b.attempts > 1 ? await t.readAllocation(n.id, p.item, p.variation) : null
      if (seen !== p.qty) await t.publishAllocation(n.id, p.item, p.variation, p.qty, b.id)
      confirmAllocation(c, p, p.qty); await settle('confirmed', 'vendor'); sent++
    } catch (e) { unknown++; await settle(b.attempts >= 6 ? 'dead' : 'unknown', e instanceof Timeout ? 'timeout' : 'error', now + Math.min(3600000, 30000 * 2 ** b.attempts) + Math.floor(Math.random() * 10000)) }
  }
  return { sent, unknown }
}
export async function pull(env: Env, now: number) {
  const db = new Db(env.DB); let n = 0
  for (const x of await db.all("SELECT * FROM connection WHERE mode IN ('read','shadow','limited','monitored') AND grant_state='verified' AND COALESCE(last_try,0)<? ORDER BY COALESCE(last_try,0) LIMIT 1", now - 15 * 60000)) {
    const t = transports[x.provider]; if (!t || !JSON.parse(x.ops).includes('order_read')) continue
    try {
      const page = await t.page(x.id, x.cursor); let ok = true
      // Read and shadow modes compare only. Reservations start in limited mode.
      if (['limited', 'monitored'].includes(x.mode)) for (const o of page.orders) { const c = await systemCtx(env, x.entity, now); try { await ingest(c, x, o); await db.batch(c.stmts); n++ } catch (e) { if (!(e instanceof Fail)) throw e; ok = false; await db.batch([db.q("INSERT INTO inbox VALUES(?,?,'order',?,0,'review',?) ON CONFLICT DO NOTHING", x.id, 'held:' + o.ext + ':' + e.code, o.ext, now)]) } }
      // The cursor moves only after the whole page is stored or held for review.
      await db.batch([db.q("UPDATE connection SET cursor=?,last_ok=?,last_try=?,last_error=? WHERE id=?", page.cursor, now, now, ok ? '' : 'orders held', x.id)])
    } catch (e) { await db.batch([db.q('UPDATE connection SET last_try=?,last_error=? WHERE id=?', now, e instanceof Timeout ? 'timeout, state unknown' : 'read failed', x.id)]) }
  }
  return n
}
