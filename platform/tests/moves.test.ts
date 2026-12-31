// Goods that are already bought follow every sale, also one at a discount. Only what to buy leaves those out.
import test, { afterEach, beforeEach } from 'node:test'
import assert from 'node:assert/strict'
import { open } from './rig.ts'
import type { Rig } from './rig.ts'
import type { Row } from '../server/core.ts'
import { DAY } from '../server/core.ts'

let t: Rig; beforeEach(async () => { t = await open() }); afterEach(async () => { await t.close() })
type M = 'ID' | 'MY'
const iso = (n: number) => new Date(t.now + n * DAY + 8 * 3600000).toISOString().slice(0, 10), look = (m: M) => t.view(m, 'buyer', 'reorder') as Promise<Row>
const promo = (m: M) => t.approve(m, 'marketing', 'finance', 'promotion', 'p', { type: 'percent', value: 1000, min_basket: 0, priority: 1, stackable: false, skus: [], exclude: [], channels: ['*'], funded_by: 'seller', starts: iso(-1), expires: iso(20) })
const move = async (m: M, from: string, to: string, lot: string, qty: number) => { const x = await t.do(m, 'warehouse', 'transfer.send', { lot, from, to, qty }); await t.do(m, 'warehouse', 'transfer.receive', { id: x.id, received: qty }) }

for (const m of ['ID', 'MY'] as M[]) test(`R036 ${m}: a store that a promotion empties is filled from the warehouse, and nothing is bought for it`, async () => {
  const w = t.w[m], sku = w.sku.S02!, row = async () => ((await look(m)).items as Row[]).find(r => r.sku === sku && r.location === w.store)!, line = async () => ((await look(m)).send as Row[]).find(r => r.from === w.warehouse && r.to === w.store)?.lines.find((l: Row) => l.sku === sku)?.units ?? 0
  await t.do(m, 'owner', 'location.source', { store: w.store, warehouse: w.warehouse }); const all = (await row()).free as number; await move(m, w.store, w.warehouse, w.lot.S02!, all - 4); assert.equal(await line(), 0)
  await promo(m); await t.sale(m, sku, 4); const r = await row(); assert.deepEqual([r.free, r.demand, r.cut, r.suggest], [0, 0, 4, 0]); assert.equal(await line(), 3, 'three weeks of what it sold in four')
})
test('R036 a store does not give away what it is selling in a promotion', async () => {
  const w = t.w.ID, sku = w.sku.S01!, lot = w.lot.S01!, far = w.second!, line = async () => ((await look('ID')).back as Row[]).find(r => r.from === far)?.lines.find((l: Row) => l.sku === sku)?.units ?? 0, free = async (at: string) => (await t.db.one('SELECT qty n FROM free_stock WHERE location=? AND sku=?', at, sku))?.n ?? 0
  for (const store of [w.store, far]) await t.do('ID', 'owner', 'location.source', { store, warehouse: w.warehouse }); await t.sale('ID', sku, 8); await move('ID', w.store, w.warehouse, lot, await free(w.store) - 1); await move('ID', w.warehouse, far, lot, await free(w.warehouse)); assert.ok(await line() > 2, 'plenty while it sells none')
  const has = await free(far), sold = Math.ceil(has / 2); await t.db.batch([t.db.q("INSERT INTO orders(id,entity,number,channel,origin,location,fulfil,day,currency,total,state,pay,person,at) VALUES('mv1',?,'mv1','pos','pos',?,'counter','2026-12-09','IDR',0,'done','paid','test',?)", w.entity, far, t.now), t.db.q("INSERT INTO order_line(id,entity,order_id,sku,qty,fulfilled,unit,discount,net,snapshot) VALUES('lmv1',?,'mv1',?,?,?,2,1,1,'{}')", w.entity, sku, sold, sold)])
  assert.equal(await line(), 0, 'eight weeks of its own sales stay there')
})
