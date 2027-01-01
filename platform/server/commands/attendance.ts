// When people really worked, beside what was planned.
import { DAY, id, localDay, need, newId, s, time } from '../core.ts'
import { define } from '../bus.ts'
import type { Ctx } from '../bus.ts'
import { before, crew, leads } from './chores.ts'
import { KEEP, works } from './roster.ts'

/** Nobody works longer than this at once. A start without a stop is then a forgotten one, and a lead writes the end. */
export const LONGEST = 16 * 3600000
/** How far back a lead can write or correct hours, in days. */
export const BACK = 62
const span = (c: Ctx, came: number, left: number) => { need(left > came && left - came <= LONGEST, 'ATTEND_SPAN'); need(left <= c.now, 'ATTEND_FUTURE'); need(came > c.now - BACK * DAY, 'ATTEND_OLD') }
/** Nobody works twice at once. A forgotten start counts only as the moment it was made. */
const free = (c: Ctx, staff: string, came: number, left: number, but = '') => c.guard('ATTEND_TWICE', 'NOT EXISTS(SELECT 1 FROM attendance INDEXED BY attendance_staff WHERE staff=? AND came<? AND came>? AND COALESCE(left_at,came+1)>? AND id<>?)', staff, left, came - LONGEST, came, but)

define({
  'attend.start': { roles: crew, input: { location: id }, place: i => i.location, async run(c, i) {
    const l = await c.location(i.location), today = localDay(l.tz, c.now), n = newId('at')
    c.guard('ATTEND_ON', 'NOT EXISTS(SELECT 1 FROM attendance INDEXED BY attendance_staff WHERE staff=? AND came>? AND left_at IS NULL)', c.actor.staff, c.now - LONGEST)
    for (const old of ['attendance', 'attendance_gone']) c.add(`DELETE FROM ${old} WHERE entity=? AND location=? AND day<?`, c.entity, l.id, before(today, KEEP))
    c.object = n; c.add('INSERT INTO attendance(id,entity,location,staff,day,came) VALUES(?,?,?,?,?,?)', n, c.entity, l.id, c.actor.staff, today, c.now); return { id: n }
  } },
  'attend.stop': { roles: crew, input: { id }, async run(c, i) {
    const x = await c.db.must('ATTEND_GONE', 'SELECT came,left_at FROM attendance WHERE id=? AND entity=? AND staff=?', i.id, c.entity, c.actor.staff); need(x.left_at === null, 'ATTEND_GONE'); need(c.now - x.came <= LONGEST, 'ATTEND_LONG')
    c.guard('ATTEND_GONE', 'EXISTS(SELECT 1 FROM attendance WHERE id=? AND left_at IS NULL)', i.id).add('UPDATE attendance SET left_at=? WHERE id=?', Math.max(c.now, x.came + 1), i.id)
  } },
  /** For somebody who forgot to say it. Nobody writes their own hours. */
  'attend.add': { roles: leads, input: { location: id, staff: id, came: time, left: time }, place: i => i.location, async run(c, i) {
    const l = await c.location(i.location), n = newId('at'); need(i.staff !== c.actor.staff, 'ATTEND_SELF'); span(c, i.came, i.left)
    need(await c.db.one(`SELECT 1 FROM staff x WHERE x.id=?1 AND x.entity=?2 AND ${works('x.id', '?3')}`, i.staff, c.entity, l.id), 'ROSTER_STAFF')
    free(c, i.staff, i.came, i.left); c.object = n; c.add('INSERT INTO attendance(id,entity,location,staff,day,came,left_at,fixed_by,fixed_at) VALUES(?,?,?,?,?,?,?,?,?)', n, c.entity, l.id, i.staff, localDay(l.tz, i.came), i.came, i.left, c.actor.staff, c.now); return { id: n }
  } },
  /** What the person said first stays beside the correction, and they see who made it. */
  'attend.fix': { roles: leads, input: { id, came: time, left: time }, async run(c, i) {
    const x = await c.db.must('ATTEND_GONE', 'SELECT a.location,a.staff,a.came,l.tz FROM attendance a JOIN location l ON l.id=a.location WHERE a.id=? AND a.entity=?', i.id, c.entity)
    c.at(x.location, ...leads); need(x.staff !== c.actor.staff, 'ATTEND_SELF'); need(x.came > c.now - BACK * DAY, 'ATTEND_OLD'); span(c, i.came, i.left); free(c, x.staff, i.came, i.left, i.id)
    c.add('UPDATE attendance SET first_came=CASE WHEN fixed_by IS NULL THEN came ELSE first_came END,first_left=CASE WHEN fixed_by IS NULL THEN left_at ELSE first_left END,day=?,came=?,left_at=?,fixed_by=?,fixed_at=? WHERE id=?', localDay(x.tz, i.came), i.came, i.left, c.actor.staff, c.now, i.id)
  } },
  /** For hours that nobody worked, such as a start by accident. They count nowhere any more, and the person sees what was there, who took it off and why. */
  'attend.drop': { roles: leads, input: { id, reason: s(300) }, async run(c, i) {
    const x = await c.db.must('ATTEND_GONE', 'SELECT location,staff,came FROM attendance WHERE id=? AND entity=?', i.id, c.entity); c.at(x.location, ...leads); need(x.staff !== c.actor.staff, 'ATTEND_SELF'); need(x.came > c.now - BACK * DAY, 'ATTEND_OLD')
    c.object = i.id; c.guard('ATTEND_GONE', 'EXISTS(SELECT 1 FROM attendance WHERE id=?)', i.id)
    c.add('INSERT INTO attendance_gone(id,entity,location,staff,day,came,left_at,reason,gone_by,gone_at) SELECT id,entity,location,staff,day,came,left_at,?2,?3,?4 FROM attendance WHERE id=?1', i.id, i.reason, c.actor.staff, c.now).add('DELETE FROM attendance WHERE id=?', i.id)
  } }
})
