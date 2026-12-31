// Who works when in each store.
import { bool, day, dayIn, id, localDay, need, newId, s } from '../core.ts'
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
/** Whether this person (staff) has this day off. */
export const away = (staff: string, day: string) => `EXISTS(SELECT 1 FROM day_off f INDEXED BY day_off_staff WHERE f.staff=${staff} AND f.last>=${day} AND f.first<=${day} AND f.state='approved')`
/** The first of these stores (a list as JSON, or nothing for all) in which this person (staff) works. */
export const workplace = (staff: string, stores: string) => `(SELECT g.location FROM staff_grant g WHERE g.staff=${staff} AND g.role IN (${roles}) AND (${stores} IS NULL OR g.location IN (SELECT value FROM json_each(${stores}))) LIMIT 1)`
const half = /^([01]\d|2[0-3]):[03]0$/
const tidy = (c: Ctx, location: string, today: string) => c.add('DELETE FROM roster WHERE entity=? AND location=? AND day<?', c.entity, location, before(today, KEEP))

define({
  'roster.add': { roles: leads, input: { location: id, staff: id, day, begins: s(5, 5), until: s(5, 5) }, place: i => i.location, async run(c, i) {
    const l = await c.location(i.location), today = localDay(l.tz, c.now), n = newId('rs')
    need(half.test(i.begins) && (half.test(i.until) || i.until === '24:00') && i.until > i.begins, 'ROSTER_HOURS'); need(i.day >= today && i.day <= before(today, -AHEAD), 'ROSTER_DAY')
    need(await c.db.one(`SELECT 1 FROM staff x WHERE x.id=?1 AND x.entity=?2 AND ${works('x.id', '?3')}`, i.staff, c.entity, l.id), 'ROSTER_STAFF')
    c.guard('ROSTER_TWICE', 'NOT EXISTS(SELECT 1 FROM roster WHERE staff=? AND day=? AND begins<? AND until>?)', i.staff, i.day, i.until, i.begins).guard('ROSTER_OFF', `NOT ${away('?1', '?2')}`, i.staff, i.day); tidy(c, l.id, today)
    c.object = n; c.add('INSERT INTO roster(id,entity,location,staff,day,begins,until,planned_by,at) VALUES(?,?,?,?,?,?,?,?,?)', n, c.entity, l.id, i.staff, i.day, i.begins, i.until, c.actor.staff, c.now); return { id: n }
  } },
  /** A day that is over stays as it was planned. */
  'roster.drop': { roles: leads, input: { id }, async run(c, i) {
    const x = await c.db.must('ROSTER_GONE', 'SELECT r.location,r.day,l.tz FROM roster r JOIN location l ON l.id=r.location WHERE r.id=? AND r.entity=?', i.id, c.entity); c.at(x.location, ...leads); need(x.day >= localDay(x.tz, c.now), 'ROSTER_OVER')
    c.add('DELETE FROM roster WHERE id=?', i.id)
  } },
  /** Plans a week like the one before it. Days that are over, days off, people who no longer work there and hours that somebody already has are left out. */
  'roster.copy': { roles: leads, input: { location: id, week: day }, place: i => i.location, async run(c, i) {
    const l = await c.location(i.location), today = localDay(l.tz, c.now), first = monday(i.week); need(before(first, -6) >= today && first <= before(today, -AHEAD), 'ROSTER_DAY')
    const from = `FROM roster r INDEXED BY roster_place WHERE r.entity=?1 AND r.location=?2 AND r.day>=?3 AND r.day<?4 AND date(r.day,'+7 days')>=?5 AND ${works('r.staff', 'r.location')} AND NOT ${away('r.staff', "date(r.day,'+7 days')")} AND NOT EXISTS(SELECT 1 FROM roster o WHERE o.staff=r.staff AND o.day=date(r.day,'+7 days') AND o.begins<r.until AND o.until>r.begins)`, args = [c.entity, l.id, before(first, 7), first, today]
    const { n } = (await c.db.one(`SELECT count(*) n ${from}`, ...args))!; need(n, 'ROSTER_NOTHING'); tidy(c, l.id, today)
    c.object = l.id; c.add(`INSERT INTO roster(id,entity,location,staff,day,begins,until,planned_by,at) SELECT 'rs_'||lower(hex(randomblob(12))),r.entity,r.location,r.staff,date(r.day,'+7 days'),r.begins,r.until,?6,?7 ${from}`, ...args, c.actor.staff, c.now); return { copied: n }
  } },
  /** Somebody asks for themselves. No reason is asked for, because everything here is kept. */
  'dayoff.ask': { roles: crew, input: { first: day, last: day }, async run(c, i) {
    const today = dayIn(c.actor.market, c.now), n = newId('do'); need(i.first >= today && i.first <= before(today, -KEEP), 'OFF_DAY'); need(i.last >= i.first && i.last <= before(i.first, -60), 'OFF_SPAN')
    c.guard('OFF_TWICE', "NOT EXISTS(SELECT 1 FROM day_off INDEXED BY day_off_staff WHERE staff=? AND last>=? AND first<=? AND state<>'rejected')", c.actor.staff, i.first, i.last).add('DELETE FROM day_off WHERE entity=? AND last<?', c.entity, before(today, KEEP))
    c.object = n; c.add("INSERT INTO day_off(id,entity,staff,first,last,at,state) VALUES(?,?,?,?,?,?,'pending')", n, c.entity, c.actor.staff, i.first, i.last, c.now); return { id: n }
  } },
  'dayoff.drop': { roles: crew, input: { id }, async run(c, i) {
    const x = await c.db.must('OFF_GONE', 'SELECT last FROM day_off WHERE id=? AND entity=? AND staff=?', i.id, c.entity, c.actor.staff); need(x.last >= dayIn(c.actor.market, c.now), 'OFF_OVER'); c.add('DELETE FROM day_off WHERE id=?', i.id)
  } },
  /** Whoever leads a store in which the person works may answer, but nobody answers their own request. Hours that are already planned have to go first, so the plan and the answer agree. */
  'dayoff.answer': { roles: leads, input: { id, grant: bool }, async run(c, i) {
    const stores = c.places(...leads), x = await c.db.must('OFF_GONE', `SELECT x.staff,x.first,x.last,${workplace('x.staff', '?3')} place FROM day_off x WHERE x.id=?1 AND x.entity=?2 AND x.state='pending'`, i.id, c.entity, stores && JSON.stringify(stores))
    need(x.place, 'LOCATION', 403); need(x.staff !== c.actor.staff, 'OFF_OWN'); c.guard('OFF_GONE', "EXISTS(SELECT 1 FROM day_off WHERE id=? AND state='pending')", i.id)
    if (i.grant) c.guard('OFF_PLANNED', 'NOT EXISTS(SELECT 1 FROM roster WHERE staff=? AND day>=? AND day<=?)', x.staff, x.first, x.last)
    c.add('UPDATE day_off SET state=?,answered_by=?,answered_at=? WHERE id=?', i.grant ? 'approved' : 'rejected', c.actor.staff, c.now, i.id)
  } }
})
