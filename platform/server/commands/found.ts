// Things that customers left in a store.
import { DAY, id, newId, oneOf, s } from '../core.ts'
import { define } from '../bus.ts'
import type { Ctx } from '../bus.ts'
import { crew } from './chores.ts'

/** An item that has left the store stays on the list for this long, in case somebody asks again. */
export const KEEP = 90 * DAY
const few = (c: Ctx, at: string) => c.guard('FOUND_MANY', '(SELECT count(*) FROM found_item INDEXED BY found_item_place WHERE entity=?1 AND location=?2 AND ended_at IS NULL)<200', c.entity, at)

define({
  'found.add': { roles: crew, input: { location: id, thing: s(160), kept: s(80) }, place: i => i.location, async run(c, i) {
    const l = await c.location(i.location), n = newId('fd'); few(c, l.id)
    c.add('DELETE FROM found_item WHERE entity=? AND location=? AND ended_at<?', c.entity, l.id, c.now - KEEP)
    c.object = n; c.add('INSERT INTO found_item(id,entity,location,thing,kept,staff,at) VALUES(?,?,?,?,?,?,?)', n, c.entity, l.id, i.thing, i.kept, c.actor.staff, c.now); return { id: n }
  } },
  /** A better description, or another place to keep it. Who wrote it down and when stay. */
  'found.edit': { roles: crew, input: { id, thing: s(160), kept: s(80) }, async run(c, i) {
    const x = await c.db.must('FOUND_GONE', 'SELECT location FROM found_item WHERE id=? AND entity=? AND ended IS NULL', i.id, c.entity); c.at(x.location, ...crew)
    c.guard('FOUND_GONE', 'EXISTS(SELECT 1 FROM found_item WHERE id=? AND ended IS NULL)', i.id).add('UPDATE found_item SET thing=?,kept=? WHERE id=?', i.thing, i.kept, i.id)
  } },
  /** Two people may press at once. The first one stands, and the second is told. */
  'found.end': { roles: crew, input: { id, ended: oneOf('returned', 'police', 'cleared') }, async run(c, i) {
    const x = await c.db.must('FOUND_GONE', 'SELECT location FROM found_item WHERE id=? AND entity=? AND ended IS NULL', i.id, c.entity); c.at(x.location, ...crew)
    c.guard('FOUND_GONE', 'EXISTS(SELECT 1 FROM found_item WHERE id=? AND ended IS NULL)', i.id).add('UPDATE found_item SET ended=?,ended_by=?,ended_at=? WHERE id=?', i.ended, c.actor.staff, c.now, i.id)
  } },
  /** It was closed by mistake and still lies in the store. */
  'found.back': { roles: crew, input: { id, kept: s(80) }, async run(c, i) {
    const x = await c.db.must('FOUND_BACK', 'SELECT location FROM found_item WHERE id=? AND entity=? AND ended IS NOT NULL', i.id, c.entity); c.at(x.location, ...crew); few(c, x.location)
    c.guard('FOUND_BACK', 'EXISTS(SELECT 1 FROM found_item WHERE id=? AND ended IS NOT NULL)', i.id).add('UPDATE found_item SET ended=NULL,ended_by=NULL,ended_at=NULL,kept=? WHERE id=?', i.kept, i.id)
  } }
})
