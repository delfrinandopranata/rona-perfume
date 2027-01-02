// A name typed wrongly is put right where it stands: a supply of a store, and a point that every store is checked on.
import test, { after, before } from 'node:test'
import assert from 'node:assert/strict'
import { open, refuses } from './rig.ts'
import { staff } from '../tools/seed.ts'
import type { Rig } from './rig.ts'
import type { Row } from '../server/core.ts'

let t: Rig; before(async () => { t = await open() }); after(() => t.close())
for (const m of ['ID', 'MY'] as const) {
  test(`${m}: a supply gets another name and keeps what was said about it, also while it is on order`, async () => {
    const at = t.w[m].store, see = async () => (await t.view(m, 'manager', 'supplies', { at })).items as Row[], { id } = await t.do(m, 'manager', 'supplies.add', { location: at, thing: 'Smal bags' }); await t.do(m, 'cashier', 'supplies.level', { id, level: 'out' }); await t.do(m, 'manager', 'supplies.order', { id }); const was = (await see()).find(x => x.id === id)!
    t.now += 60000; await t.do(m, 'manager', 'supplies.rename', { id, thing: 'Small bags' }); assert.deepEqual((await see()).find(x => x.id === id), { ...was, thing: 'Small bags' })
    await refuses(t.do(m, 'cashier', 'supplies.rename', { id, thing: 'X' }), 'FORBIDDEN'); await refuses(t.do(m, 'manager', 'supplies.rename', { id, thing: ' ' }), 'INPUT'); await refuses(t.do(m === 'ID' ? 'MY' : 'ID', 'manager', 'supplies.rename', { id, thing: 'X' }), 'SUPPLY_GONE')
    await t.do(m, 'manager', 'supplies.drop', { id }); await refuses(t.do(m, 'manager', 'supplies.rename', { id, thing: 'X' }), 'SUPPLY_GONE')
  })
  test(`${m}: a point gets better words in the list and where it still has to be put right, and earlier checks keep theirs`, async () => {
    const at = t.w[m].store, { id } = await t.do(m, 'owner', 'inspect.add', { point: 'Clen display' }), poor = async () => ((await t.view(m, 'manager', 'chores', { at })) as Row), look = () => t.view(m, 'owner', 'inspect', { at })
    await t.do(m, 'manager', 'inspect.save', { location: at, marks: [{ id, fine: false, note: 'Dusty' }] }); await t.do(m, 'owner', 'inspect.reword', { id, point: 'Clean display' })
    const x = await look(); assert.equal((x.points as Row[]).find(p => p.id === id)!.point, 'Clean display'); assert.equal((x.past as Row[])[0]!.poor[0].point, 'Clen display'); const s = JSON.stringify(await poor()); assert(s.includes('Clean display') && !s.includes('Clen display'))
    // It is the same point, so the next check still counts that it was wrong before.
    t.now += 86400000; const who = t.w[m].who; for (const w of Object.values(who)) (w as Row).stepUp = t.now; await t.do(m, 'manager', 'inspect.save', { location: at, marks: [{ id, fine: false, note: 'Dusty' }] }); assert.equal((await t.db.one('SELECT times FROM check_poor WHERE id=?', id))!.times, 2)
    await refuses(t.do(m, 'manager', 'inspect.reword', { id, point: 'X' }), 'COMPANY_ONLY'); await refuses(t.do(m === 'ID' ? 'MY' : 'ID', 'owner', 'inspect.reword', { id, point: 'X' }), 'INSPECT_GONE'); await t.do(m, 'owner', 'inspect.drop', { id }); await refuses(t.do(m, 'owner', 'inspect.reword', { id, point: 'X' }), 'INSPECT_GONE')
  })
}
test('a manager of another store can not rename the supplies of this one', async () => {
  const w = t.w.ID, { id } = await t.do('ID', 'manager', 'supplies.add', { location: w.store, thing: 'Ribbon' }); w.who.far = await staff(t.env, w.entity, 'id.far', [['manager', w.second!]], t.now); await refuses(t.do('ID', 'far', 'supplies.rename', { id, thing: 'X' }), 'LOCATION')
})
