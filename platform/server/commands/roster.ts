// Who works when in each store.
import { bool, day, dayIn, id, list, localDay, need, newId, s } from '../core.ts'
import { define } from '../bus.ts'
import type { Ctx } from '../bus.ts'
import type { Row } from '../core.ts'
import { before, crew, leads } from './chores.ts'

/** How far ahead a store can plan, and how long a day that is over stays, in days. */
export const AHEAD = 92, KEEP = 365
/** The Monday of the week that a day is in. */
export const monday = (d: string) => before(d, (new Date(Date.parse(d)).getUTCDay() + 6) % 7)
const roles = crew.map(r => `'${r}'`).join(',')
/** Whether this account (staff) works in this store (location), or will once the person has signed in. */
export const works = (staff: string, location: string) => `EXISTS(SELECT 1 FROM staff w JOIN staff_grant g ON g.staff=w.id WHERE w.id=${staff} AND w.state IN ('active','invited') AND g.role IN (${roles}) AND g.location IN ('*',${location}))`
/** Whether this account (staff) still works in any store that is open. */
export const employed = (staff: string) => `EXISTS(SELECT 1 FROM staff w JOIN staff_grant g ON g.staff=w.id WHERE w.id=${staff} AND w.state IN ('active','invited') AND g.role IN (${roles}) AND (g.location='*' OR EXISTS(SELECT 1 FROM location z WHERE z.id=g.location AND z.state='active')))`
/** Goes after a change of somebody's access. Hours they can no longer work go on offer to their colleagues, hours they were to take over are free for somebody else, and a request for days off that nobody needs to answer any more goes away. */
export const leave = (c: Ctx, staff: string) => { const today = dayIn(c.actor.market, c.now); return c
  .add(`UPDATE roster SET offered_at=? WHERE staff=? AND day>=? AND offered_at IS NULL AND NOT ${works('roster.staff', 'roster.location')}`, c.now, staff, today)
  .add(`UPDATE roster SET taker=NULL,taken_at=NULL WHERE entity=? AND day>=? AND taker IS NOT NULL AND taker=? AND NOT ${works('roster.taker', 'roster.location')}`, c.entity, today, staff)
  .add(`DELETE FROM day_off WHERE staff=? AND state='pending' AND NOT ${employed('day_off.staff')}`, staff) }
/** Whether this person (staff) has this day off. */
export const away = (staff: string, day: string) => `EXISTS(SELECT 1 FROM day_off f INDEXED BY day_off_staff WHERE f.staff=${staff} AND f.last>=${day} AND f.first<=${day} AND f.state='approved')`
/** The first of these stores (a list as JSON, or nothing for all) in which this person (staff) works. */
export const workplace = (staff: string, stores: string) => `(SELECT g.location FROM staff_grant g WHERE g.staff=${staff} AND g.role IN (${roles}) AND (${stores} IS NULL OR g.location IN (SELECT value FROM json_each(${stores}))) LIMIT 1)`
/** Whether the store (location) is closed all day then. A day with its own hours goes before the usual week, and a store without hours says nothing. */
const closed = (location: string, day: string) => `COALESCE((SELECT h.begins IS NULL FROM open_hours h WHERE h.entity=?1 AND h.location=${location} AND h.day IN (${day},CAST((strftime('%w',${day})+6)%7 AS TEXT)) ORDER BY length(h.day) DESC LIMIT 1),0)`
const half = /^([01]\d|2[0-3]):[03]0$/
/** The hours (r) that are not over yet, with the store's own day. */
const hours = async (c: Ctx, n: string) => { const x = await c.db.must('ROSTER_GONE', 'SELECT r.location,r.staff,r.day,r.begins,r.until,r.taker,l.tz FROM roster r JOIN location l ON l.id=r.location WHERE r.id=? AND r.entity=?', n, c.entity); need(x.day >= localDay(x.tz, c.now), 'ROSTER_OVER'); return x }
const span = (i: Row) => need(half.test(i.begins) && (half.test(i.until) || i.until === '24:00') && i.until > i.begins, 'ROSTER_HOURS')
/** Nobody works twice at once or on a day off, also not on hours they take over. `own` are the hours that are being changed. */
const free = (c: Ctx, staff: string, x: Row, own = '') => c.guard('ROSTER_TWICE', 'NOT EXISTS(SELECT 1 FROM roster WHERE staff=? AND day=? AND begins<? AND until>? AND id<>?)', staff, x.day, x.until, x.begins, own).guard('ROSTER_OFF', `NOT ${away('?1', '?2')}`, staff, x.day)
const tidy = (c: Ctx, location: string, today: string) => c.add('DELETE FROM roster WHERE entity=? AND location=? AND day<?', c.entity, location, before(today, KEEP)).add('DELETE FROM roster_news WHERE entity=? AND location=? AND day<?', c.entity, location, today)
/** Tells the people of these planned hours (r) that somebody else gave or took them. `which` is SQL with its values from ?3 on. Hours that come and go before they are read are no news. */
export const tell = (c: Ctx, kind: 'added' | 'removed', which: string, ...args: unknown[]) => {
  const back = `n.staff=r.staff AND n.day=r.day AND n.location=r.location AND n.begins=r.begins AND n.until=r.until AND n.kind='${kind === 'added' ? 'removed' : 'added'}'`
  return c.add(`INSERT INTO roster_news(id,entity,staff,location,day,begins,until,kind,at) SELECT 'rn_'||lower(hex(randomblob(12))),r.entity,r.staff,r.location,r.day,r.begins,r.until,'${kind}',CAST(?2 AS INTEGER) FROM roster r WHERE ${which} AND r.staff<>?1 AND NOT EXISTS(SELECT 1 FROM roster_news n WHERE ${back})`, c.actor.staff, c.now, ...args)
    .add(`DELETE FROM roster_news WHERE id IN (SELECT n.id FROM roster r JOIN roster_news n ON ${back} WHERE ${which} AND ?1<>'' AND ?2>0)`, c.actor.staff, c.now, ...args)
}

define({
  'roster.add': { roles: leads, input: { location: id, staff: id, day, begins: s(5, 5), until: s(5, 5) }, place: i => i.location, async run(c, i) {
    const l = await c.location(i.location), today = localDay(l.tz, c.now), n = newId('rs')
    span(i); need(i.day >= today && i.day <= before(today, -AHEAD), 'ROSTER_DAY')
    need(await c.db.one(`SELECT 1 FROM staff x WHERE x.id=?1 AND x.entity=?2 AND ${works('x.id', '?3')}`, i.staff, c.entity, l.id), 'ROSTER_STAFF')
    free(c, i.staff, i); tidy(c, l.id, today)
    c.object = n; c.add('INSERT INTO roster(id,entity,location,staff,day,begins,until,planned_by,at) VALUES(?,?,?,?,?,?,?,?,?)', n, c.entity, l.id, i.staff, i.day, i.begins, i.until, c.actor.staff, c.now); tell(c, 'added', 'r.id=?3', n); return { id: n }
  } },
  /** Other hours for the same person on the same day. A colleague who wants the hours agreed to the old ones, so they get their answer first. */
  'roster.edit': { roles: leads, input: { id, begins: s(5, 5), until: s(5, 5) }, async run(c, i) {
    const x = await hours(c, i.id); c.at(x.location, ...leads); span(i); need(i.begins !== x.begins || i.until !== x.until, 'ROSTER_SAME')
    c.guard('ROSTER_GONE', 'EXISTS(SELECT 1 FROM roster WHERE id=? AND staff=? AND begins=? AND until=?)', i.id, x.staff, x.begins, x.until).guard('ROSTER_WAITS', 'EXISTS(SELECT 1 FROM roster WHERE id=? AND taker IS NULL)', i.id); free(c, x.staff, { ...i, day: x.day }, i.id)
    tell(c, 'removed', 'r.id=?3', i.id).add('UPDATE roster SET begins=?,until=?,planned_by=?,at=? WHERE id=?', i.begins, i.until, c.actor.staff, c.now, i.id); tell(c, 'added', 'r.id=?3', i.id)
  } },
  /** A day that is over stays as it was planned. */
  'roster.drop': { roles: leads, input: { id }, async run(c, i) {
    const x = await hours(c, i.id); c.at(x.location, ...leads)
    tell(c, 'removed', 'r.id=?3', i.id).add('DELETE FROM roster WHERE id=?', i.id)
  } },
  /** Somebody offers their own hours, or keeps them after all. Until a lead agrees to somebody else, the hours stay theirs. */
  'roster.offer': { roles: crew, input: { id, offer: bool }, async run(c, i) {
    const x = await hours(c, i.id); need(x.staff === c.actor.staff, 'ROSTER_GONE'); c.guard('ROSTER_GONE', 'EXISTS(SELECT 1 FROM roster WHERE id=? AND staff=?)', i.id, c.actor.staff)
    if (i.offer) c.add('UPDATE roster SET offered_at=? WHERE id=? AND offered_at IS NULL', c.now, i.id); else c.add('UPDATE roster SET offered_at=NULL,taker=NULL,taken_at=NULL WHERE id=?', i.id)
  } },
  /** The first colleague who takes the hours has them reserved until a lead answers. */
  'roster.take': { roles: crew, input: { id, take: bool }, async run(c, i) {
    const x = await hours(c, i.id); c.at(x.location, ...crew); need(x.staff !== c.actor.staff, 'ROSTER_OWN')
    if (!i.take) { c.guard('ROSTER_TAKEN', 'EXISTS(SELECT 1 FROM roster WHERE id=? AND taker=?)', i.id, c.actor.staff).add('UPDATE roster SET taker=NULL,taken_at=NULL WHERE id=?', i.id); return }
    free(c, c.actor.staff, x); c.guard('ROSTER_TAKEN', 'EXISTS(SELECT 1 FROM roster WHERE id=? AND offered_at IS NOT NULL AND taker IS NULL)', i.id).add('UPDATE roster SET taker=?,taken_at=? WHERE id=?', c.actor.staff, c.now, i.id)
  } },
  /** A yes moves the hours to the colleague. A no leaves them on offer. The two people themselves don't decide it. */
  'roster.pass': { roles: leads, input: { id, taker: id, grant: bool }, async run(c, i) {
    const x = await hours(c, i.id); c.at(x.location, ...leads); need(x.taker === i.taker, 'ROSTER_TAKEN'); need(![x.staff, x.taker].includes(c.actor.staff), 'ROSTER_SELF'); c.guard('ROSTER_TAKEN', 'EXISTS(SELECT 1 FROM roster WHERE id=? AND staff=? AND taker=?)', i.id, x.staff, x.taker)
    if (i.grant) { free(c, x.taker, x).guard('ROSTER_STAFF', works('?1', '?2'), x.taker, x.location); tell(c, 'removed', 'r.id=?3', i.id).add('UPDATE roster SET staff=taker,planned_by=?,at=?,offered_at=NULL,taker=NULL,taken_at=NULL WHERE id=?', c.actor.staff, c.now, i.id); tell(c, 'added', 'r.id=?3', i.id) } else c.add("INSERT INTO roster_news(id,entity,staff,location,day,begins,until,kind,at) SELECT ?,entity,taker,location,day,begins,until,'refused',? FROM roster WHERE id=?", newId('rn'), c.now, i.id).add('UPDATE roster SET taker=NULL,taken_at=NULL WHERE id=?', i.id)
  } },
  /** Plans a week like the one before it. Days that are over, days on which the store is closed, days off, people who no longer work there and hours that somebody already has are left out. */
  'roster.copy': { roles: leads, input: { location: id, week: day }, place: i => i.location, async run(c, i) {
    const l = await c.location(i.location), today = localDay(l.tz, c.now), first = monday(i.week); need(before(first, -6) >= today && first <= before(today, -AHEAD), 'ROSTER_DAY')
    const from = `FROM roster r INDEXED BY roster_place WHERE r.entity=?1 AND r.location=?2 AND r.day>=?3 AND r.day<?4 AND date(r.day,'+7 days')>=?5 AND ${works('r.staff', 'r.location')} AND NOT ${away('r.staff', "date(r.day,'+7 days')")} AND NOT ${closed('r.location', "date(r.day,'+7 days')")} AND NOT EXISTS(SELECT 1 FROM roster o WHERE o.staff=r.staff AND o.day=date(r.day,'+7 days') AND o.begins<r.until AND o.until>r.begins)`, args = [c.entity, l.id, before(first, 7), first, today]
    const { n } = (await c.db.one(`SELECT count(*) n ${from}`, ...args))!; need(n, 'ROSTER_NOTHING'); tidy(c, l.id, today)
    c.object = l.id; c.add(`INSERT INTO roster(id,entity,location,staff,day,begins,until,planned_by,at) SELECT 'rs_'||lower(hex(randomblob(12))),r.entity,r.location,r.staff,date(r.day,'+7 days'),r.begins,r.until,?6,?7 ${from}`, ...args, c.actor.staff, c.now); tell(c, 'added', 'r.entity=?3 AND r.location=?4 AND r.day>=?5 AND r.day<=?6 AND r.at=?7', c.entity, l.id, first, before(first, -6), c.now); return { copied: n }
  } },
  /** The person has seen these changes of their own hours and these answers to their requests for days off. */
  'roster.read': { roles: crew, input: { ids: list(id, 200, 1) }, async run(c, i) {
    c.object = c.actor.staff; c.add('DELETE FROM roster_news WHERE staff=? AND id IN (SELECT value FROM json_each(?))', c.actor.staff, JSON.stringify(i.ids)).add('UPDATE day_off SET told=1 WHERE staff=? AND told=0 AND id IN (SELECT value FROM json_each(?))', c.actor.staff, JSON.stringify(i.ids))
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
    c.add('UPDATE day_off SET state=?,answered_by=?,answered_at=?,told=0 WHERE id=?', i.grant ? 'approved' : 'rejected', c.actor.staff, c.now, i.id)
  } }
})
