// Which scents leave together: the pairs, how often, and what does not count.
import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { open, refuses } from './rig.ts'
import type { Rig } from './rig.ts'

let t: Rig
before(async () => { t = await open() }); after(async () => { await t.close() })
type M = 'ID' | 'MY'
const buy = async (m: M, skus: string[]) => {
  const w = t.w[m], lines = skus.map(c => ({ sku: w.sku[c], qty: 1 })), shift = (await t.view(m, 'cashier', 'till')).shift ?? await t.do(m, 'cashier', 'shift.open', { till: w.till, float: 0 }), q = await t.view(m, 'cashier', 'price', { lines: JSON.stringify(lines) })
  return t.do(m, 'cashier', 'pos.sale', { shift: shift.id, lines, expect: q.total, tenders: [{ kind: 'cash', amount: q.total }] })
}
for (const m of ['ID', 'MY'] as const) test(`${m}: a pair counts once an order, from two orders on`, async () => {
  const see = () => t.view(m, 'owner', 'pairs')
  assert.deepEqual((({ orders, several, items }) => ({ orders, several, items }))(await see()), { orders: 0, several: 0, items: [] })
  const first = await buy(m, ['S01', 'S02']); assert.deepEqual((await see()).items, [], 'one order may be chance'); await buy(m, ['S01', 'S02', 'V02']); await buy(m, ['S01']); await buy(m, ['S01', 'V02'])
  const x = await see(), [p] = x.items; assert.deepEqual([x.orders, x.several, x.items.length, p.n], [4, 2, 1, 2], 'a sample is not a bottle')
  assert.deepEqual([p.a.id, p.a.orders, p.b.id, p.b.orders], [t.w[m].scent.sela, 2, t.w[m].scent.pagi, 4], 'the scent with fewer orders stands first'); assert(p.a.name && p.b.field)
  await t.db.batch([t.db.q('UPDATE order_line SET returned=fulfilled WHERE order_id=? AND sku=?', first.id, t.w[m].sku.S02)]); assert.deepEqual([(await see()).several, (await see()).items], [1, []], 'a bottle that came back was not kept')
  assert.equal((await t.view(m, 'owner', 'pairs', { from: '2020-01-01', to: '2020-01-31' })).orders, 0); await refuses(t.view(m, 'cashier', 'pairs'), 'FORBIDDEN')
})
