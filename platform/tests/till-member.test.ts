// A customer who buys in a store names an earlier order, and the sale counts for the membership that order belongs to.
import { afterEach, beforeEach, test } from 'node:test'
import assert from 'node:assert/strict'
import { open, refuses } from './rig.ts'
import type { Rig } from './rig.ts'

let t: Rig; beforeEach(async () => { t = await open() }); afterEach(async () => { await t.close() })
type M = 'ID' | 'MY'
const joins = async (m: M, name: string) => { const o = (await t.web(m, [{ sku: t.w[m].sku.S01!, qty: 1 }], {}, { name, contact: name.split(' ')[0] + '@example.test', contact_kind: 'email' })).o, r = (await t.db.one('SELECT number,customer FROM orders WHERE id=?', o.id))!; return { id: o.id as string, number: r.number as string, customer: r.customer as string } }
const has = async (id: string) => (await t.db.one('SELECT COALESCE(sum(delta),0) n FROM points WHERE customer=?', id))!.n as number, find = (m: M, number: string, who = 'cashier') => t.view(m, who, 'member', { number }) as Promise<any>

for (const m of ['ID', 'MY'] as const) test(`R097 ${m}: the till finds a membership by an earlier order, and the sale adds its points`, async () => {
  const a = await joins(m, 'Sari Wulan Dewi'), x = await find(m, a.number)
  assert.deepEqual(x, { id: a.customer, name: 'Sari D.', points: 0 }); assert.equal((await find(m, ' ' + String(+a.number.slice(2)) + ' ')).id, a.customer)
  const s = await t.sale(m, t.w[m].sku.S02!, 1, { customer: x.id }), n = await has(a.customer); assert(n > 0); assert.equal((await find(m, a.number)).points, n)
  assert.equal((await t.view(m, 'cashier', 'order', { id: s.id })).earned, n); assert.equal((await find(m, s.number ?? (await t.db.one('SELECT number FROM orders WHERE id=?', s.id))!.number)).id, a.customer, 'the receipt of that sale leads there too')
  const plain = await t.sale(m, t.w[m].sku.S02!, 1); assert.equal((await t.view(m, 'cashier', 'order', { id: plain.id })).earned, 0); assert.equal(await has(a.customer), n)
})
test('R097 an order without a membership, an unknown one and one of another country are told apart from a match', async () => {
  const a = await joins('ID', 'Sari'), plain = await t.sale('ID', t.w.ID.sku.S02!, 1), number = (await t.db.one('SELECT number FROM orders WHERE id=?', plain.id))!.number
  await refuses(find('ID', number), 'NO_MEMBER'); await refuses(find('ID', 'R-999999'), 'ORDER'); await refuses(find('ID', ''), 'ORDER'); await refuses(find('ID', '%'), 'ORDER'); await refuses(find('ID', a.number, 'warehouse'), 'FORBIDDEN')
  const b = await joins('MY', 'Aminah'); assert.notEqual((await find('ID', b.number).catch(() => ({ id: '' }))).id, b.customer)
})
test('R097 a joined profile leads to the one that was kept, and an erased one to nobody', async () => {
  const a = await joins('ID', 'Sari'), b = await joins('ID', 'Sari Dewi'); for (const id of [a.customer, b.customer]) await t.do('ID', 'care', 'customer.verify', { id, evidence: 'Receipt' })
  await t.dual('ID', 'care', 'manager', 'customer.merge', { from: a.customer, into: b.customer, evidence: 'Same person' }); assert.equal((await find('ID', a.number)).id, b.customer)
  await t.do('ID', 'care', 'customer.erase', { id: b.customer, basis: 'Asked' }); await refuses(find('ID', a.number), 'NO_MEMBER')
})
test('R097 the till offers a membership only where points are counted', async () => {
  const on = async () => (await t.view('ID', 'cashier', 'till')).club; assert.equal(await on(), true); await t.db.q("DELETE FROM setting WHERE entity=? AND key='points_unit'", t.w.ID.entity).run(); assert.equal(await on(), false)
})
