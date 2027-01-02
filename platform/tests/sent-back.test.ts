// What went back to suppliers: counted once, by supplier and by trip, with a note that says nothing about cost.
import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { open, refuses } from './rig.ts'
import type { Rig } from './rig.ts'
import { DAY, dayIn } from '../server/core.ts'
import type { Row } from '../server/core.ts'

let t: Rig
before(async () => { t = await open() }); after(async () => { await t.close() })
for (const m of ['ID', 'MY'] as const) test(`${m}: goods sent back to a supplier`, async () => {
  const w = t.w[m], supplier = w.doc['supplier.ember'], sku = w.sku.P01!, start = t.now, see = (who = 'buyer') => t.view(m, who, 'sentback', {}) as Promise<Row>, later = (to: number) => { t.now = to; for (const who of Object.values(w.who)) who.stepUp = to + 300000 }
  const was = await see(), old = (was.suppliers as Row[]).find(s => s.id === supplier)?.units ?? 0
  const po = (await t.do(m, 'buyer', 'po.save', { supplier, lines: [{ sku, ordered: 40, unit_cost: 1000 }] })).id as string
  const receive = async (location: string, code: string, good: number, more: Row = {}) => (await t.do(m, 'warehouse', 'lot.receive', { location, sku, code, po, ownership: 'purchased', expiry: '2028-12-31', good, damaged: 0, ...more })).id as string, back = (lot: string, location: string, qty: number, reason: string) => t.do(m, 'warehouse', 'stock.move', { lot, location, from: 'quarantine', to: 'supplier_return', qty, reason })
  try {
    const a = await receive(w.store, 'SB-A-' + m, 20), b = await receive(w.warehouse, 'SB-B-' + m, 10), lent = await receive(w.store, 'SB-C-' + m, 10, { ownership: 'consignment' })
    await back(a, w.store, 2, 'Leaks'); await back(a, w.store, 1, 'Broken caps'); await back(lent, w.store, 4, 'Unsold'); await back(b, w.warehouse, 3, 'Wrong label'); const day = dayIn(m, t.now); later(t.now + 2 * DAY); await back(a, w.store, 5, 'Leaks')
    const x = await see(), mine = (x.suppliers as Row[]).find(s => s.id === supplier)!; assert.equal(x.units - was.units, 15); assert.equal(mine.units - old, 15); assert.equal(x.value - was.value, 11 * 1000, 'goods on consignment have no value here'); assert.ok(mine.name); assert.ok(mine.share > 0 && mine.share <= 10000); assert.equal(mine.customer, 0)
    const trips = (x.items as Row[]).filter(i => i.supplier === supplier); assert.equal(trips.length, 3); assert.equal(trips[0]!.units, 5); const first = trips.find(i => i.location === w.store && i.day === day)!; assert.equal(first.units, 7); assert.deepEqual(new Set(first.why), new Set(['Leaks', 'Broken caps', 'Unsold']))
    // The note of one trip: each lot once, with its order, and neither cost nor name.
    const note = (p: Row = {}, who = 'warehouse') => t.view(m, who, 'sentback.note', { supplier, location: w.store, day, ...p }) as Promise<Row>, n = await note()
    assert.deepEqual((n.items as Row[]).map(i => [i.id, i.qty, i.lot]).sort(), [[a, 3, 'SB-A-' + m], [lent, 4, 'SB-C-' + m]].sort()); assert.equal(n.units, 7); assert.ok((n.items as Row[]).every(i => /^PO-/.test(i.po) && i.expiry)); assert.doesNotMatch(JSON.stringify(n).replace(/"id":"\w+"/g, ''), /unit_cost|value|person|1000/, 'a random id may hold these digits'); assert.ok(n.from.name && n.place.name && n.supplier)
    await refuses(note({ day: dayIn(m, start - 9 * DAY) }), 'NOT_FOUND'); await refuses(note({ day: 'x' }), 'INPUT'); await refuses(t.view(m === 'ID' ? 'MY' : 'ID', 'buyer', 'sentback.note', { supplier, location: w.store, day }), 'NOT_FOUND')
    // Somebody who works in one store sees only what left from it, and no share, which would count other places.
    assert.deepEqual(w.who.manager!.grants, [{ role: 'manager', location: w.store }]); const own = await see('manager'); assert.ok((own.items as Row[]).length && (own.items as Row[]).every(i => i.location === w.store)); assert.ok((own.suppliers as Row[]).every(s => s.share === null)); await refuses(note({ location: w.warehouse }, 'manager'), 'NOT_FOUND')
    // Cost is for those who may see it, and the till has no business here.
    assert.equal((await see('warehouse')).value, undefined); assert.equal((await see('warehouse')).units, x.units); for (const who of ['cashier', 'marketing']) await refuses(see(who), 'FORBIDDEN')
  } finally { later(start) }
})
