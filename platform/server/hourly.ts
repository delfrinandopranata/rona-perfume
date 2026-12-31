// What an hour of work sells: till sales of a store beside the hours its people recorded.
import type { Ctx } from './bus.ts'
import { DAY, localDay } from './core.ts'
import type { Row } from './core.ts'
import { before } from './commands/chores.ts'
import { monday } from './commands/roster.ts'

/** How many weeks are looked at, the one that runs now included. */
export const WEEKS = 8
/** Only whole days on which everybody's hours are known: nobody forgot to stop, and everybody in the plan recorded something. Otherwise a forgotten start would make the day look better than it was. */
export async function hourly(c: Ctx, at: string, tz: string) {
  const today = localDay(tz, c.now), first = before(monday(today), 7 * (WEEKS - 1)), last = before(today, 1)
  // The zones of both countries are whole hours and never change their clocks.
  const ahead = Math.round((Date.parse(new Date(c.now).toLocaleString('sv-SE', { timeZone: tz }).replace(' ', 'T') + 'Z') - c.now) / 3600000) * 3600
  const [worked, planned, sold] = await Promise.all([
    c.db.all('SELECT staff,day,came,left_at FROM attendance INDEXED BY attendance_place WHERE entity=? AND location=? AND day>=? AND day<=?', c.entity, at, first, last),
    c.db.all('SELECT DISTINCT staff,day FROM roster INDEXED BY roster_place WHERE entity=? AND location=? AND day>=? AND day<=?', c.entity, at, first, last),
    // The day of an order is the country's, so a day more is read at each end and the store's own clock decides.
    c.db.all("SELECT date(o.at/1000+CAST(?5 AS INTEGER),'unixepoch') day,count(DISTINCT o.id) receipts,sum(x.net*x.fulfilled/x.qty) sales FROM orders o INDEXED BY orders_day CROSS JOIN order_line x ON x.order_id=o.id WHERE o.entity=?1 AND o.day>=?2 AND o.day<=?3 AND o.location=?4 AND o.origin='pos' AND x.fulfilled>0 GROUP BY 1", c.entity, before(first, 1), today, at, ahead)])
  const sales = new Map(sold.map(r => [r.day as string, r])), weeks = new Map<string, Row>(), weekdays = new Map<number, Row>(); let days = 0, skipped = 0
  const put = <K>(of: Map<K, Row>, k: K, name: string, r: Row) => { const x = of.get(k) ?? { [name]: k, days: 0, minutes: 0, receipts: 0, sales: 0 }; x.days++; x.minutes += r.minutes; x.receipts += r.receipts; x.sales += r.sales; of.set(k, x) }
  for (let n = Date.parse(first); n <= Date.parse(last); n += DAY) {
    const day = new Date(n).toISOString().slice(0, 10), here = worked.filter(r => r.day === day), came = new Set(here.map(r => r.staff)), s = sales.get(day), due = planned.filter(r => r.day === day)
    if (!here.length && !s && !due.length) continue
    if (!here.length || here.some(r => r.left_at === null) || due.some(r => !came.has(r.staff))) { skipped++; continue }
    const r = { minutes: Math.round(here.reduce((a, x) => a + x.left_at - x.came, 0) / 60000), receipts: s?.receipts ?? 0, sales: s?.sales ?? 0 }
    if (!r.minutes) { skipped++; continue }
    days++; put(weeks, monday(day), 'week', r); put(weekdays, (new Date(n).getUTCDay() + 6) % 7, 'day', r)
  }
  return { at, currency: c.actor.currency, from: first, to: last, days, skipped, weeks: [...weeks.values()].reverse(), weekdays: [...weekdays.values()].sort((a, b) => a.day - b.day) }
}
