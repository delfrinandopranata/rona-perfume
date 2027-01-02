// Points for a friend: memberships that one person at the till gave many sales in the last 30 days, for whoever leads the store.
import { afterEach, beforeEach, test } from 'node:test'
import assert from 'node:assert/strict'
import { open } from './rig.ts'
import type { Rig } from './rig.ts'

let t: Rig; beforeEach(async () => { t = await open() }); afterEach(async () => { await t.close() })
type M = 'ID' | 'MY'
const joins = async (m: M, name: string) => (await t.db.one('SELECT customer FROM orders WHERE id=?', (await t.web(m, [{ sku: t.w[m].sku.S01!, qty: 1 }], {}, { name, contact: name.split(' ')[0] + '@example.test', contact_kind: 'email' })).o.id))!.customer as string
const sale = async (m: M, customer?: string) => { t.now += 1000; return (await t.sale(m, t.w[m].sku.V01!, 1, customer ? { customer } : {})).id as string }
const hands = async (m: M, who = 'manager') => (await t.view(m, who, 'membership')).hands as any[]

for (const m of ['ID', 'MY'] as const) test(`R097 ${m}: a membership that one person gave three sales or more is named, with the sales added later`, async () => {
  const a = await joins(m, 'Sari Wulan Dewi'), b = await joins(m, 'Budi'); assert.deepEqual(await hands(m), [])
  for (let i = 0; i < 2; i++) await sale(m, a); await sale(m, b); assert.deepEqual(await hands(m), []); const last = await sale(m, a), at = (await t.db.one('SELECT at FROM orders WHERE id=?', last))!.at
  const points = (await t.db.one("SELECT sum(delta) n FROM points WHERE customer=? AND kind='earned'", a))!.n, [x, ...more] = await hands(m); assert.deepEqual(more, []); assert.deepEqual({ ...x, by: !!x.by }, { customer: a, name: 'Sari D.', by: true, sales: 3, later: 0, points, last: at })
  // Whoever adds a finished sale answers for it, not whoever sold it.
  for (let i = 0; i < 3; i++) await t.do(m, 'manager', 'order.member', { order: await sale(m), customer: b }); const two = await hands(m); assert.deepEqual(two.map(h => [h.customer, h.sales, h.later]).sort(), [[a, 3, 0], [b, 3, 3]].sort()); assert.notEqual(two[0].by, two[1].by)
  for (const who of ['owner', 'finance']) assert.equal((await hands(m, who)).length, 2, who); for (const who of ['care', 'marketing']) assert.equal(await hands(m, who), undefined, who)
  await t.db.q('UPDATE orders SET at=at-31*86400000 WHERE customer=?', a).run(); assert.deepEqual((await hands(m)).map(h => h.customer), [b])
})
test('R097 sales of joined profiles count together, and an erased person leaves no name', async () => {
  const a = await joins('ID', 'Sari'), b = await joins('ID', 'Sari Dewi'); await sale('ID', a); await sale('ID', b); await sale('ID', b); assert.deepEqual(await hands('ID'), [])
  for (const id of [a, b]) await t.do('ID', 'care', 'customer.verify', { id, evidence: 'Receipt' }); await t.dual('ID', 'care', 'manager', 'customer.merge', { from: a, into: b, evidence: 'Same person' })
  assert.deepEqual((await hands('ID')).map(h => [h.customer, h.sales]), [[b, 3]]); await t.do('ID', 'care', 'customer.erase', { id: b, basis: 'Asked' }); assert.deepEqual((await hands('ID')).map(h => h.name), [''])
})
test('R097 a manager of one store does not see the sales of another', async () => {
  const a = await joins('ID', 'Sari'); for (let i = 0; i < 3; i++) await sale('ID', a); assert.equal((await hands('ID')).length, 1)
  await t.db.q('UPDATE orders SET location=? WHERE customer=?', (t.w.ID as any).second, a).run(); assert.deepEqual(await hands('ID'), []); assert.equal((await hands('ID', 'owner')).length, 1)
})
