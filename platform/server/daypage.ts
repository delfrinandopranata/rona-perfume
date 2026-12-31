// One day of one store on a page: what it sold, who came, who worked, and what stayed open.
import type { Ctx } from './bus.ts'
import { DAY } from './core.ts'
import type { Row } from './core.ts'
import { LOOK, before, dueOn } from './commands/chores.ts'
import { HOUR } from './commands/footfall.ts'

/** How far back a day can be read. */
export const DAYS_BACK = 62
/** Seconds that this zone is ahead of UTC. The zones of both countries are whole hours and never change their clocks. */
export const aheadOf = (c: Ctx, tz: string) => Math.round((Date.parse(new Date(c.now).toLocaleString('sv-SE', { timeZone: tz }).replace(' ', 'T') + 'Z') - c.now) / HOUR) * 3600
export async function daypage(c: Ctx, at: string, tz: string, day: string, today: string) {
  const from = Date.parse(day) - aheadOf(c, tz) * 1000, to = from + DAY, week = before(day, 7)
  const [sums, best, seen, work, planned, shifts, chores, ticks, faults, short, asked] = await Promise.all([
    c.db.all("SELECT o.day,count(DISTINCT o.id) receipts,sum(x.fulfilled) units,sum(x.net*x.fulfilled/x.qty) sales FROM orders o INDEXED BY orders_day CROSS JOIN order_line x ON x.order_id=o.id WHERE o.entity=?1 AND o.day IN (?2,?3) AND o.location=?4 AND o.origin='pos' AND x.fulfilled>0 GROUP BY o.day", c.entity, day, week, at),
    c.db.all("SELECT x.sku id,max(json_extract(x.snapshot,'$.name')) name,max(k.volume_ul) volume_ul,sum(x.fulfilled) units,sum(x.net*x.fulfilled/x.qty) sales FROM orders o INDEXED BY orders_day CROSS JOIN order_line x ON x.order_id=o.id JOIN sku k ON k.id=x.sku WHERE o.entity=?1 AND o.day=?2 AND o.location=?3 AND o.origin='pos' AND x.fulfilled>0 GROUP BY x.sku ORDER BY units DESC,sales DESC,x.sku LIMIT 5", c.entity, day, at),
    c.db.one('SELECT COALESCE(sum(n),0) n FROM footfall WHERE entity=? AND location=? AND hour>=? AND hour<?', c.entity, at, from / HOUR, to / HOUR),
    c.db.all('SELECT staff,came,left_at FROM attendance INDEXED BY attendance_place WHERE entity=? AND location=? AND day=?', c.entity, at, day),
    c.db.all('SELECT DISTINCT staff FROM roster INDEXED BY roster_place WHERE entity=? AND location=? AND day=?', c.entity, at, day),
    // An open shift has no figures, so nobody counts towards a known sum. What it paid back is read by its own index.
    c.db.all("SELECT s.id,t.name till,p.name cashier,s.state,CASE WHEN s.state<>'open' THEN s.counted-s.expected END diff,s.note,(SELECT COALESCE(sum(r.amount),0) FROM refund r INDEXED BY refund_shift WHERE r.shift=s.id AND r.state='confirmed') back FROM shift s INDEXED BY shift_recent JOIN till t ON t.id=s.till JOIN staff p ON p.id=s.staff WHERE s.entity=? AND s.opened>=? AND s.opened<? AND s.location=? ORDER BY s.opened,s.id", c.entity, from, to, at),
    c.db.all('SELECT id,part,task,since,ended,days FROM chore INDEXED BY chore_place WHERE entity=? AND location=? AND since<=? AND (ended IS NULL OR ended>?) ORDER BY part DESC,at,id', c.entity, at, day, day),
    c.db.all('SELECT chore FROM chore_tick WHERE entity=? AND location=? AND day=?', c.entity, at, day),
    c.db.all('SELECT id,thing,wrong,stops,fixed_at FROM fault INDEXED BY fault_place WHERE entity=?1 AND location=?2 AND at<?4 AND (fixed_at IS NULL OR fixed_at>=?3) ORDER BY stops DESC,at,id LIMIT 60', c.entity, at, from, to),
    day === today ? c.db.all("SELECT id,thing,level,ordered_at FROM store_supply INDEXED BY store_supply_place WHERE entity=? AND location=? AND level<>'enough' ORDER BY level='low',thing", c.entity, at) : [],
    c.db.all('SELECT w.id,w.thing,count(*) n FROM wish_ask a INDEXED BY wish_ask_at JOIN wish w ON w.id=a.wish WHERE a.entity=? AND a.at>=? AND a.at<? AND a.location=? GROUP BY w.id ORDER BY n DESC,w.thing LIMIT 20', c.entity, from, to, at)])
  const of = (d: string): Row => { const { day: _, ...r } = sums.find(r => r.day === d) ?? {}; return { receipts: 0, units: 0, sales: 0, ...r } }, did = new Set(ticks.map(k => k.chore)), due = chores.filter(h => dueOn(h.days, day)), came = new Set(work.map(r => r.staff))
  return { at, day, today, currency: c.actor.currency, sold: of(day), before: of(week), best, visitors: seen!.n, back: shifts.reduce((a, s) => a + s.back, 0),
    people: came.size, minutes: Math.round(work.reduce((a, r) => a + (r.left_at ? r.left_at - r.came : 0), 0) / 60000), running: work.filter(r => r.left_at === null).length, missing: planned.filter(r => !came.has(r.staff)).length, shifts,
    // Ticks are kept for two weeks. Before that nobody can say what was done.
    tasks: day >= before(today, LOOK) && due.length ? { due: due.length, left: due.filter(h => !did.has(h.id)).map(({ id, part, task }) => ({ id, part, task })) } : null, faults: faults.map(f => ({ id: f.id, thing: f.thing, wrong: f.wrong, stops: f.stops, fixed: f.fixed_at !== null && f.fixed_at < to })), short, asked }
}
