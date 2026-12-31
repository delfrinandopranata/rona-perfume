// Whom a store calls when it needs help.
import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { open, refuses } from './rig.ts'
import { staff } from '../tools/seed.ts'
import type { Rig } from './rig.ts'
import type { Row } from '../server/core.ts'

let t: Rig
before(async () => { t = await open() }); after(async () => { await t.close() })
for (const m of ['ID', 'MY'] as const) test(`${m}: whoever leads the store keeps its numbers and the team reads them`, async () => {
  const w = t.w[m], o = m === 'ID' ? 'MY' : 'ID', see = (who = 'cashier', at = w.store) => t.view(m, who, 'helpers', { at }), add = (helps: string, phone = '+62 21 555 0100', who = 'manager', location = w.store) => t.do(m, who, 'helper.add', { location, helps, name: 'Ari', phone })
  const power = await add('power'), doors = await t.do(m, 'manager', 'helper.add', { location: w.store, helps: 'Doors', name: 'Guard', phone: '(021) 555-0101', note: 'Day and night' }), x = await see()
  assert.deepEqual((x.items as Row[]).map(r => [r.helps, r.phone, r.note]), [['Doors', '(021) 555-0101', 'Day and night'], ['power', '+62 21 555 0100', null]]); assert.equal(x.leading, false); assert.equal((await see('manager')).leading, true)
  await t.do(m, 'manager', 'helper.edit', { id: doors.id, helps: 'Doors', name: 'Night guard', phone: '021 555 0102' }); assert.deepEqual((await see()).items.map((r: Row) => [r.name, r.phone, r.note])[0], ['Night guard', '021 555 0102', null])
  for (const bad of ['call me', '12345', '+++++++', '1'.repeat(25)]) await refuses(add('x', bad), bad.length > 24 ? 'INPUT' : 'PLACE_PHONE'); await refuses(t.do(m, 'manager', 'helper.edit', { id: doors.id, helps: 'x', name: 'x', phone: 'none' }), 'PLACE_PHONE')
  await refuses(add('x', undefined, 'cashier'), 'FORBIDDEN'); await refuses(t.do(m, 'cashier', 'helper.drop', { id: power.id }), 'FORBIDDEN'); await refuses(see('finance'), 'FORBIDDEN'); await refuses(see('owner', t.w[o].store), 'LOCATION'); await refuses(add('x', undefined, 'owner', t.w[o].store), 'LOCATION'); await refuses(t.do(o, 'owner', 'helper.drop', { id: power.id }), 'HELPER_GONE')
  await t.do(m, 'manager', 'helper.drop', { id: power.id }); await refuses(t.do(m, 'manager', 'helper.drop', { id: power.id }), 'HELPER_GONE'); assert.deepEqual((await see()).items.map((r: Row) => r.id), [doors.id])
  for (let n = 1; n < 50; n++) await add('Many ' + n); await refuses(add('One more'), 'HELPER_MANY'); assert.equal((await see()).items.length, 50)
})
test('each person sees and changes the numbers of their own stores only', async () => {
  const w = t.w.ID; w.who.far = await staff(t.env, w.entity, 'id.far', [['manager', w.second!]], t.now); const theirs = (await t.view('ID', 'owner', 'helpers', { at: w.store })).items[0].id
  assert.deepEqual((await t.view('ID', 'far', 'helpers', {})).items, []); await refuses(t.view('ID', 'far', 'helpers', { at: w.store }), 'LOCATION'); await refuses(t.do('ID', 'far', 'helper.drop', { id: theirs }), 'LOCATION'); await refuses(t.do('ID', 'far', 'helper.edit', { id: theirs, helps: 'x', name: 'x', phone: '021 555 0100' }), 'LOCATION')
})
