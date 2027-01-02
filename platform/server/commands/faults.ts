// Things in a store that are broken, from the first report until they work again.
import { DAY, bool, day, id, localDay, need, newId, s } from '../core.ts'
import { define } from '../bus.ts'
import type { Ctx } from '../bus.ts'
import { crew, leads } from './chores.ts'

/** What works again stays on the list for this long, so a thing that keeps breaking is seen. */
export const KEEP = 365 * DAY
/** A wrong tick is taken back within this time. What breaks again later is a new report. */
export const AGAIN = 7 * DAY
const few = (c: Ctx, at: string) => c.guard('FAULT_MANY', '(SELECT count(*) FROM fault INDEXED BY fault_place WHERE entity=?1 AND location=?2 AND fixed_at IS NULL)<100', c.entity, at)
const open = (c: Ctx, n: string) => { c.guard('FAULT_GONE', 'EXISTS(SELECT 1 FROM fault WHERE id=? AND fixed_at IS NULL)', n); return c.db.must('FAULT_GONE', 'SELECT f.location,l.tz FROM fault f JOIN location l ON l.id=f.location WHERE f.id=? AND f.entity=? AND f.fixed_at IS NULL', n, c.entity) }

define({
  'fault.add': { roles: crew, input: { location: id, thing: s(80), wrong: s(300), stops: bool }, place: i => i.location, async run(c, i) {
    const l = await c.location(i.location), n = newId('ft'); few(c, l.id)
    c.add('DELETE FROM fault WHERE entity=? AND location=? AND fixed_at<?', c.entity, l.id, c.now - KEEP)
    c.object = n; c.add('INSERT INTO fault(id,entity,location,thing,wrong,stops,staff,at) VALUES(?,?,?,?,?,?,?,?)', n, c.entity, l.id, i.thing, i.wrong, i.stops ? 1 : 0, c.actor.staff, c.now); return { id: n }
  } },
  /** What was reported, put right: another thing, clearer words, or it stops sales after all. Who reported it, when and the repair stay. */
  'fault.edit': { roles: crew, input: { id, thing: s(80), wrong: s(300), stops: bool }, async run(c, i) {
    const x = await open(c, i.id); c.at(x.location, ...crew); c.add('UPDATE fault SET thing=?,wrong=?,stops=? WHERE id=?', i.thing, i.wrong, i.stops ? 1 : 0, i.id)
  } },
  /** Who repairs it and by when. A later note takes the place of the one before; the change log keeps both. */
  'fault.plan': { roles: leads, input: { id, repair: s(160), ready: day }, async run(c, i) {
    const x = await open(c, i.id); c.at(x.location, ...leads); need(i.ready >= localDay(x.tz, c.now), 'FAULT_DAY')
    c.add('UPDATE fault SET repair=?,ready=?,repair_by=?,repair_at=? WHERE id=?', i.repair, i.ready, c.actor.staff, c.now, i.id)
  } },
  'fault.fixed': { roles: crew, input: { id }, async run(c, i) {
    const x = await open(c, i.id); c.at(x.location, ...crew); c.add('UPDATE fault SET fixed_by=?,fixed_at=? WHERE id=?', c.actor.staff, c.now, i.id)
  } },
  /** It does not work after all. The report and its repair stand as they were. */
  'fault.again': { roles: crew, input: { id }, async run(c, i) {
    const x = await c.db.must('FAULT_BACK', 'SELECT location FROM fault WHERE id=? AND entity=? AND fixed_at>=?', i.id, c.entity, c.now - AGAIN); c.at(x.location, ...crew)
    c.guard('FAULT_BACK', 'EXISTS(SELECT 1 FROM fault WHERE id=? AND fixed_at>=?)', i.id, c.now - AGAIN); few(c, x.location); c.add('UPDATE fault SET fixed_by=NULL,fixed_at=NULL WHERE id=?', i.id)
  } }
})
