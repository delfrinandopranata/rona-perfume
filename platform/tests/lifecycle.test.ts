// Split shipments, unit cancellations and exchanges, checked on a real D1 engine.
import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { iso, open, refuses } from './rig.ts'
import type { Rig } from './rig.ts'
import { DAY } from '../server/core.ts'
import type { Row } from '../server/core.ts'

let t: Rig, lane = ''
before(async () => {
  t = await open()
  lane = await t.approve('ID', 'warehouse', 'safety', 'lane', '', { carrier: 'Fictional carrier', service: 'Road', direction: 'outward', mode: 'road', from: 'Jakarta', to: 'Bandung', max_ml: 100, max_units: 10, fee: 15001, classification: 'Example', contract: 'Example', accepted: true, promise_days: 3, expires: iso(t.now + 90 * DAY) })
})
after(async () => { await t.close() })
const orderOf = async (id: string) => (await t.db.one('SELECT * FROM orders WHERE id=?', id))!
const deliver = async (lines: object[]) => { const { o, q } = await t.web('ID', lines as any, { fulfil: 'delivery', lane }, { address: 'Jalan Contoh 1, Bandung 40111', contact: 'guest@example.com', contact_kind: 'email' }); await t.pay('ID', o.id, q.total); await t.pick('ID', o.id); return { id: o.id as string, total: q.total as number } }
const send = async (order: string, holds: string[]) => { const p = await t.do('ID', 'warehouse', 'parcel.pack', { documents: 'Example form', order, holds, lane }); await t.do('ID', 'warehouse', 'parcel.update', { id: p.id, to: 'labelled', tracking: 'TRACK-1', evidence: 'Label printed' }); await t.do('ID', 'warehouse', 'parcel.update', { id: p.id, to: 'accepted', evidence: 'Carrier receipt' }) }

test('R052 one line ships, the other is cancelled, and the money adds up to nothing left over', async () => {
  const w = t.w.ID, deposits = await t.account('ID', 'deposits'), o = await deliver([{ sku: w.sku.S01, qty: 1 }, { sku: w.sku.S02, qty: 1 }])
  const lines = await t.db.all('SELECT l.*,h.id hold FROM order_line l JOIN hold h ON h.line=l.id WHERE l.order_id=?', o.id), a = lines.find(x => x.sku === w.sku.S01)!, b = lines.find(x => x.sku === w.sku.S02)!
  await send(o.id, [a.hold]); assert.equal((await orderOf(o.id)).state, 'open')
  await refuses(t.do('ID', 'manager', 'order.cancel_units', { id: o.id, line: a.id, qty: 1, reason: 'Already gone' }), 'QUANTITY')
  assert.equal((await t.do('ID', 'manager', 'order.cancel_units', { id: o.id, line: b.id, qty: 1, reason: 'Customer asked' })).state, 'done')
  const tender = (await t.db.one('SELECT id FROM tender WHERE order_id=?', o.id))!.id
  const refund = (amount: number) => t.dual('ID', 'finance', 'controller', 'refund.request', { order: o.id, tender, amount, reason: 'Cancelled unit' })
  await refuses(refund(b.net + 1), 'REFUND_CEILING')
  await t.do('ID', 'finance', 'refund.confirm', { id: (await refund(b.net)).id, outcome: 'confirmed', reference: 'OUT-0009' })
  // The bank shows the refund later. It clears the transfer once, and only for the same amount.
  const seen = async (reference: string, amount: number) => { await t.do('ID', 'finance', 'bank.import', { account: 'MAIN', rows: [{ reference, amount, day: '2026-12-10' }] }); return (await t.db.one('SELECT id FROM bank_entry WHERE reference=?', reference))!.id }, open = (await t.view('ID', 'finance', 'settlements')).outgoing.find((x: any) => x.kind === 'refund' && x.amount === b.net), clearing = await t.account('ID', 'clearing:transfer')
  await refuses(t.do('ID', 'finance', 'bank.book', { bank: await seen('OUT-A', -b.net - 1), as: 'refund', target: open.id }), 'BANK_DIFFERENCE'); await t.do('ID', 'finance', 'bank.book', { bank: await seen('OUT-B', -b.net), as: 'refund', target: open.id }); assert.equal(await t.account('ID', 'clearing:transfer') - clearing, b.net)
  await refuses(t.do('ID', 'finance', 'bank.book', { bank: await seen('OUT-C', -b.net), as: 'refund', target: open.id }), 'TARGET')
  assert.equal(await t.account('ID', 'deposits'), deposits)
  const earned = (await t.db.one("SELECT delta FROM points WHERE kind='earned' AND ref=?", o.id))!.delta
  assert.equal(earned, Math.floor((a.net + 15001) / 10000))
})

test('R052 units inside a labelled parcel stay with the order', async () => {
  const w = t.w.ID, o = await deliver([{ sku: w.sku.S02, qty: 1 }]), h = (await t.db.one('SELECT * FROM hold WHERE order_id=?', o.id))!
  await t.do('ID', 'warehouse', 'parcel.pack', { documents: 'Example form', order: o.id, holds: [h.id], lane })
  await refuses(t.do('ID', 'manager', 'order.cancel_units', { id: o.id, line: h.line, qty: 1, reason: 'Too late' }), 'PARCEL_OPEN')
})

test('R052 an unpaid order is not cut down, and cancelling every unit closes a paid one', async () => {
  const w = t.w.ID, u = await t.web('ID', [{ sku: w.sku.S02, qty: 2 }]), line = (await t.db.one('SELECT id FROM order_line WHERE order_id=?', u.o.id))!.id
  const cut = (qty: number) => t.do('ID', 'manager', 'order.cancel_units', { id: u.o.id, line, qty, reason: 'Customer asked' })
  await refuses(cut(1), 'UNPAID'); await t.pay('ID', u.o.id, u.q.total)
  assert.equal((await cut(1)).state, 'open'); assert.equal((await cut(1)).state, 'cancelled')
})

test('R032 a suspended dossier also stops packing goods that were already picked', async () => {
  const w = t.w.ID, o = await deliver([{ sku: w.sku.S03, qty: 1 }]), h = (await t.db.one('SELECT * FROM hold WHERE order_id=?', o.id))!
  await t.do('ID', 'safety', 'doc.move', { id: w.doc['dossier.S03'], rev: 1, to: 'suspended', reason: 'Withdrawn' })
  await refuses(t.do('ID', 'warehouse', 'parcel.pack', { documents: 'Example form', order: o.id, holds: [h.id], lane }), 'DOSSIER_BLOCKED')
})

test('R055 one return pairs with one exchange sale', async () => {
  const w = t.w.ID, sale = await t.sale('ID', w.sku.S01), line = (await t.db.one('SELECT id FROM order_line WHERE order_id=?', sale.id))!.id
  const r = await t.do('ID', 'cashier', 'rma.open', { order: sale.id, line, qty: 1, reason: 'Other scent', seal: 'sealed' })
  await t.sale('ID', w.sku.S02, 1, { exchange: r.id }); await refuses(t.sale('ID', w.sku.S02, 1, { exchange: r.id }), 'EXCHANGED')
  // The replacement names what is still owed for the old goods, until all of it has been asked for.
  const swap = (await t.db.one('SELECT id FROM orders WHERE exchange_of=?', r.id))!.id, owed = async () => (await t.view('ID', 'cashier', 'order', { id: swap })).exchange, value = (await t.db.one('SELECT value FROM rma WHERE id=?', r.id))!.value, lot = (await t.db.one('SELECT lot FROM hold WHERE order_id=?', sale.id))!.lot, tender = (await t.db.one('SELECT id FROM tender WHERE order_id=?', sale.id))!.id
  assert.deepEqual([(await owed()).order, (await owed()).rma, (await owed()).rest], [sale.id, r.id, value])
  await t.do('ID', 'cashier', 'rma.receive', { id: r.id, lot, location: w.store, seal: 'sealed' })
  const asked = await t.do('ID', 'cashier', 'refund.request', { order: sale.id, tender, rma: r.id, amount: value, reason: 'Other scent' }); assert.ok(asked.pending); assert.equal((await owed()).rest, 0, 'waiting for approval counts as asked')
  assert.equal((await t.view('ID', 'warehouse', 'order', { id: swap })).exchange, undefined, 'only people who handle money see it')
})

test('every journal balances and no stock is negative', () => t.balanced())

test('parcels that wait for the store stand before those that are already on their way', async () => {
  const w = t.w.ID, pack = async () => { const o = await deliver([{ sku: w.sku.S02, qty: 1 }]), h = (await t.db.one('SELECT id FROM hold WHERE order_id=?', o.id))!.id; return { o: o.id, h } }, first = await pack(); await send(first.o, [first.h]); t.now += 60000
  const next = await pack(); await t.do('ID', 'warehouse', 'parcel.pack', { documents: 'Example form', order: next.o, holds: [next.h], lane }); const d = await t.view('ID', 'warehouse', 'dispatch'), at = (id: string) => d.parcels.findIndex((p: any) => p.order_id === id)
  assert(at(next.o) >= 0 && at(first.o) > at(next.o)); assert.equal(d.more, false); assert.equal(d.parcels[at(next.o)].ext, null)
})
test('R064 and R059 a parcel the carrier lost ends the claim, and the buyer is paid back without goods', async () => {
  const w = t.w.ID, o = await deliver([{ sku: w.sku.S01, qty: 2 }, { sku: w.sku.S02, qty: 1 }]), hold = await t.db.all('SELECT id,line,lot,qty FROM hold WHERE order_id=?', o.id); await send(o.id, hold.map(h => h.id))
  const p = (await t.db.one('SELECT id FROM parcel WHERE order_id=?', o.id))!.id, lost = () => t.do('ID', 'manager', 'parcel.lost', { id: p, evidence: 'Carrier wrote on 10 December' }), todo = async () => ((await t.view('ID', 'warehouse', 'dispatch')).parcels as Row[]).some(x => x.id === p)
  await refuses(lost(), 'PARCEL'); await t.do('ID', 'warehouse', 'parcel.update', { id: p, to: 'claim', evidence: 'Not arrived' }); assert.equal(await todo(), true); await refuses(t.do('ID', 'warehouse', 'parcel.lost', { id: p, evidence: 'x' }), 'FORBIDDEN')
  // One unit had been asked back before. That request keeps its unit, and the rest is written off here.
  const asked = await t.do('ID', 'cashier', 'rma.open', { order: o.id, line: hold.find(h => h.qty === 2)!.line, qty: 1, reason: 'Never came', seal: 'unknown' }), sell = await t.qty(w.lot.S01, 'available'), cogs = await t.account('ID', 'cogs')
  assert.equal((await lost()).units, 2); await refuses(lost(), 'PARCEL'); await refuses(t.do('ID', 'warehouse', 'parcel.update', { id: p, to: 'delivered', evidence: 'Found' }), 'TRANSITION'); assert.equal(await todo(), false)
  const gone = ((await t.view('ID', 'finance', 'losses')).items as Row[]).filter(r => r.cause === 'parcel'); assert.equal(gone.reduce((a, r) => a + r.qty, 0), 2); assert(gone.every(r => r.reason === '' && r.value > 0))
  assert.equal(await t.qty(w.lot.S01, 'available'), sell, 'nothing goes back to the shelf'); assert.equal(await t.account('ID', 'cogs'), cogs, 'the cost stays')
  const back = await t.db.all("SELECT * FROM rma WHERE order_id=? AND state='closed' ORDER BY value", o.id), pay = (await t.db.one('SELECT id FROM tender WHERE order_id=?', o.id))!.id, net = (await t.db.one('SELECT sum(net) n FROM order_line WHERE order_id=?', o.id))!.n; assert.deepEqual(back.map(r => r.disposition), ['lost', 'lost']); assert.equal(back.reduce((a, r) => a + r.value, asked.value), net)
  const deposits = await t.account('ID', 'deposits'); for (const r of back) { const f = (await t.dual('ID', 'care', 'finance', 'refund.request', { order: o.id, tender: pay, amount: r.value, rma: r.id, reason: 'Lost' })) as Row; await t.do('ID', 'finance', 'refund.confirm', { id: f.id, outcome: 'confirmed', reference: 'LOST-' + r.id.slice(-5) }) }
  assert.equal(await t.account('ID', 'deposits'), deposits); await t.balanced()
})
test('R064 a claimed parcel that turns up is delivered', async () => {
  const o = await deliver([{ sku: t.w.ID.sku.S01, qty: 1 }]); await send(o.id, (await t.db.all('SELECT id FROM hold WHERE order_id=?', o.id)).map(h => h.id)); const p = (await t.db.one('SELECT id FROM parcel WHERE order_id=?', o.id))!.id
  for (const to of ['claim', 'delivered']) await t.do('ID', 'warehouse', 'parcel.update', { id: p, to, evidence: 'Seen' }); assert.equal((await t.db.one('SELECT state FROM parcel WHERE id=?', p))!.state, 'delivered'); await refuses(t.do('ID', 'manager', 'parcel.lost', { id: p, evidence: 'x' }), 'PARCEL')
})
