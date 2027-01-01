// A product with stock or sales can still get another tax class. Finance asks, a second person agrees, and what was sold before keeps its tax.
import { afterEach, beforeEach, test } from 'node:test'
import assert from 'node:assert/strict'
import { open, refuses } from './rig.ts'
import type { Rig } from './rig.ts'
import { DAY, dayIn } from '../server/core.ts'

let t: Rig; beforeEach(async () => { t = await open() }); afterEach(async () => { await t.close() })
type M = 'ID' | 'MY'
const rule = async (m: M, tax_class: string, rate_bp: number, to = 'approved', days = 0) => {
  const d = await t.do(m, 'finance', 'doc.save', { kind: 'tax', subject: tax_class, data: { tax_class, label: 'Example', rate_bp, inclusive: true, starts: dayIn(m, t.now + days * DAY), invoice: 'Example', evidence: ['Example'] } })
  await t.do(m, 'finance', 'doc.move', { id: d.id, rev: 1, to: 'review', reason: 'Ready' }); if (to === 'approved') await t.do(m, 'controller', 'doc.move', { id: d.id, rev: 1, to, reason: 'Checked' })
}
const cls = async (id: string) => (await t.db.one('SELECT tax_class v FROM sku WHERE id=?', id))!.v
const lines = (id: string) => t.db.all("SELECT l.net,l.tax FROM order_line l JOIN orders o ON o.id=l.order_id WHERE l.sku=? ORDER BY o.at,o.number", id)

for (const m of ['ID', 'MY'] as const) test(`R043 ${m}: a product with stock moves to another tax class once a second person agrees, and old sales keep their tax`, async () => {
  const w = t.w[m], k = w.sku.S01!; await rule(m, 'candle', 500); await t.sale(m, k); const before = await lines(k); assert.equal(before.length > 0, true)
  const ask = { skus: [k], was_class: 'cosmetic', tax_class: ' CANDLE ', reason: 'Scented candle' }
  await refuses(t.do(m, 'buyer', 'sku.tax', ask), 'FORBIDDEN'); await refuses(t.do(m, 'finance', 'sku.tax', { ...ask, tax_class: 'Cosmetic' }), 'TAX_SAME'); await refuses(t.do(m, 'finance', 'sku.tax', { ...ask, was_class: 'other' }), 'TAX_MOVED')
  const asked = await t.do(m, 'finance', 'sku.tax', ask); assert(asked.pending); assert.equal(await cls(k), 'cosmetic')
  assert.deepEqual((await t.view(m, 'buyer', 'asking', { id: k })).items.map((x: any) => x.op), ['sku.tax'], 'the page of the product says that it waits'); await refuses(t.do(m, 'finance', 'approval.decide', { id: asked.pending, accept: true, reason: 'Mine' }), 'SELF_APPROVAL')
  await t.do(m, 'owner', 'approval.decide', { id: asked.pending, accept: true, reason: 'Checked' }); assert.equal(await cls(k), 'candle'); assert.deepEqual(await lines(k), before)
  await t.sale(m, k); const now = (await lines(k)).at(-1)!; assert.equal(now.tax, now.net - Math.floor((now.net * 10000 + 10500 / 2) / 10500), 'the next sale has the new rate')
  assert.equal((await t.db.one("SELECT count(*) n FROM audit WHERE entity=? AND op='sku.tax' AND object=?", w.entity, k))!.n, 1)
})
for (const m of ['ID', 'MY'] as const) test(`R043 ${m}: a class without an agreed rule in force is refused, so that no product stops selling`, async () => {
  const k = t.w[m].sku.S01!, go = (tax_class: string) => t.do(m, 'finance', 'sku.tax', { skus: [k], was_class: 'cosmetic', tax_class, reason: 'x' })
  await refuses(go('candle'), 'TAX_REVIEW'); await rule(m, 'candle', 500, 'approved', 9); await refuses(go('candle'), 'TAX_REVIEW'); await rule(m, 'soap', 500, 'review'); await refuses(go('soap'), 'TAX_REVIEW'); assert.equal(await cls(k), 'cosmetic')
})
test('R043 a whole group moves at once, and a product that moved meanwhile stops the request', async () => {
  const w = t.w.ID, skus = [w.sku.S01!, w.sku.S02!]; await rule('ID', 'candle', 500); await rule('ID', 'soap', 500)
  const ask = await t.do('ID', 'finance', 'sku.tax', { skus, was_class: 'cosmetic', tax_class: 'candle', reason: 'x' }), seen = (await t.view('ID', 'owner', 'approvals')).items.find((a: any) => a.id === ask.pending); assert.deepEqual(skus.map(k => seen.names[k].split(' · ')[1]), ['S01', 'S02'], 'the second person reads which products'); await t.dual('ID', 'finance', 'owner', 'sku.tax', { skus: [skus[0]], was_class: 'cosmetic', tax_class: 'soap', reason: 'x' })
  await refuses(t.do('ID', 'owner', 'approval.decide', { id: ask.pending, accept: true, reason: 'x' }), 'TAX_MOVED'); assert.deepEqual([await cls(skus[0]), await cls(skus[1])], ['soap', 'cosmetic'])
  await refuses(t.do('ID', 'finance', 'sku.tax', { skus: [t.w.MY.sku.S01!], was_class: 'cosmetic', tax_class: 'candle', reason: 'x' }), 'SKU')
})
