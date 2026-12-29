// What happens to goods after they came in: a stop, a date put right, a receipt typed too high, and goods that go back to the maker.
import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { iso, open, refuses } from './rig.ts'
import type { Rig } from './rig.ts'
import { DAY } from '../server/core.ts'

let t: Rig, n = 0
before(async () => { t = await open() })
after(async () => { await t.close() })
type M = 'ID' | 'MY'
const lotRow = async (id: string) => (await t.db.one('SELECT * FROM lot WHERE id=?', id))!
const receive = async (m: M, sku: string, more: Record<string, unknown> = {}) => (await t.do(m, 'warehouse', 'lot.receive', { location: t.w[m].store, sku: t.w[m].sku[sku], code: `${sku}-AR${++n}`, ownership: 'own', unit_cost: 1000, expiry: iso(t.now + 300 * DAY), good: 6, damaged: 0, ...more })).id as string
const file = (m: M, id: string) => t.approve(m, 'studio', 'safety', 'lotfile', id, { batch: 'A', quality: 'pass', retention_sample: 'Shelf A', packaging_copy: 'Edition 1', documents: ['Synthetic certificate'] })
const release = (m: M, id: string) => t.do(m, 'safety', 'lot.release', { id, reason: 'Complete' })
/** One vial of each kind and a released set made from them. */
async function setOf(m: M) {
  const w = t.w[m], kit = (await t.do(m, 'warehouse', 'kit.assemble', { kit: w.sku.D01, location: w.store, units: 2, code: 'AR-KIT-' + ++n })).id as string; await file(m, kit); await release(m, kit)
  return { kit, vials: (await t.db.all('SELECT child FROM lot_component WHERE parent=? ORDER BY child', kit)).map(x => x.child as string) }
}

test('R024 a partner lot stops selling when its authenticity record is stopped', async () => {
  const w = t.w.ID, d = (await t.db.one("SELECT * FROM doc WHERE entity=? AND subject=? AND kind='authenticity' AND state='approved'", w.entity, w.lot.P01))!, free = await t.free(w.sku.P01); assert(free > 0)
  await t.do('ID', 'safety', 'doc.move', { id: d.id, rev: d.rev, to: 'suspended', reason: 'The seal looks wrong' })
  assert.equal((await lotRow(w.lot.P01)).state, 'held'); assert.equal(await t.free(w.sku.P01), 0)
})

test('R037 holding a vial lot stops the sets made with it, and a set waits until every part is released', async () => {
  const m = 'ID', { kit, vials } = await setOf(m)
  await t.do(m, 'safety', 'lot.hold', { id: vials[0], reason: 'Cloudy' })
  assert.equal((await lotRow(kit)).state, 'held'); assert.deepEqual([await t.qty(kit, 'available'), await t.qty(kit, 'quarantine')], [0, 2])
  await refuses(release(m, kit), 'PART_HELD'); await release(m, vials[0]); await release(m, kit); assert.equal(await t.qty(kit, 'available'), 2)
  // The same when the paper of the vial is stopped instead.
  const d = (await t.db.one("SELECT * FROM doc WHERE subject=? AND kind='lotfile' AND state='approved'", vials[0]))!
  await t.do(m, 'safety', 'doc.move', { id: d.id, rev: d.rev, to: 'suspended', reason: 'Wrong certificate' }); assert.deepEqual([(await lotRow(vials[0])).state, (await lotRow(kit)).state], ['held', 'held'])
})

test('R037 a vial date put right to an earlier day also shortens its sets, and a set never outlives its parts', async () => {
  const m = 'MY', { kit, vials } = await setOf(m), was = (await lotRow(kit)).expiry, soon = iso(t.now + 40 * DAY), fix = (id: string, expiry: string) => t.do(m, 'warehouse', 'lot.correct', { id, expiry, reason: 'Read on the box' })
  const ask = await fix(vials[0], soon); await t.do(m, 'safety', 'approval.decide', { id: ask.pending, accept: true, reason: 'Seen' })
  assert(was > Date.parse(soon)); assert.equal((await lotRow(kit)).expiry, Date.parse(soon))
  const longer = await fix(kit, iso(t.now + 200 * DAY)); await refuses(t.do(m, 'safety', 'approval.decide', { id: longer.pending, accept: true, reason: 'Seen' }), 'PART_EXPIRY')
})

test('R033 units typed too many on receipt are taken out again, with the order, the stock value and the debt', async () => {
  const m = 'ID', w = t.w[m], sku = w.sku.P01!, po = (await t.do(m, 'buyer', 'po.save', { supplier: w.doc['supplier.ember'], lines: [{ sku, ordered: 10, unit_cost: 1000 }] })).id as string
  const books = async () => [await t.account(m, 'inventory'), await t.account(m, 'payable:supplier')], state = async () => { const x = (await t.db.one('SELECT p.state,l.received FROM po p JOIN po_line l ON l.po=p.id WHERE p.id=?', po))!; return [x.state, x.received] }, before = await books()
  const id = await receive(m, 'P01', { po, ownership: 'purchased', good: 9, damaged: 1, unit_cost: undefined }); assert.deepEqual(await state(), ['closed', 10])
  const less = (qty: number, from = 'quarantine') => t.dual(m, 'warehouse', 'manager', 'lot.miscount', { id, location: w.store, from, qty, reason: 'Typed 9 instead of 1' })
  await refuses(less(10), 'STOCK'); await less(8)
  assert.deepEqual(await state(), ['open', 2]); assert.deepEqual(await books(), [before[0] + 2000, before[1] - 2000]); assert.equal(await t.qty(id, 'quarantine'), 1)
  const shown = (await t.view(m, 'warehouse', 'lot', { id })).stock.map((s: any) => [s.bucket, s.qty]).sort(); assert.deepEqual(shown, [['damaged', 1], ['never', 8], ['quarantine', 1]])
  const bill = (await t.do(m, 'finance', 'po.invoice', { po, number: 'AR-1', amount: 2000 })).id, row = ((await t.view(m, 'finance', 'purchasing')).bills as any[]).find(b => b.id === bill)!; assert.equal(row.arrived, 2000, 'the bill is compared with what really came')
  // The cost can still be put right afterwards, for the units that are here.
  await t.dual(m, 'finance', 'controller', 'lot.cost', { id, unit_cost: 1500, reason: 'Old price' }); assert.deepEqual(await books(), [before[0] + 3000, before[1] - 3000])
  // The rest of the order can arrive now.
  await receive(m, 'P01', { po, ownership: 'purchased', good: 8, unit_cost: undefined }); assert.deepEqual(await state(), ['closed', 10])
  await less(1, 'damaged'); await less(1); assert.equal((await lotRow(id)).state, 'rejected', 'a lot that never came is finished'); await t.balanced()
})

test('R033 only a lot that was never released can lose units that never came, and never a set', async () => {
  const m = 'ID', w = t.w[m], id = await receive(m, 'S02'), ask = (lot: string) => t.dual(m, 'warehouse', 'manager', 'lot.miscount', { id: lot, location: w.store, from: 'quarantine', qty: 1, reason: 'x' })
  await file(m, id); await release(m, id); await t.do(m, 'safety', 'lot.hold', { id, reason: 'Check' }); await refuses(ask(id), 'LOT_STATE')
  const kit = (await t.do('MY', 'warehouse', 'kit.assemble', { kit: t.w.MY.sku.D01, location: t.w.MY.store, units: 1, code: 'AR-KIT-' + ++n })).id; await refuses(t.dual('MY', 'warehouse', 'manager', 'lot.miscount', { id: kit, location: t.w.MY.store, from: 'quarantine', qty: 1, reason: 'x' }), 'KIND')
})

test('R028 damaged goods of the own brand go back to the maker they were ordered from', async () => {
  const m = 'MY', w = t.w[m], sku = w.sku.S02!, po = (await t.do(m, 'buyer', 'po.save', { supplier: w.doc['supplier.ember'], lines: [{ sku, ordered: 4, unit_cost: 1000 }] })).id
  const id = await receive(m, 'S02', { po, good: 3, damaged: 1, unit_cost: undefined }), owed = await t.account(m, 'payable:supplier'), back = (lot: string) => t.do(m, 'warehouse', 'stock.move', { lot, location: w.store, from: 'damaged', to: 'supplier_return', qty: 1, reason: 'Broken' })
  await back(id); assert.equal(await t.account(m, 'payable:supplier'), owed + 1000)
  await refuses(back(await receive(m, 'S02', { good: 1, damaged: 1 })), 'OWNERSHIP')
})
