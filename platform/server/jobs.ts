// One bounded sweep. Every step is safe to repeat, and a missed run only delays it.
import { DAY, Db, dayIn, Fail, localDay, newId, secret } from './core.ts'
import type { Env } from './core.ts'
import { Ctx } from './bus.ts'
import { closeOrder } from './books.ts'
import { expirePoints } from './public.ts'
import { Busy, Timeout, routes, transports } from './adapters.ts'
import { confirmAllocation, ingest, stopWrites, stopped } from './commands/channels.ts'
import { keepReturns, offer, permitted, rightOf, ship, stale } from './commands/actions.ts'
import type { Mode } from './usage.ts'
import { archive } from './archive.ts'
import { forgetOld } from './retention.ts'
import { closeQuiet } from './writeback.ts'
import { cutShares } from './shares.ts'

export const systemCtx = async (env: Env, entity: string, now: number) => { const db = new Db(env.DB), e = await db.must('ENTITY', 'SELECT * FROM entity WHERE id=?', entity); return new Ctx(env, { staff: 'system', person: 'system', name: '', entity, market: e.market, currency: e.currency, grants: [], session: '', stepUp: 0, lang: 2 }, now) }
export async function sweep(env: Env, now: number, mode: Mode = 'NORMAL') {
  const db = new Db(env.DB), done = { expired: 0, sent: 0, unknown: 0, heard: 0, pulled: 0, returned: 0, archived: 0 }
  // An order that a recall put on hold runs out on the same day as any other, or its good bottles would stay reserved.
  const due = "pay IN ('unpaid','part') AND fulfil IN ('pickup','delivery') AND expires<=?1 ORDER BY expires LIMIT"
  for (const o of await db.all(`SELECT * FROM (SELECT * FROM orders WHERE state='open' AND ${due} 2) UNION ALL SELECT * FROM (SELECT * FROM orders INDEXED BY orders_open WHERE entity IN (SELECT id FROM entity) AND state='held' AND ${due} 1)`, now)) {
    const c = await systemCtx(env, o.entity, now)
    try { await closeOrder(c, o, 'expired', 'expired'); c.add("INSERT INTO audit(id,at,entity,person,op,object) VALUES(?,?,?,'system','order.expire',?)", newId('a'), now, o.entity, o.id); await db.batch(c.stmts); done.expired++ } catch (e) { if (!(e instanceof Fail)) throw e }
  }
  // Every line here runs 96 times a day, so each finds its rows through an index and none reads what is long finished.
  await db.batch([
    db.q("UPDATE approval SET state='expired' WHERE entity IN (SELECT id FROM entity) AND state='pending' AND expires<=?", now), db.q("UPDATE benefit SET state='expired' WHERE state='granted' AND expires<=?", now), db.q("DELETE FROM quote WHERE id IN (SELECT id FROM quote WHERE expires<? LIMIT 100)", now - DAY),
    // Counters are short windows. Once a day the old ones go, so the table can't grow with every address seen.
    ...(Math.floor(now / 900000) % 96 === 76 ? [db.q('DELETE FROM throttle'),
      // A replay key protects a retry, and nobody retries after two months. The oldest go a little at a time, or they would fill the database.
      db.q('DELETE FROM idem WHERE (scope,op,k) IN (SELECT scope,op,k FROM idem WHERE at<? LIMIT 5000)', now - 60 * DAY),
      // The buying list looks back four weeks. Nothing reads an older request for a product that was not there.
      db.q('DELETE FROM wanted WHERE entity IN (SELECT id FROM entity) AND at<?', now - 60 * DAY),
      // A wish is kept for a year after somebody last asked for it.
      db.q('DELETE FROM wish_ask WHERE entity IN (SELECT id FROM entity) AND at<?', now - 365 * DAY), db.q('DELETE FROM wish WHERE COALESCE(answered_at,at)<? AND NOT EXISTS(SELECT 1 FROM wish_ask a WHERE a.wish=wish.id)', now - 365 * DAY)] : []),
    db.q('DELETE FROM session WHERE expires<?', now - DAY), db.q('DELETE FROM oauth_state WHERE expires<?', now), db.q('DELETE FROM basket WHERE expires<?', now),
    db.q("UPDATE trade_parcel SET recipient_enc=NULL,problem=CASE WHEN state='sent' THEN problem ELSE 'EXPIRED' END,state=CASE WHEN state='sent' THEN 'purged' ELSE state END WHERE purge_at<=? AND recipient_enc IS NOT NULL", now),
    db.q("UPDATE connection SET grant_state='expired',mode='paused',last_error='grant expired' WHERE grant_state='verified' AND grant_expires<=?", now)])
  await endShares(env, db, now); await expireContent(db, now); await expirePoints(db, now); await closeQuiet(db, now)
  if (env.PROFILE === 'synthetic' && Math.floor(now / 900000) % 4 === 3) await exampleVisits(db, now)
  if (mode === 'NORMAL' || mode === 'REVIEW') await forgetOld(db, now)
  if (mode === 'NORMAL' || mode === 'REVIEW') Object.assign(done, await dispatch(env, now), { heard: await hear(env, now), pulled: await pull(env, now), returned: await returned(env, now) })
  // Old records leave last. A full database pauses sales, and this is what makes room again, so only the daily allowance holds it back.
  done.archived = await archive(env, now)
  return done
}
/** Goods in their last 30 days are no longer sold, so the shops have less to offer from that day. Three days back, in case a run was missed. */
async function endShares(env: Env, db: Db, now: number) {
  const ends = `l.state='released' AND l.expiry BETWEEN unixepoch()*1000+${27 * DAY} AND unixepoch()*1000+${30 * DAY}`
  for (const e of await db.all(`SELECT e.id FROM entity e WHERE EXISTS(SELECT 1 FROM lot l INDEXED BY lot_ends CROSS JOIN allocation a ON a.entity=l.entity AND a.sku=l.sku AND a.slice NOT IN ('web','pos') AND a.target>0 WHERE l.entity=e.id AND ${ends})`)) {
    const c = await systemCtx(env, e.id, now); cutShares(c, `SELECT l.sku FROM lot l INDEXED BY lot_ends WHERE l.entity=?1 AND ?2='ends' AND ${ends}`, 'ends'); await db.batch(c.stmts)
  }
}
/** Only on a site with example data, where nobody plans the week: when no time for advice is left to book, the adviser of the last one gets two a day for two weeks, at 11:00 and 15:00 on the store's clock. */
async function exampleVisits(db: Db, now: number) {
  for (const e of await db.all("SELECT id FROM entity e WHERE NOT EXISTS(SELECT 1 FROM slot INDEXED BY slot_time WHERE entity=e.id AND service='consultation' AND starts>? AND state='open' AND booked<capacity)", now)) {
    const was = await db.one("SELECT s.location,s.operator,s.langs,l.tz FROM slot s INDEXED BY slot_time JOIN location l ON l.id=s.location WHERE s.entity=? AND s.service='consultation' ORDER BY s.starts DESC,s.id LIMIT 1", e.id); if (!was) continue
    const noon = (d: number) => { const at = Date.parse(localDay(was.tz, now + d * DAY) + 'T12:00:00Z'); return at - (Date.parse(new Date(at).toLocaleString('sv-SE', { timeZone: was.tz }).replace(' ', 'T') + 'Z') - at) }
    const at = Array.from({ length: 14 }, (_, d) => [noon(d + 1) - 3600000, noon(d + 1) + 3 * 3600000]).flat().map(starts => ({ id: newId('sl'), starts }))
    await db.batch([db.q("INSERT INTO slot(id,entity,location,service,starts,langs,operator,capacity) SELECT value->>'id',?1,?2,'consultation',value->>'starts',?3,?4,1 FROM json_each(?5) v WHERE NOT EXISTS(SELECT 1 FROM slot s WHERE s.entity=?1 AND s.service='consultation' AND s.operator=?4 AND s.starts=v.value->>'starts')", e.id, was.location, was.langs, was.operator, JSON.stringify(at)),
      db.q("INSERT INTO audit(id,at,entity,person,op,object) VALUES(?,?,?,'system','slot.load',?)", newId('a'), now, e.id, was.location)])
  }
}
/** Expired creator work leaves our own pages by query. Third-party copies need a tracked takedown, and a new one when the content was approved again after the last one closed. */
async function expireContent(db: Db, now: number) {
  const asked = (since: string) => `EXISTS(SELECT 1 FROM doc t WHERE t.entity=d.entity AND t.kind='takedown' AND t.subject=d.id AND (t.state<>'closed' OR t.updated>=${since}))`, market = '(SELECT market FROM entity WHERE id=d.entity) market', mine = "d.entity IN (SELECT id FROM entity) AND d.kind IN ('creator','media')"
  // While someone writes a new version, the approved one still ends on its own last day.
  const rows = [...await db.all(`SELECT d.id,d.entity,d.kind,${market} FROM doc d INDEXED BY doc_kind WHERE ${mine} AND d.state='approved' AND d.expires<=? AND NOT ${asked('d.updated')} LIMIT 2`, now),
    ...await db.all(`SELECT d.id,d.entity,d.kind,${market} FROM doc d INDEXED BY doc_kind CROSS JOIN doc_rev r ON r.id=d.id AND r.rev=d.live_rev AND r.state='approved' WHERE ${mine} AND d.state IN ('draft','review','rejected') AND unixepoch(json_extract(r.data,'$.expires'))*1000+${DAY}<=? AND NOT ${asked('r.at')} GROUP BY d.id LIMIT 2`, now)]
  for (const d of rows)
    await db.batch([db.q("INSERT INTO doc(id,entity,kind,subject,state,rev,live_rev,data,expires,editor,reviewer,updated) VALUES(?,?,'takedown',?,'open',1,NULL,?,NULL,'system',NULL,?)", newId('dc'), d.entity, d.id, JSON.stringify({ where: d.kind === 'creator' ? 'Creator channels' : 'Marketplace and partner copies', item: d.id, verified: '', due: dayIn(d.market, now + 7 * DAY) }), now)])
}
/** `only` sends one row now, for someone who waits at the packing table. */
export async function dispatch(env: Env, now: number, only = '') {
  const db = new Db(env.DB), at = { env, now }, lease = secret(8); let sent = 0, unknown = 0
  const rows = await db.all("UPDATE outbox SET state='leased',lease=?1,lease_until=?2,attempts=attempts+1 WHERE id IN (SELECT id FROM outbox WHERE ((state IN ('queued','unknown') AND next_at<=?3) OR (state='leased' AND lease_until<?3)) AND (?4='' OR id=?4) ORDER BY next_at LIMIT 2) RETURNING *", lease, now + 60000, now, only)
  for (const b of rows) {
    const n = await db.must('CONNECTION', 'SELECT * FROM connection WHERE id=?', b.connection), t = transports[n.provider], p = JSON.parse(b.payload), c = await systemCtx(env, b.entity, now)
    const settle = async (state: string, receipt = '', next = now) => { c.guard('LEASE', 'EXISTS(SELECT 1 FROM outbox WHERE id=? AND lease=?)', b.id, lease); c.add('UPDATE outbox SET state=?,receipt=?,next_at=?,lease=NULL WHERE id=?', state, receipt, next, b.id); await db.batch(c.stmts) }
    // Rights are checked again right before sending.
    if (!t || !rightOf[b.op] || !permitted(c, n, rightOf[b.op])) { await settle('blocked', 'not permitted'); continue }
    if (b.op === 'publishAllocation' && await stopped(c, n.pool)) { await settle('blocked', 'conflict'); continue }
    // An older wish must not overwrite a newer one, however late it is tried again.
    if (await stale(c, b, p)) { await settle('dead', 'superseded'); continue }
    try {
      if (b.op !== 'publishAllocation') { const receipt = b.op === 'arrange' || b.op === 'ready' ? await ship(c, t, b.op, p) : await offer(c, t, n, b.op, p); await settle('confirmed', receipt); sent++; continue }
      // After an unknown outcome read the seller's state before sending again.
      const seen = b.attempts > 1 ? await t.readAllocation(n.id, p.item, p.variation, at) : null
      if (seen !== p.qty) await t.publishAllocation(n.id, p.item, p.variation, p.qty, b.id, at)
      confirmAllocation(c, p, p.qty); await settle('confirmed', 'vendor'); sent++
    } catch (e) {
      c.stmts = []
      // The shop said no. Asking again would get the same answer, so a person looks first.
      if (e instanceof Fail && b.op !== 'publishAllocation') { await settle('blocked', e.code); continue }
      if (b.op === 'arrange' && e instanceof Timeout) c.add("UPDATE parcel SET state='label_unknown',moved_at=? WHERE id=? AND state='packed'", now, p.parcel)
      unknown++; await settle(b.attempts >= 6 ? 'dead' : 'unknown', e instanceof Timeout ? 'timeout' : e instanceof Busy ? 'busy' : e instanceof Fail ? e.code : 'error', now + Math.min(3600000, 30000 * 2 ** b.attempts) + Math.floor(Math.random() * 10000))
    }
  }
  return { sent, unknown }
}
const trouble = (e: unknown) => e instanceof Timeout ? 'timeout, state unknown' : e instanceof Busy ? 'busy' : e instanceof Fail ? e.code : 'read failed'
// A shop takes seconds to answer. Someone may pause it, or take its rights away, in the meantime.
const PAUSED = 'CONNECTION_PAUSED', isPaused = (e: unknown) => e instanceof Fail && e.code === PAUSED
const stillLive = (c: Ctx, id: string) => c.guard(PAUSED, "EXISTS(SELECT 1 FROM connection WHERE id=? AND mode IN ('limited','monitored') AND grant_state='verified')", id)
/** Reads the order behind each stored notification. An order that was also polled is recognised line by line and reserves once. */
export async function hear(env: Env, now: number) {
  const db = new Db(env.DB); let n = 0
  for (const m of await db.all("SELECT i.* FROM connection c CROSS JOIN inbox i INDEXED BY inbox_held ON i.connection=c.id WHERE i.state IN ('new','review') AND i.state='new' AND i.kind='order' AND c.mode IN ('limited','monitored') AND c.grant_state='verified' ORDER BY i.at LIMIT 2")) {
    const x = await db.must('CONNECTION', 'SELECT * FROM connection WHERE id=?', m.connection), t = transports[x.provider]; if (!t || !JSON.parse(x.ops).includes('order_read')) continue
    const settle = (state: string) => db.q('UPDATE inbox SET state=? WHERE connection=? AND event=?', state, m.connection, m.event)
    let o
    // No answer, or no right to ask, says nothing about the order. The notification waits behind the others.
    try { o = await t.getOrder(x.id, m.ref, { env, now }) } catch (e) { if (!(e instanceof Fail || e instanceof Timeout || e instanceof Busy)) throw e; await db.batch([db.q('UPDATE inbox SET at=? WHERE connection=? AND event=?', now, m.connection, m.event), db.q('UPDATE connection SET last_error=? WHERE id=?', trouble(e), x.id)]); continue }
    const twin = o.origin !== routes[x.route].origin && await db.one('SELECT 1 FROM connection WHERE entity=? AND namespace=? AND shop=? AND origin=? AND id<>?', x.entity, x.namespace, x.shop, o.origin, x.id)
    // The shop's other storefront has its own connection and hears the same notification.
    if (twin || !o.lines.length) { await db.batch([settle('done')]); continue }
    try { const c = await systemCtx(env, x.entity, now); stillLive(c, x.id); await ingest(c, x, o); await db.batch([...c.stmts, settle('done')]); n++ } catch (e) { if (isPaused(e)) continue; if (!(e instanceof Fail)) throw e; const c = await systemCtx(env, x.entity, now); await stopWrites(c, x, e.code); await db.batch([...c.stmts, settle('review'), db.q('UPDATE connection SET last_error=? WHERE id=?', 'orders held: ' + e.code, x.id)]) }
  }
  return n
}
export async function pull(env: Env, now: number) {
  const db = new Db(env.DB); let n = 0
  for (const x of await db.all("SELECT * FROM connection WHERE mode IN ('read','shadow','limited','monitored') AND grant_state='verified' AND COALESCE(last_try,0)<? ORDER BY COALESCE(last_try,0) LIMIT 1", now - 15 * 60000)) {
    const t = transports[x.provider]; if (!t || !JSON.parse(x.ops).includes('order_read')) continue
    try {
      const page = await t.page(x.id, x.cursor, { env, now }); let ok = true
      // Read and shadow modes compare only. Reservations start in limited mode.
      if (['limited', 'monitored'].includes(x.mode)) for (const o of page.orders) { const c = await systemCtx(env, x.entity, now); try { stillLive(c, x.id); await ingest(c, x, o); await db.batch(c.stmts); n++ } catch (e) { if (isPaused(e)) return n; if (!(e instanceof Fail)) throw e; ok = false; const h = await systemCtx(env, x.entity, now); await stopWrites(h, x, e.code); await db.batch([...h.stmts, db.q("INSERT INTO inbox(connection,event,kind,ref,revision,state,at) VALUES(?,?,'order',?,0,'review',?) ON CONFLICT(connection,event) DO UPDATE SET state='review',at=excluded.at", x.id, 'held:' + o.ext + ':' + e.code, o.ext, now)]) } }
      // The cursor moves only after the whole page is stored or held for review.
      await db.batch([db.q("UPDATE connection SET cursor=?,last_ok=?,last_try=?,last_error=? WHERE id=?", page.cursor, now, now, ok ? '' : 'orders held', x.id)])
    } catch (e) { await db.batch([db.q('UPDATE connection SET last_try=?,last_error=? WHERE id=?', now, trouble(e), x.id)]) }
  }
  return n
}
/** Reads what buyers send back, one shop at a time. It opens nothing by itself: a person decides on each return. */
export async function returned(env: Env, now: number) {
  const db = new Db(env.DB), [x] = await db.all("SELECT n.*,(SELECT value FROM setting s WHERE s.entity=n.entity AND s.key='returns:'||n.id) seen FROM connection n WHERE n.mode IN ('read','shadow','limited','monitored') AND n.grant_state='verified' AND n.grant_expires>?1 AND EXISTS(SELECT 1 FROM json_each(n.ops) WHERE value='return') AND COALESCE((SELECT json_extract(value,'$.at') FROM setting s WHERE s.entity=n.entity AND s.key='returns:'||n.id),0)<?1-1700000 ORDER BY COALESCE((SELECT json_extract(value,'$.at') FROM setting s WHERE s.entity=n.entity AND s.key='returns:'||n.id),0) LIMIT 1", now)
  const t = x && transports[x.provider]; if (!t?.returns) return 0
  const was = x.seen ? JSON.parse(x.seen) : { cursor: '' }, c = await systemCtx(env, x.entity, now), keep = (cursor: string, error: string) => c.add('INSERT INTO setting(entity,key,value) VALUES(?,?,?) ON CONFLICT(entity,key) DO UPDATE SET value=excluded.value', x.entity, 'returns:' + x.id, JSON.stringify({ cursor, at: now, error }))
  let n = 0
  try { const page = await t.returns(x.id, was.cursor, { env, now }); await keepReturns(c, x, page.returns); keep(page.cursor, ''); n = page.returns.length } catch (e) { c.stmts = []; keep(was.cursor, trouble(e)) }
  await db.batch(c.stmts); return n
}
