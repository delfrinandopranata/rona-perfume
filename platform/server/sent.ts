// The customer says that they have sent the money for an open order. It is their word only: nothing counts as paid until the store has seen the money.
import { Db, mac, need, newId, obj, oneOf, opt, s, sha } from './core.ts'
import { throttle } from './auth.ts'
import type { Env, Row } from './core.ts'

/** SQL for an order that still waits for money. */
export const awaits = (o: string) => `${o}.state='open' AND ${o}.pay IN ('unpaid','part')`
/** What the customer said, while the order still waits for the money. */
export const sentOf = (o: Row): { at: number; kind: string } | null => o.state === 'open' && ['unpaid', 'part'].includes(o.pay) ? JSON.parse(o.gift ?? '{}').sent ?? null : null
/** Without a kind the customer takes it back. The time the stock is kept stays the same, so a word alone holds no goods. */
export async function sent(env: Env, raw: any, ip: string, now: number) {
  const i = obj({ secret: s(100, 40), kind: opt(oneOf('transfer', 'qris', 'duitnow')) })(raw, ''), db = new Db(env.DB); await throttle(db, 'sent:' + await mac(env, 'ip', ip), 20, 600000, now)
  const o = await db.must('ORDER', 'SELECT id,entity,state,pay,gift FROM orders WHERE lookup_hash=?', await sha(i.secret)), was = JSON.parse(o.gift ?? '{}').sent?.kind; if (was === i.kind) return { saved: true }
  if (i.kind) need(await db.one("SELECT 1 FROM merchant WHERE entity=? AND kind=? AND state='active'", o.entity, i.kind), 'INPUT', 400)
  await db.batch([db.guard('SENT_CLOSED', `EXISTS(SELECT 1 FROM orders o WHERE o.id=? AND ${awaits('o')} AND (o.expires IS NULL OR o.expires>?))`, o.id, now),
    i.kind ? db.q("UPDATE orders SET gift=json_set(COALESCE(gift,'{}'),'$.sent',json_object('at',CAST(? AS INTEGER),'kind',?)) WHERE id=?", now, i.kind, o.id) : db.q("UPDATE orders SET gift=json_remove(gift,'$.sent') WHERE id=?", o.id),
    db.q("INSERT INTO audit(id,at,entity,person,op,object) VALUES(?,?,?,'customer','order.sent',?)", newId('a'), now, o.entity, o.id)])
  return { saved: true }
}
