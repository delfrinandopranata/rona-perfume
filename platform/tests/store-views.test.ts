import test from 'node:test'
import assert from 'node:assert/strict'
import { open, refuses } from './rig.ts'

test('store reads answer for both markets and keep cost, scope and other sellers out', async () => {
  const t = await open()
  try {
    for (const m of ['ID', 'MY'] as const) {
      const w = t.w[m], other = t.w[m === 'ID' ? 'MY' : 'ID']
      assert.equal((await t.view(m, 'marketing', 'scent', { id: w.scent.pagi })).copy.length, 3)
      await refuses(t.view(m, 'marketing', 'scent', { id: other.scent.pagi }), 'SCENT')
      await refuses(t.view(m, 'safety', 'lot', { id: other.lot.S01 }), 'LOT')
      const lot = await t.view(m, 'warehouse', 'lot', { id: w.lot.V01 })
      assert(!('unit_cost' in lot)); assert.equal(lot.inside[0].code, 'TRIO-1'); assert(lot.movements.length > 1)
      const till = await t.view(m, 'cashier', 'lot', { id: w.lot.S01 }); assert.equal(till.movements.length, 0); assert.equal(till.deep, false)
      assert('unit_cost' in await t.view(m, 'buyer', 'lot', { id: w.lot.S01 }))
      const book = await t.view(m, 'finance', 'prices'); assert(book.items.find((x: any) => x.code === 'S01').live)
      assert((await t.view(m, 'safety', 'compliance')).items.every((x: any) => x.state === 'approved'))
      const kit = (await t.view(m, 'studio', 'discovery')).kits[0]; assert.equal(kit.recipe.length, 3); assert.equal(kit.possible.find((x: any) => x.location === w.store).units, 28)
      assert.equal((await t.view(m, 'warehouse', 'purchasing')).money, false)
      assert((await t.view(m, 'manager', 'operators')).items.length >= 2)
      await refuses(t.view(m, 'cashier', 'prices'), 'FORBIDDEN'); await refuses(t.view(m, 'cashier', 'shifts'), 'FORBIDDEN')
    }
  } finally { await t.close() }
})
test('dispatch, returns and shifts follow one pickup order and one counter sale', async () => {
  const t = await open()
  try {
    const w = t.w.ID, { o } = await t.web('ID', [{ sku: w.sku.S01, qty: 2 }])
    const row = () => t.view('ID', 'warehouse', 'dispatch').then(d => d.orders.find((x: any) => x.id === o.id))
    assert.equal((await row()).to_pick, 2)
    await t.pay('ID', o.id, 778000); await t.pick('ID', o.id); assert.deepEqual([(await row()).to_pick, (await row()).picked], [0, 2])
    // The second store's cashier has no view of the first store's work.
    assert.equal((await t.view('ID', 'cashier2', 'dispatch')).orders.length, 0)
    const s = await t.sale('ID', w.sku.S02), line = (await t.view('ID', 'cashier', 'order', { id: s.id })).lines[0].id
    await t.do('ID', 'cashier', 'rma.open', { order: s.id, line, qty: 1, reason: 'Changed mind', seal: 'sealed' })
    const r = (await t.view('ID', 'cashier', 'returns')).items[0]; assert.equal(r.sold[0].lot, w.lot.S02); assert.equal((await t.view('ID', 'cashier2', 'returns')).items.length, 0)
    await t.do('ID', 'cashier', 'shift.close', { shift: s.shift, counted: 0 })
    const sh = (await t.view('ID', 'finance', 'shifts')).items[0]; assert.equal(sh.state, 'variance'); assert.equal(sh.expected - sh.counted, s.total)
  } finally { await t.close() }
})
