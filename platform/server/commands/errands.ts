// Tasks for one day: a lead gives them to the whole store or to one person, and whoever does one ticks it off.
import { DAY, bool, day, id, localDay, need, newId, opt, s } from '../core.ts'
import { define } from '../bus.ts'
import type { Ctx } from '../bus.ts'
import type { Row } from '../core.ts'
import { before, crew, leads } from './chores.ts'
import { works } from './roster.ts'

/** How far ahead a task can be planned, in days, and how long one that is done stays in view. */
export const SOON = 60, SHOWN = 7 * DAY
const KEPT = 30 * DAY
/** The day has to lie ahead, and the person has to work in the store. */
async function fits(c: Ctx, l: Row, i: Row) {
  const today = localDay(l.tz, c.now); need(i.due >= today && i.due <= before(today, -SOON), 'ERRAND_DAY')
  if (i.staff) need(await c.db.one(`SELECT 1 FROM staff x WHERE x.id=?1 AND x.entity=?2 AND ${works('x.id', '?3')}`, i.staff, c.entity, l.id), 'ERRAND_STAFF')
}
const find = (c: Ctx, i: string) => c.db.must('ERRAND_GONE', 'SELECT e.location,e.done_at,l.tz FROM errand e JOIN location l ON l.id=e.location WHERE e.id=? AND e.entity=?', i, c.entity)

define({
  'errand.add': { roles: leads, input: { location: id, task: s(300), due: day, staff: opt(id) }, place: i => i.location, async run(c, i) {
    const l = await c.location(i.location), n = newId('er'); await fits(c, l, i); c.guard('ERRAND_MANY', '(SELECT count(*) FROM errand INDEXED BY errand_place WHERE entity=? AND location=? AND done_at IS NULL)<100', c.entity, l.id)
    c.add('DELETE FROM errand WHERE entity=? AND location=? AND done_at<?', c.entity, l.id, c.now - KEPT); c.object = n
    c.add('INSERT INTO errand(id,entity,location,task,due,staff,given_by,at) VALUES(?,?,?,?,?,?,?,?)', n, c.entity, l.id, i.task, i.due, i.staff ?? null, c.actor.staff, c.now); return { id: n }
  } },
  /** Another day, another person or other words; without words the task keeps its own. Without a person it is for everybody in the store. */
  'errand.plan': { roles: leads, input: { id, due: day, staff: opt(id), task: opt(s(300)) }, async run(c, i) {
    const x = await find(c, i.id); c.at(x.location, ...leads); await fits(c, { id: x.location, tz: x.tz }, i)
    c.object = i.id; c.guard('ERRAND_DONE', 'EXISTS(SELECT 1 FROM errand WHERE id=? AND done_at IS NULL)', i.id).add('UPDATE errand SET due=?,staff=?,task=coalesce(?,task) WHERE id=?', i.due, i.staff ?? null, i.task ?? null, i.id)
  } },
  /** Anybody in the store can help out, so the task remembers who did it. When two people tick it, the first one stands. */
  'errand.done': { roles: crew, input: { id, done: bool }, async run(c, i) {
    const x = await find(c, i.id); c.at(x.location, ...crew); c.object = i.id; c.guard('ERRAND_GONE', 'EXISTS(SELECT 1 FROM errand WHERE id=?)', i.id)
    if (i.done) c.add('UPDATE errand SET done_by=?,done_at=? WHERE id=? AND done_at IS NULL', c.actor.staff, c.now, i.id)
    else c.add('UPDATE errand SET done_by=NULL,done_at=NULL WHERE id=?', i.id)
  } },
  'errand.drop': { roles: leads, input: { id }, async run(c, i) { const x = await find(c, i.id); c.at(x.location, ...leads); c.object = i.id; c.guard('ERRAND_GONE', 'EXISTS(SELECT 1 FROM errand WHERE id=?)', i.id).add('DELETE FROM errand WHERE id=?', i.id) } }
})
