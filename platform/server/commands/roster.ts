// Who works when in each store.
import { day, id, localDay, need, newId, s } from '../core.ts'
import { define } from '../bus.ts'
import type { Ctx } from '../bus.ts'
import { before, crew, leads } from './chores.ts'

/** How far ahead a store can plan, and how long a day that is over stays, in days. */
export const AHEAD = 92, KEEP = 365
/** The Monday of the week that a day is in. */
export const monday = (d: string) => before(d, (new Date(Date.parse(d)).getUTCDay() + 6) % 7)
const roles = crew.map(r => `'${r}'`).join(',')
/** Whether this account (staff) works in this store (location), or will once the person has signed in. */
export const works = (staff: string, location: string) => `EXISTS(SELECT 1 FROM staff w JOIN staff_grant g ON g.staff=w.id WHERE w.id=${staff} AND w.state IN ('active','invited') AND g.role IN (${roles}) AND g.location IN ('*',${location}))`
const half = /^([01]\d|2[0-3]):[03]0$/
const tidy = (c: Ctx, location: string, today: string) => c.add('DELETE FROM roster WHERE entity=? AND location=? AND day<?', c.entity, location, before(today, KEEP))

define({
  'roster.add': { roles: leads, input: { location: id, staff: id, day, begins: s(5, 5), until: s(5, 5) }, place: i => i.location, async run(c, i) {
    const l = await c.location(i.location), today = localDay(l.tz, c.now), n = newId('rs')
    need(half.test(i.begins) && (half.test(i.until) || i.until === '24:00') && i.until > i.begins, 'ROSTER_HOURS'); need(i.day >= today && i.day <= before(today, -AHEAD), 'ROSTER_DAY')
    need(await c.db.one(`SELECT 1 FROM staff x WHERE x.id=?1 AND x.entity=?2 AND ${works('x.id', '?3')}`, i.staff, c.entity, l.id), 'ROSTER_STAFF')
    c.guard('ROSTER_TWICE', 'NOT EXISTS(SELECT 1 FROM roster WHERE staff=? AND day=? AND begins<? AND until>?)', i.staff, i.day, i.until, i.begins); tidy(c, l.id, today)
    c.object = n; c.add('INSERT INTO roster(id,entity,location,staff,day,begins,until,planned_by,at) VALUES(?,?,?,?,?,?,?,?,?)', n, c.entity, l.id, i.staff, i.day, i.begins, i.until, c.actor.staff, c.now); return { id: n }
  } },
  /** A day that is over stays as it was planned. */
  'roster.drop': { roles: leads, input: { id }, async run(c, i) {
    const x = await c.db.must('ROSTER_GONE', 'SELECT r.location,r.day,l.tz FROM roster r JOIN location l ON l.id=r.location WHERE r.id=? AND r.entity=?', i.id, c.entity); c.at(x.location, ...leads); need(x.day >= localDay(x.tz, c.now), 'ROSTER_OVER')
    c.add('DELETE FROM roster WHERE id=?', i.id)
  } },
  /** Plans a week like the one before it. Days that are over, people who no longer work there and hours that somebody already has are left out. */
  'roster.copy': { roles: leads, input: { location: id, week: day }, place: i => i.location, async run(c, i) {
    const l = await c.location(i.location), today = localDay(l.tz, c.now), first = monday(i.week); need(before(first, -6) >= today && first <= before(today, -AHEAD), 'ROSTER_DAY')
    const from = `FROM roster r INDEXED BY roster_place WHERE r.entity=?1 AND r.location=?2 AND r.day>=?3 AND r.day<?4 AND date(r.day,'+7 days')>=?5 AND ${works('r.staff', 'r.location')} AND NOT EXISTS(SELECT 1 FROM roster o WHERE o.staff=r.staff AND o.day=date(r.day,'+7 days') AND o.begins<r.until AND o.until>r.begins)`, args = [c.entity, l.id, before(first, 7), first, today]
    const { n } = (await c.db.one(`SELECT count(*) n ${from}`, ...args))!; need(n, 'ROSTER_NOTHING'); tidy(c, l.id, today)
    c.object = l.id; c.add(`INSERT INTO roster(id,entity,location,staff,day,begins,until,planned_by,at) SELECT 'rs_'||lower(hex(randomblob(12))),r.entity,r.location,r.staff,date(r.day,'+7 days'),r.begins,r.until,?6,?7 ${from}`, ...args, c.actor.staff, c.now); return { copied: n }
  } }
})
