// Limits between outlets of one seller, and purchase suggestions per outlet, on a real D1 engine.
import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { open, refuses } from './rig.ts'
import type { Rig } from './rig.ts'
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

test('every journal balances and no stock is negative', () => t.balanced())
