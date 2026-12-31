// The page of a lot, a product or a recall says what waits for a second person, without the amounts.
import test, { afterEach, beforeEach } from 'node:test'
import assert from 'node:assert/strict'
import { staff } from '../tools/seed.ts'
import { open } from './rig.ts'
import type { Rig } from './rig.ts'
import { DAY } from '../server/core.ts'

let t: Rig; beforeEach(async () => { t = await open() }); afterEach(async () => { await t.close() })
type M = 'ID' | 'MY'
const see = async (m: M, who: string, id: string) => (await t.view(m, who, 'asking', { id })).items as any[]

for (const m of ['ID', 'MY'] as const) test(`R007 ${m}: what waits for a second person shows with the product, the lot and the recall it is about`, async () => {
  const w = t.w[m], lot = w.lot.S01!, sku = w.sku.S01!; assert.deepEqual(await see(m, 'warehouse', sku), [])
  const p = await t.do(m, 'finance', 'price.set', { sku, amount: 3200, reason: 'Clearance' }); await t.do(m, 'finance', 'price.set', { sku: w.sku.S02, amount: 3300, reason: 'Clearance' })
  const [x, ...more] = await see(m, 'warehouse', sku); assert.equal(more.length, 0); assert.deepEqual([x.id, x.op, x.mine, x.open], [p.pending, 'price.set', false, false]); assert.ok(x.asker && x.expires > t.now); assert.ok(!JSON.stringify(x).includes('3200'), 'an amount can reveal cost')
  assert.deepEqual((await see(m, 'finance', sku)).map(a => [a.mine, a.open]), [[true, true]]); assert.equal((await see(m, 'owner', sku))[0].open, true); assert.deepEqual(await see(m === 'ID' ? 'MY' : 'ID', 'owner', sku), [])
  const r = await t.do(m, 'safety', 'recall.open', { lot, reason: 'Leak' }), a = await t.do(m, 'warehouse', 'stock.move', { lot, location: w.store, from: 'recall', to: 'disposed', qty: 2, reason: 'Destroyed' })
  for (const id of [lot, r.id + ',' + lot]) assert.deepEqual((await see(m, 'safety', id)).map(a => [a.op, a.qty]), [['stock.move', 2]])
  assert.equal((await see(m, 'safety', [...Array.from({ length: 30 }, (_, n) => 'lt_other' + n), lot].join())).length, 1, 'a recall can hold many lots')
  await t.do(m, 'safety', 'approval.decide', { id: a.pending, accept: true, reason: 'Seen' }); assert.deepEqual(await see(m, 'safety', lot), []); await t.do(m, 'finance', 'approval.withdraw', { id: p.pending }); assert.deepEqual(await see(m, 'warehouse', sku), [])
  await t.do(m, 'finance', 'price.set', { sku, amount: 3400, reason: 'Again' }); t.now += 4 * DAY; assert.deepEqual(await see(m, 'warehouse', sku), [], 'one that ran out waits for nobody')
})
test('R007 staff of another store do not read what is asked for in this one, and other requests stay out', async () => {
  const w = t.w.ID, lot = w.lot.S01!; w.who.away = await staff(t.env, w.entity, 'id.away', [['manager', w.second!]], t.now)
  await t.do('ID', 'safety', 'recall.open', { lot, reason: 'Leak' }); await t.do('ID', 'warehouse', 'stock.move', { lot, location: w.store, from: 'recall', to: 'disposed', qty: 1, reason: 'Destroyed' })
  assert.equal((await see('ID', 'manager', lot)).length, 1); assert.deepEqual(await see('ID', 'away', lot), [])
  for (const id of ['', ',', '%', "' OR 1=1--"]) assert.deepEqual(await see('ID', 'owner', id), [])
})
