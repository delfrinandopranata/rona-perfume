// The daily checklist of a store: what has to be done when it opens and closes, and who did it.
import { DAY, bool, id, localDay, newId, oneOf, s } from '../core.ts'
import { define } from '../bus.ts'
import type { Ctx, Role } from '../bus.ts'

/** Everybody who works in a store sees its list and ticks off what is done. */
export const crew: Role[] = ['owner', 'manager', 'cashier', 'adviser', 'warehouse'], leads: Role[] = ['owner', 'manager']
/** How far back a list can be looked at, in days before today. */
export const LOOK = 14
export const before = (day: string, n: number) => new Date(Date.parse(day) - n * DAY).toISOString().slice(0, 10)
/** Older ticks go with every change here, and tasks that ended before them, so nobody's work is on file for longer than it can be looked at. */
const tidy = (c: Ctx, location: string, today: string) => { const last = before(today, LOOK); c.add('DELETE FROM chore_tick WHERE entity=? AND location=? AND day<?', c.entity, location, last).add('DELETE FROM chore WHERE entity=? AND location=? AND ended<=?', c.entity, location, last) }

define({
  'chore.add': { roles: leads, input: { location: id, part: oneOf('open', 'close'), task: s(160) }, place: i => i.location, async run(c, i) {
    const l = await c.location(i.location), today = localDay(l.tz, c.now), n = newId('ch')
    c.guard('CHORE_MANY', '(SELECT count(*) FROM chore WHERE entity=?1 AND location=?2 AND ended IS NULL)<30', c.entity, l.id)
    tidy(c, l.id, today); c.object = n; c.add('INSERT INTO chore(id,entity,location,part,task,since,staff,at) VALUES(?,?,?,?,?,?,?,?)', n, c.entity, l.id, i.part, i.task, today, c.actor.staff, c.now); return { id: n }
  } },
  /** From today on nobody is asked for it. What was done or left on earlier days stays as it was. */
  'chore.drop': { roles: leads, input: { id }, async run(c, i) {
    const x = await c.db.must('CHORE_GONE', 'SELECT h.location,l.tz FROM chore h JOIN location l ON l.id=h.location WHERE h.id=? AND h.entity=? AND h.ended IS NULL', i.id, c.entity), today = localDay(x.tz, c.now); c.at(x.location, ...leads)
    c.add('DELETE FROM chore_tick WHERE entity=? AND location=? AND day=? AND chore=?', c.entity, x.location, today, i.id).add('UPDATE chore SET ended=? WHERE id=? AND ended IS NULL', today, i.id)
  } },
  /** Only today can be ticked, by the store's own clock. When two people tick the same task, the first one stands. */
  'chore.tick': { roles: crew, input: { id, done: bool }, async run(c, i) {
    const x = await c.db.must('CHORE_GONE', 'SELECT h.location,l.tz FROM chore h JOIN location l ON l.id=h.location WHERE h.id=? AND h.entity=? AND h.ended IS NULL', i.id, c.entity), today = localDay(x.tz, c.now); c.at(x.location, ...crew); tidy(c, x.location, today)
    if (i.done) c.add('INSERT INTO chore_tick(entity,location,day,chore,staff,at) VALUES(?,?,?,?,?,?) ON CONFLICT DO NOTHING', c.entity, x.location, today, i.id, c.actor.staff, c.now)
    else c.add('DELETE FROM chore_tick WHERE entity=? AND location=? AND day=? AND chore=?', c.entity, x.location, today, i.id)
  } }
})
