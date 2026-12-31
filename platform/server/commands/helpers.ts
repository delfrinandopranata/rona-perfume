// Whom a store calls when it needs help. Whoever leads the store keeps the list, and the whole team can read it.
import { id, need, newId, opt, s } from '../core.ts'
import { define } from '../bus.ts'
import type { Ctx } from '../bus.ts'
import { leads } from './chores.ts'
import { callable } from './hours.ts'

const mine = async (c: Ctx, n: string) => { const x = await c.db.must('HELPER_GONE', 'SELECT location FROM helper WHERE id=? AND entity=?', n, c.entity); c.at(x.location, ...leads); c.guard('HELPER_GONE', 'EXISTS(SELECT 1 FROM helper WHERE id=?)', n) }

define({
  'helper.add': { roles: leads, input: { location: id, helps: s(80), name: s(80), phone: s(24), note: opt(s(160)) }, place: i => i.location, async run(c, i) {
    const l = await c.location(i.location), n = newId('hp'); need(callable(i.phone), 'PLACE_PHONE'); c.guard('HELPER_MANY', '(SELECT count(*) FROM helper INDEXED BY helper_place WHERE entity=? AND location=?)<50', c.entity, l.id)
    c.object = n; c.add('INSERT INTO helper(id,entity,location,helps,name,phone,note,staff,at) VALUES(?,?,?,?,?,?,?,?,?)', n, c.entity, l.id, i.helps, i.name, i.phone, i.note ?? null, c.actor.staff, c.now); return { id: n }
  } },
  'helper.edit': { roles: leads, input: { id, helps: s(80), name: s(80), phone: s(24), note: opt(s(160)) }, async run(c, i) {
    need(callable(i.phone), 'PLACE_PHONE'); await mine(c, i.id)
    c.object = i.id; c.add('UPDATE helper SET helps=?,name=?,phone=?,note=?,staff=?,at=? WHERE id=?', i.helps, i.name, i.phone, i.note ?? null, c.actor.staff, c.now, i.id)
  } },
  'helper.drop': { roles: leads, input: { id }, async run(c, i) { await mine(c, i.id); c.object = i.id; c.add('DELETE FROM helper WHERE id=?', i.id) } }
})
