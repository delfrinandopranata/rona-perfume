// What the stock is worth: the shelves at cost, the same sum the books hold, and never the goods of a supplier.
import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { open, refuses } from './rig.ts'
import type { Rig } from './rig.ts'
import type { Row } from '../server/core.ts'
import { DAY } from '../server/core.ts'

let t: Rig
before(async () => { t = await open() }); after(async () => { await t.close() })
for (const m of ['ID', 'MY'] as const) test(`${m}: the shelves and the books hold the same value`, async () => {
  const w = t.w[m], see = () => t.view(m, 'finance', 'worth'), sum = (l: Row[], k = 'value') => l.reduce((a, x) => a + x[k], 0), agrees = async (x: Row) => { assert.equal(x.total, x.books); assert.equal(x.books, await t.account(m, 'inventory')); assert.equal(sum(x.places) - x.uninspected, x.total); assert.equal(sum(x.houses), sum(x.places)); assert.equal(sum((x.lots as Row[]).filter(l => l.ownership !== 'consignment')), sum(x.places)); assert.equal(sum((x.lots as Row[]).filter(l => l.ownership === 'consignment')), x.theirs.value) }
  const a = await see(); await agrees(a); assert(a.total > 0); const lot = (a.lots as Row[]).find(l => l.id === w.lot.S01)!, cost = lot.unit_cost as number; assert(cost > 0 && lot.name && lot.place && lot.house)
  const o = await t.sale(m, w.sku.S01!, 2), b = await see(); await agrees(b); assert.equal(b.total, a.total - 2 * cost)
  // A returned bottle is back in the building, and counts once somebody has inspected it.
  const line = (await t.view(m, 'manager', 'order', { id: o.id })).lines[0].id, r = await t.do(m, 'manager', 'rma.open', { order: o.id, line, qty: 1, reason: 'Unwanted', seal: 'sealed' }); await t.do(m, 'warehouse', 'rma.receive', { id: r.id, lot: w.lot.S01, location: w.store, seal: 'sealed' })
  const c = await see(); await agrees(c); assert.deepEqual([c.uninspected, c.total, c.held - b.held], [cost, b.total, cost])
  // Bought goods wait in quarantine: theirs is the value, though no till sells them yet. A supplier's own goods stay out of it.
  const got = async (ownership: string, code: string) => t.do(m, 'warehouse', 'lot.receive', { sku: w.sku.P01, code, supplier: w.doc['supplier.ember'], ownership, unit_cost: 1000, location: w.store, good: 3, damaged: 0, expiry: new Date(t.now + 400 * DAY).toISOString().slice(0, 10) })
  await got('purchased', 'WORTH-1'); await got('consignment', 'WORTH-2'); const d = await see(); await agrees(d); assert.equal(d.theirs.value - c.theirs.value, 3000); assert.deepEqual([d.total - c.total, d.held - c.held], [3000, 3000])
  const old = t.now; t.now = old + 200 * DAY; const late = await see(); assert.equal(late.old, sum(late.places)); t.now = old
  assert.equal((await t.view(m, 'owner', 'worth')).total, d.total); for (const who of ['manager', 'buyer', 'cashier']) await refuses(t.view(m, who, 'worth'), 'FORBIDDEN')
})
