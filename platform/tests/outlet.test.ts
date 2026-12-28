// Limits between outlets of one seller, and purchase suggestions per outlet, on a real D1 engine.
import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { open, refuses } from './rig.ts'
import type { Rig } from './rig.ts'
import type { Row } from '../server/core.ts'
import { staff } from '../tools/seed.ts'

let t: Rig
before(async () => { t = await open(); const w = t.w.ID; w.who.far = await staff(t.env, w.entity, 'id.far', [['manager', w.second!], ['warehouse', w.second!], ['adviser', w.second!]], t.now) })
after(async () => { await t.close() })

test('R006 staff at one store cannot change parcels, returns, bookings or refunds of another', async () => {
  const w = t.w.ID, sale = await t.sale('ID', w.sku.S01), h = (await t.db.one('SELECT * FROM hold WHERE order_id=?', sale.id))!
  const slot = (await t.db.one('SELECT id FROM slot WHERE entity=?', w.entity))!.id
  await t.db.batch([t.db.q("INSERT INTO parcel(id,entity,order_id,state,at) VALUES('pa_far',?,?,'packed',?)", w.entity, sale.id, t.now), t.db.q("INSERT INTO booking(id,entity,slot,token_hash,name,state,at) VALUES('bo_far',?,?,'x','x','confirmed',?)", w.entity, slot, t.now)])
  await refuses(t.do('ID', 'far', 'parcel.update', { id: 'pa_far', to: 'cancelled', evidence: 'No' }), 'LOCATION')
  await refuses(t.do('ID', 'far', 'booking.attend', { id: 'bo_far' }), 'LOCATION')
  // Customers may bring goods back to any store. Turning them away is for the store that sold them.
  const r = await t.do('ID', 'far', 'rma.open', { order: sale.id, line: h.line, qty: 1, reason: 'Changed mind', seal: 'sealed' })
  await refuses(t.do('ID', 'far', 'rma.refuse', { id: r.id, reason: 'No' }), 'LOCATION')
  await t.do('ID', 'manager', 'parcel.update', { id: 'pa_far', to: 'cancelled', evidence: 'Voided' }); await t.do('ID', 'manager', 'booking.attend', { id: 'bo_far' }); await t.do('ID', 'manager', 'rma.refuse', { id: r.id, reason: 'Outside the window' })
  const { o, q } = await t.web('ID', [{ sku: w.sku.S02, qty: 1 }]), paid = await t.pay('ID', o.id, q.total); await t.do('ID', 'manager', 'order.cancel', { id: o.id, reason: 'Customer asked' })
  const refund = await t.dual('ID', 'finance', 'controller', 'refund.request', { order: o.id, tender: paid.id, amount: q.total, reason: 'Cancelled' })
  await refuses(t.do('ID', 'far', 'refund.confirm', { id: refund.id, outcome: 'confirmed', reference: 'OUT-0010' }), 'LOCATION')
})

test('R054 a suspended basket can be dropped only from its own shift', async () => {
  const w = t.w.ID, sh = (await t.view('ID', 'cashier', 'till')).shift.id, b = await t.do('ID', 'cashier', 'basket.suspend', { shift: sh, lines: [{ sku: w.sku.S01, qty: 1 }] })
  await refuses(t.do('ID', 'far', 'basket.drop', { id: b.id }), 'BASKET'); assert(await t.db.one('SELECT 1 FROM basket WHERE id=?', b.id))
  await t.do('ID', 'cashier', 'basket.drop', { id: b.id }); assert.equal(await t.db.one('SELECT 1 FROM basket WHERE id=?', b.id), null)
})

test('R036 one incoming delivery is not counted for two stores', async () => {
  const w = t.w.ID, sku = w.sku.P02
  for (const [i, loc] of [w.store, w.second!].entries()) await t.db.batch([
    t.db.q("INSERT INTO orders(id,entity,number,channel,origin,location,fulfil,day,currency,total,state,pay,person,at) VALUES(?,?,?,'pos','pos',?,'counter','2026-12-09','IDR',0,'done','paid','test',?)", 'or_t' + i, w.entity, 'T-' + i, loc, t.now - 1000),
    t.db.q("INSERT INTO order_line(id,entity,order_id,sku,qty,fulfilled,unit,net,snapshot) VALUES(?,?,?,?,28,28,1,0,'{}')", 'ol_t' + i, w.entity, 'or_t' + i, sku)])
  const need = async () => (await t.view('ID', 'buyer', 'reorder')).items.filter((x: any) => x.sku === sku).reduce((a: number, x: any) => a + x.suggest, 0), before = await need()
  await t.do('ID', 'buyer', 'po.save', { supplier: w.doc['supplier.veil'], lines: [{ sku, ordered: 10, unit_cost: 95000 }] })
  assert.equal(before - await need(), 10)
  const far = (await t.view('ID', 'far', 'reorder')).items; assert(far.length); assert(far.every((x: any) => x.location === w.second))
})

test('R036 units that wait for their check, or lie in the warehouse, are not bought again', async () => {
  const w = t.w.ID, sku = w.sku.P02, depot = (await t.db.one("SELECT id FROM location WHERE entity=? AND kind='warehouse'", w.entity))!.id
  const need = async () => (await t.view('ID', 'buyer', 'reorder')).items.filter((x: any) => x.sku === sku).reduce((a: number, x: any) => a + x.suggest, 0), before = await need(); assert(before > 4)
  const lot = async (code: string) => (await t.do('ID', 'warehouse', 'lot.receive', { location: depot, sku, code, ownership: 'purchased', supplier: w.doc['supplier.veil'], unit_cost: 95000, expiry: '2028-12-31', good: 2, damaged: 0 })).id
  const a = await lot('CHECK-1'); assert.equal(await need(), before - 2, 'waiting')
  await t.db.batch([t.db.q("UPDATE lot SET state='released' WHERE id=?", a), t.db.q("UPDATE stock SET bucket='available' WHERE lot=?", a)]); assert.equal(await need(), before - 2, 'free in the warehouse')
  const b = await lot('CHECK-2'); assert.equal(await need(), before - 4); await t.do('ID', 'safety', 'lot.reject', { id: b, reason: 'Leaks' }); assert.equal(await need(), before - 2, 'a rejected batch is bought again')
})

test('R061 a parcel cannot go over the limits its carrier accepted', async () => {
  const w = t.w.ID, lane = (max_units: number, max_ml: number) => t.approve('ID', 'warehouse', 'safety', 'lane', '', { carrier: 'Fictional carrier', service: 'Road', direction: 'outward', mode: 'road', from: 'Jakarta', to: 'Bandung', max_ml, max_units, fee: 18000, classification: 'Example', contract: 'Example', accepted: true, promise_days: 3, expires: '2027-06-01' })
  const wide = await lane(10, 100), few = await lane(1, 100), small = await lane(10, 1), { o, q } = await t.web('ID', [{ sku: w.sku.S01, qty: 2 }], { fulfil: 'delivery', lane: wide }, { address: 'Jalan Contoh 1, Bandung 40111' })
  await t.pay('ID', o.id, q.total); await t.pick('ID', o.id); const holds = (await t.db.all('SELECT id FROM hold WHERE order_id=?', o.id)).map(h => h.id), pack = (lane: string) => t.do('ID', 'warehouse', 'parcel.pack', { documents: 'Example form', order: o.id, holds, lane })
  await refuses(pack(few), 'LANE_LIMIT'); await refuses(pack(small), 'LANE_LIMIT'); assert((await pack(wide)).id)
})

test('R053 a till cannot give out more cash than it holds, and managers see only their own till differences', async () => {
  const w = t.w.ID, spare = await t.do('ID', 'far', 'till.save', { location: w.second, name: 'Far till' }), far = await t.do('ID', 'far', 'shift.open', { till: spare.id, float: 1000 })
  for (const kind of ['drop', 'paid_out']) await refuses(t.do('ID', 'far', 'shift.cash', { shift: far.id, kind, amount: 1001, reason: 'Safe' }), 'CASH_SHORT')
  await t.do('ID', 'far', 'shift.cash', { shift: far.id, kind: 'drop', amount: 1000, reason: 'Safe' }); await t.do('ID', 'far', 'shift.close', { shift: far.id, counted: 5 })
  const seen = async (who: string) => (await t.view('ID', who, 'till')).variance.some((v: any) => v.id === far.id)
  assert(await seen('far')); assert(!(await seen('manager')))
})

test('every journal balances and no stock is negative', () => t.balanced())

test('R026 supplier bills belong to the company, and only capitals and spaces are ignored in their number', async () => {
  const w = t.w.ID, po = (await t.do('ID', 'buyer', 'po.save', { supplier: w.doc['supplier.veil'], lines: [{ sku: w.sku.P02, ordered: 1, unit_cost: 95000 }] })).id, bill = (number: string) => t.do('ID', 'finance', 'po.invoice', { po, number, amount: 100 })
  assert.equal((await bill('Inv 1-11')).duplicate, false); assert.equal((await bill('INV1-11')).duplicate, true); assert.equal((await bill('INV 11-1')).duplicate, false, 'another paper')
  w.who.near = await staff(t.env, w.entity, 'id.near', [['buyer', w.second!], ['finance', w.second!]], t.now); await refuses(t.do('ID', 'near', 'po.invoice', { po, number: 'FAR-1', amount: 100 }), 'COMPANY_ONLY')
})

test('R036 a lot too close to its end is neither ready to sell nor on its way as supply', async () => {
  const w = t.w.ID, sku = w.sku.P01, end = new Date(Date.now() + 20 * 86400000).toISOString().slice(0, 10), ready = async () => ((await t.view('ID', 'finance', 'lotsums')).stock as Row[]).filter(x => x.bucket === 'available' && x.released).reduce((a, x) => a + x.qty, 0)
  const way = async () => ((await t.view('ID', 'buyer', 'reorder')).items as Row[]).filter(x => x.sku === sku).reduce((a, x) => a + x.incoming, 0), was = [await ready(), await way()]
  const { id } = await t.do('ID', 'warehouse', 'lot.receive', { location: w.warehouse, sku, code: 'LATE-1', ownership: 'purchased', supplier: w.house.ember, unit_cost: 95000, expiry: end, good: 6, damaged: 0 })
  assert.equal(await way(), was[1], 'it waits for its check, and will not sell after it'); await t.approve('ID', 'buyer', 'safety', 'authenticity', id, { packaging: 'match', lot_evidence: 'Carton label', provenance: 'Fictional distributor', expiry_checked: true }); await t.do('ID', 'safety', 'lot.release', { id, reason: 'Complete' })
  assert.equal(await ready(), was[0]); await t.do('ID', 'warehouse', 'transfer.send', { lot: id, from: w.warehouse, to: w.store, qty: 4 }); assert.equal(await way(), was[1])
})

test('R036 a set that sells makes the store buy its parts, less the sets that are still there', async () => {
  const w = t.w.ID, look = async (k: string) => { const x = ((await t.view('ID', 'buyer', 'reorder')).items as Row[]).find(x => x.sku === w.sku[k] && x.location === w.store); return x ? [x.demand, x.suggest] : [0, 0] }
  for (const k of ['V01', 'V02', 'V03']) for (const s of await t.db.all("SELECT s.lot,s.qty FROM stock s JOIN lot l ON l.id=s.lot WHERE s.entity=? AND l.sku=? AND s.bucket='available' AND s.qty>0", w.entity, w.sku[k])) await t.db.batch([t.db.q("UPDATE stock SET qty=0 WHERE lot=? AND bucket='available'", s.lot)])
  const was = await look('V01'), sold = (n: number) => t.db.batch([
    t.db.q("INSERT INTO orders(id,entity,number,channel,origin,location,fulfil,day,currency,total,state,pay,person,at) VALUES('or_set',?,'T-SET','pos','pos',?,'counter','2026-12-09','IDR',0,'done','paid','test',?)", w.entity, w.store, t.now - 1000),
    t.db.q("INSERT INTO order_line(id,entity,order_id,sku,qty,fulfilled,unit,net,snapshot) VALUES('ol_set',?,'or_set',?,?,?,1,0,'{}')", w.entity, w.sku.D01, n, n)])
  await t.db.batch([t.db.q("UPDATE stock SET qty=0 WHERE bucket='available' AND lot IN (SELECT id FROM lot WHERE sku=?)", w.sku.D01)]); await sold(28)
  assert.deepEqual(await look('V01'), [was[0] + 28, was[1] + 28]); assert(!((await t.view('ID', 'buyer', 'reorder')).items as Row[]).some(x => x.sku === w.sku.D01), 'a set is made, not bought')
  await t.db.batch([t.db.q("INSERT INTO lot(id,entity,sku,code,ownership,unit_cost,expiry,received_at,state) VALUES('lt_sets',?,?,'SETS','own',1,?,?,'released')", w.entity, w.sku.D01, t.now + 400 * 86400000, t.now), t.db.q("INSERT INTO stock(entity,lot,location,bucket,qty) VALUES(?,'lt_sets',?,'available',10)", w.entity, w.store)])
  assert.deepEqual(await look('V01'), [was[0] + 28, was[1] + 18], 'ten sets are made already')
})
