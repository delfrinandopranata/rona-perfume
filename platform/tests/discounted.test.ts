// Units sold at a discount don't change what to buy, as R036 asks. The buyer still sees them, also when the promotion emptied the shelf.
import test, { afterEach, beforeEach } from 'node:test'
import assert from 'node:assert/strict'
import { open } from './rig.ts'
import type { Rig } from './rig.ts'
import type { Row } from '../server/core.ts'
import { DAY } from '../server/core.ts'

let t: Rig; beforeEach(async () => { t = await open() }); afterEach(async () => { await t.close() })
const iso = (n: number) => new Date(t.now + n * DAY + 8 * 3600000).toISOString().slice(0, 10)
const promo = (m: 'ID' | 'MY') => t.approve(m, 'marketing', 'finance', 'promotion', 'p', { type: 'percent', value: 1000, min_basket: 0, priority: 1, stackable: false, skus: [], exclude: [], channels: ['*'], funded_by: 'seller', starts: iso(-1), expires: iso(20) })
for (const m of ['ID', 'MY'] as const) {
  const row = async (code: string) => ((await t.view(m, 'buyer', 'reorder')).items as Row[]).find(x => x.sku === t.w[m].sku[code] && x.location === t.w[m].store)
  test(`R036 ${m}: a product a promotion sold out stays on the list, with the units sold at a discount and no suggestion`, async () => {
    const w = t.w[m], n = (await row('S01'))!.free as number; await t.sale(m, w.sku.S01!, 2); await promo(m); await t.sale(m, w.sku.S01!, n - 2)
    const r = await row('S01'); assert.ok(r, 'the empty shelf is on the list'); assert.deepEqual([r.free, r.demand, r.cut], [0, 2, n - 2]); assert.equal(r.suggest, 2, 'only sales at full price count')
    const all = (await row('S02'))!.free as number; await t.sale(m, w.sku.S02!, all); const s = await row('S02'); assert.ok(s, 'also without any sale at full price'); assert.deepEqual([s.free, s.demand, s.cut, s.suggest], [0, 0, all, 0])
  })
  test(`R036 ${m}: a set sold at a discount shows on its vials`, async () => { const was = (await row('V01'))!; await promo(m); await t.sale(m, t.w[m].sku.D01!, 2); const r = (await row('V01'))!; assert.deepEqual([r.demand, r.cut, r.suggest], [was.demand, was.cut + 2, was.suggest]) })
}
