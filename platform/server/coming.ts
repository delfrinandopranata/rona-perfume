// The day on which a customer will collect a paid order, as they said it on their order page.
import { DAY, Db, day, localDay, mac, need, newId, obj, opt, s, sha } from './core.ts'
import { throttle } from './auth.ts'
import { hoursOf, openOn } from './commands/hours.ts'
import type { Env, Row } from './core.ts'
import type { Span } from './commands/hours.ts'

/** As many days as the shop names of a store's opening hours. */
const AHEAD = 14
export interface Coming { /** What the customer said, while that day has not passed. */ day: string | null; /** The store has closed on that day since. */ shut: boolean; days: { day: string; open: Span }[] }
export const comes = (o: Row) => o.state === 'open' && o.fulfil === 'pickup' && o.pay === 'paid'
/** The days to choose from: open ones, from the day the order is ready, and today only until the store closes. */
export async function coming(db: Db, o: Row, now: number): Promise<Coming> {
  const [tz, rows] = await Promise.all([db.one('SELECT tz FROM location WHERE id=?', o.location), db.all('SELECT day,begins,until FROM open_hours WHERE entity=? AND location=?', o.entity, o.location)])
  const g = JSON.parse(o.gift ?? '{}'), today = localDay(tz!.tz, now), hours = hoursOf(rows, today), from = !o.ready_at && g.promise > today ? g.promise as string : today
  const time = new Intl.DateTimeFormat('en-GB', { timeZone: tz!.tz, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(now)
  const days = Array.from({ length: AHEAD }, (_, n) => new Date(Date.parse(from) + n * DAY).toISOString().slice(0, 10)).map(d => ({ day: d, open: hours ? openOn(hours, d) : null })).filter(d => !hours || d.open && (d.day > today || time < d.open[1]))
  const said = g.coming >= today ? g.coming as string : null
  return { day: said, shut: !!said && !!hours && !openOn(hours, said), days }
}
/** Without a day the customer takes it back. The order stays theirs either way. */
export async function come(env: Env, raw: any, ip: string, now: number) {
  const i = obj({ secret: s(100, 40), day: opt(day) })(raw, ''), db = new Db(env.DB); await throttle(db, 'come:' + await mac(env, 'ip', ip), 20, 600000, now)
  const o = await db.must('ORDER', 'SELECT id,entity,location,state,fulfil,pay,ready_at,gift FROM orders WHERE lookup_hash=?', await sha(i.secret)); need(comes(o), 'COME_CLOSED')
  if (i.day) need((await coming(db, o, now)).days.some(d => d.day === i.day), 'COME_DAY')
  await db.batch([db.guard('COME_CLOSED', "EXISTS(SELECT 1 FROM orders WHERE id=? AND state='open' AND pay='paid')", o.id),
    i.day ? db.q("UPDATE orders SET gift=json_set(COALESCE(gift,'{}'),'$.coming',?) WHERE id=?", i.day, o.id) : db.q("UPDATE orders SET gift=json_remove(gift,'$.coming') WHERE id=? AND gift IS NOT NULL", o.id),
    db.q("INSERT INTO audit(id,at,entity,person,op,object) VALUES(?,?,?,'customer','order.come',?)", newId('a'), now, o.entity, o.id)])
  return { saved: true }
}
