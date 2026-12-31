// Checking a store point by point: the owner writes what to look at, and whoever leads a store says what is good and what is not.
import { bool, id, list, localDay, need, newId, obj, opt, s } from '../core.ts'
import { define } from '../bus.ts'
import { before, leads } from './chores.ts'

/** How long a check is kept, in days. */
export const KEPT = 365
export const MOST = 40

define({
  /** One list for every store, so that stores can be compared. It belongs to those who lead the whole company. */
  'inspect.add': { roles: leads, wide: true, input: { point: s(160) }, async run(c, i) {
    const n = newId('cp'); c.guard('INSPECT_MANY', `(SELECT count(*) FROM check_point INDEXED BY check_point_entity WHERE entity=?)<${MOST}`, c.entity)
    c.object = n; c.add('INSERT INTO check_point(id,entity,point,staff,at) VALUES(?,?,?,?,?)', n, c.entity, i.point, c.actor.staff, c.now); return { id: n }
  } },
  'inspect.drop': { roles: leads, wide: true, input: { id }, async run(c, i) { c.guard('INSPECT_GONE', 'EXISTS(SELECT 1 FROM check_point WHERE id=? AND entity=?)', i.id, c.entity).add('DELETE FROM check_point WHERE id=?', i.id) } },
  /** A check answers every point on the list as it is now, and says what is wrong where something is. */
  'inspect.save': { roles: leads, input: { location: id, marks: list(obj({ id, fine: bool, note: opt(s(300)) }), MOST, 1) }, place: i => i.location, async run(c, i) {
    const l = await c.location(i.location), today = localDay(l.tz, c.now), n = newId('sk'), points = await c.db.all('SELECT id,point FROM check_point INDEXED BY check_point_entity WHERE entity=? ORDER BY at,id', c.entity), of = new Map((i.marks as { id: string; fine: boolean; note?: string }[]).map(m => [m.id, m]))
    need(i.marks.length === points.length && points.every(p => of.has(p.id)), 'INSPECT_CHANGED'); const marks = points.map(p => { const m = of.get(p.id)!; need(m.fine || m.note, 'INSPECT_NOTE'); return { id: p.id, point: p.point, fine: m.fine, note: m.note ?? null } }), fine = marks.filter(m => m.fine).length
    c.add('DELETE FROM store_check WHERE entity=? AND location=? AND day<?', c.entity, l.id, before(today, KEPT)); c.object = n
    c.add('INSERT INTO store_check(id,entity,location,day,staff,at,fine,points,marks) VALUES(?,?,?,?,?,?,?,?,?)', n, c.entity, l.id, today, c.actor.staff, c.now, fine, marks.length, JSON.stringify(marks)); return { id: n, fine, of: marks.length }
  } }
})
