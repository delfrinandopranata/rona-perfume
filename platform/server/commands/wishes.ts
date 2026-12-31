// What customers ask for and the company does not sell. The team counts it, and whoever chooses the range answers.
import { id, need, newId, oneOf, opt, s } from '../core.ts'
import { define } from '../bus.ts'
import type { Ctx, Role } from '../bus.ts'

export const askers: Role[] = ['owner', 'manager', 'cashier', 'adviser'], choosers: Role[] = ['owner', 'buyer']
/** A slip of the hand can be taken back for an hour. */
export const SLIP = 3600000
const one = (c: Ctx, n: string) => c.db.must('WISH_GONE', 'SELECT id FROM wish WHERE id=? AND entity=?', n, c.entity)
const ask = (c: Ctx, same: string, location: string) => c.add('INSERT INTO wish_ask(id,wish,entity,location,staff,at) SELECT ?1,id,?2,?3,?4,?5 FROM wish WHERE entity=?2 AND same=?6', newId('wa'), c.entity, location, c.actor.staff, c.now, same)

define({
  /** The same name, in capitals or not, counts as the same wish. */
  'wish.add': { roles: askers, input: { location: id, thing: s(80) }, place: i => i.location, async run(c, i) {
    const l = await c.location(i.location), thing = String(i.thing).replace(/\s+/g, ' '), same = thing.toLowerCase(); need(l.kind === 'store', 'WISH_STORE', 400)
    c.object = l.id; c.guard('WISH_MANY', 'EXISTS(SELECT 1 FROM wish WHERE entity=?1 AND same=?2) OR (SELECT count(*) FROM wish WHERE entity=?1)<500', c.entity, same)
    c.add('INSERT INTO wish(id,entity,same,thing,at) VALUES(?,?,?,?,?) ON CONFLICT(entity,same) DO NOTHING', newId('wi'), c.entity, same, thing, c.now); ask(c, same, l.id)
  } },
  'wish.again': { roles: askers, input: { location: id, id }, place: i => i.location, async run(c, i) {
    const l = await c.location(i.location); need(l.kind === 'store', 'WISH_STORE', 400)
    const w = await c.db.must('WISH_GONE', 'SELECT same FROM wish WHERE id=? AND entity=?', i.id, c.entity); ask(c, w.same, l.id)
  } },
  /** Takes back the person's own last count. A wish that nobody has asked for any more goes with it, unless it was answered. */
  'wish.back': { roles: askers, input: { id }, async run(c, i) {
    await one(c, i.id); const mine = await c.db.must('WISH_LATE', 'SELECT id FROM wish_ask INDEXED BY wish_ask_wish WHERE wish=? AND staff=? AND at>? ORDER BY at DESC,id LIMIT 1', i.id, c.actor.staff, c.now - SLIP)
    c.guard('WISH_LATE', 'EXISTS(SELECT 1 FROM wish_ask WHERE id=?)', mine.id).add('DELETE FROM wish_ask WHERE id=?', mine.id); c.add('DELETE FROM wish WHERE id=? AND answer IS NULL AND NOT EXISTS(SELECT 1 FROM wish_ask WHERE wish=wish.id)', i.id)
  } },
  'wish.answer': { roles: choosers, wide: true, input: { id, verdict: oneOf('here', 'plan', 'no'), said: opt(s(120)) }, async run(c, i) {
    await one(c, i.id); c.add('UPDATE wish SET answer=?,said=?,answered_by=?,answered_at=? WHERE id=?', i.verdict, i.said ?? null, c.actor.staff, c.now, i.id)
  } },
  'wish.drop': { roles: choosers, wide: true, input: { id }, async run(c, i) { await one(c, i.id); c.add('DELETE FROM wish_ask WHERE wish=?', i.id); c.add('DELETE FROM wish WHERE id=?', i.id) } }
})
