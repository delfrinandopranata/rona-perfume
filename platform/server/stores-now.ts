// Every store of a lead as it is at this moment: open or shut, who is there, what it sold today and what stands in its way.
import type { Ctx } from './bus.ts'
import type { Row } from './core.ts'
import { localDay } from './core.ts'
import { LONGEST } from './commands/attendance.ts'
import { dueOn } from './commands/chores.ts'
import { HOUR } from './commands/footfall.ts'
import { hoursOf, openOn } from './commands/hours.ts'
import { aheadOf } from './daypage.ts'

export async function storesNow(c: Ctx, places: Row[]) {
  // Two stores can be in different time zones, so each has its own day and its own time on the clock.
  const here = places.map(l => { const off = aheadOf(c, l.tz), day = localDay(l.tz, c.now); return { ...l, day, clock: new Date(c.now + off * 1000).toISOString().slice(11, 16), first: (Date.parse(day) - off * 1000) / HOUR } as Row }), ids = JSON.stringify(here.map(l => l.id)), days = JSON.stringify([...new Set(here.map(l => l.day))]), mine = (column: string) => `${column} IN (SELECT value FROM json_each(?2))`
  const [sold, seen, there, planned, tills, faults, short, chores, ticks, open, line] = await Promise.all([
    c.db.all(`SELECT o.location,o.day,count(DISTINCT o.id) receipts,sum(x.net*x.fulfilled/x.qty) sales FROM orders o INDEXED BY orders_day CROSS JOIN order_line x ON x.order_id=o.id WHERE o.entity=?1 AND o.day IN (SELECT value FROM json_each(?3)) AND ${mine('o.location')} AND o.origin='pos' AND x.fulfilled>0 GROUP BY o.location,o.day`, c.entity, ids, days),
    c.db.all(`SELECT location,hour,n FROM footfall WHERE entity=?1 AND ${mine('location')} AND hour>=?3`, c.entity, ids, Math.min(...here.map(l => l.first))),
    c.db.all(`SELECT location,count(*) n FROM attendance INDEXED BY attendance_open WHERE entity=?1 AND ${mine('location')} AND left_at IS NULL AND came>?3 GROUP BY location`, c.entity, ids, c.now - LONGEST),
    c.db.all(`SELECT location,day,staff,begins,until FROM roster INDEXED BY roster_place WHERE entity=?1 AND ${mine('location')} AND day IN (SELECT value FROM json_each(?3))`, c.entity, ids, days),
    c.db.all(`SELECT location,count(*) n FROM shift INDEXED BY shift_unsealed WHERE entity=?1 AND ${mine('location')} AND state<>'sealed' AND state='open' GROUP BY location`, c.entity, ids),
    c.db.all(`SELECT location,thing FROM fault INDEXED BY fault_open WHERE entity=?1 AND ${mine('location')} AND fixed_at IS NULL AND stops=1 ORDER BY at,id LIMIT 200`, c.entity, ids),
    c.db.all(`SELECT location,thing FROM store_supply INDEXED BY store_supply_place WHERE entity=?1 AND ${mine('location')} AND level='out' ORDER BY thing LIMIT 200`, c.entity, ids),
    c.db.all(`SELECT location,id,since,days FROM chore INDEXED BY chore_place WHERE entity=?1 AND ${mine('location')} AND ended IS NULL`, c.entity, ids),
    c.db.all(`SELECT location,day,chore FROM chore_tick WHERE entity=?1 AND ${mine('location')} AND day IN (SELECT value FROM json_each(?3))`, c.entity, ids, days),
    c.db.all(`SELECT location,day,begins,until FROM open_hours WHERE entity=?1 AND ${mine('location')}`, c.entity, ids),
    c.db.all(`SELECT location,day,count(*) n FROM waiting INDEXED BY waiting_number WHERE entity=?1 AND ${mine('location')} AND day IN (SELECT value FROM json_each(?3)) AND state='waiting' GROUP BY location,day`, c.entity, ids, days)])
  return { currency: c.actor.currency, at: c.now, items: here.map((l): Row => {
    const of = (rows: Row[]) => rows.filter(r => r.location === l.id && (r.day === undefined || r.day === l.day)), hours = hoursOf(open.filter(r => r.location === l.id), l.day), now = hours ? openOn(hours, l.day) : undefined, s = of(sold)[0]
    const due = chores.filter(h => h.location === l.id && h.since <= l.day && dueOn(h.days, l.day)), did = new Set(of(ticks).map(k => k.chore))
    return { id: l.id, name: l.name, clock: l.clock, open: now, state: now === undefined ? 'unknown' : !now ? 'off' : l.clock < now[0] ? 'before' : l.clock < now[1] ? 'open' : 'after', sales: s?.sales ?? 0, receipts: s?.receipts ?? 0,
      visitors: seen.filter(r => r.location === l.id && r.hour >= l.first).reduce((a, r) => a + r.n, 0), there: of(there)[0]?.n ?? 0, planned: new Set(of(planned).filter(r => r.begins <= l.clock && r.until > l.clock).map(r => r.staff)).size, tills: of(tills)[0]?.n ?? 0, waiting: of(line)[0]?.n ?? 0,
      due: due.length, done: due.filter(h => did.has(h.id)).length, stops: of(faults).map(r => r.thing), out: of(short).map(r => r.thing) }
  }) }
}
