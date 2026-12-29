// Selling, payment, return and recall rules, checked on a real D1 engine.
import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { iso, open, refuses } from './rig.ts'
import type { Rig } from './rig.ts'
import { DAY } from '../server/core.ts'

let t: Rig
before(async () => { t = await open() })
after(async () => { await t.close() })
let n = 0
async function lot(code: string, good: number, days = 300) {
  const w = t.w.ID, id = (await t.do('ID', 'warehouse', 'lot.receive', { location: w.store, sku: w.sku[code], code: `${code}-T${++n}`, ownership: 'own', unit_cost: 1000, expiry: iso(t.now + days * DAY), good, damaged: 0 })).id as string
  await t.approve('ID', 'studio', 'safety', 'lotfile', id, { batch: code, quality: 'pass', retention_sample: 'Shelf A', packaging_copy: 'Edition 1', documents: ['Synthetic certificate'] })
  await t.do('ID', 'safety', 'lot.release', { id, reason: 'Dossier complete' })
  return id
}
const lineOf = async (order: string) => (await t.db.one('SELECT * FROM order_line WHERE order_id=?', order))!
const orderOf = async (id: string) => (await t.db.one('SELECT * FROM orders WHERE id=?', id))!
async function comeBack(order: string, lotId: string, seal: string, qty = 1) {
  const l = await lineOf(order), r = await t.do('ID', 'cashier', 'rma.open', { order, line: l.id, qty, reason: 'Changed mind', seal })
  await t.do('ID', 'cashier', 'rma.receive', { id: r.id, lot: lotId, location: t.w.ID.store, seal })
  return r.id as string
}

test('R089 releasing a held lot never puts an opened return back on sale', async () => {
  const w = t.w.ID, id = await lot('S01', 3, 100), sale = await t.sale('ID', w.sku.S01), rma = await comeBack(sale.id, id, 'opened')
  await t.do('ID', 'safety', 'lot.hold', { id, reason: 'Label question' }); await t.do('ID', 'safety', 'lot.release', { id, reason: 'Label confirmed' })
  assert.equal(await t.qty(id, 'available'), 2); assert.equal(await t.qty(id, 'quarantine'), 1)
  await refuses(t.do('ID', 'warehouse', 'stock.move', { lot: id, location: w.store, from: 'quarantine', to: 'disposed', qty: 1, reason: 'Tidy shelf' }), 'RETURN_OPEN'); await refuses(t.dual('ID', 'warehouse', 'safety', 'stock.move', { lot: id, location: w.store, from: 'quarantine', to: 'available', qty: 1, reason: 'Looks fine' }), 'RETURN_OPEN')
  await t.do('ID', 'manager', 'rma.close', { id: rma, disposition: 'dispose', location: w.store, reason: 'Opened' })
  assert.equal(await t.qty(id, 'quarantine'), 0)
  await t.do('ID', 'warehouse', 'stock.move', { lot: id, location: w.store, from: 'available', to: 'damaged', qty: 2, reason: 'Clear test lot' })
})

test('R055 two returns cannot both claim the one unit sold from a lot', async () => {
  const w = t.w.ID, a = await lot('S01', 1, 100), b = await lot('S01', 1, 110), sale = await t.sale('ID', w.sku.S01, 2)
  assert.equal(await t.qty(a, 'sold'), 1); assert.equal(await t.qty(b, 'sold'), 1)
  const l = await lineOf(sale.id), open = () => t.do('ID', 'cashier', 'rma.open', { order: sale.id, line: l.id, qty: 1, reason: 'Changed mind', seal: 'sealed' })
  // Another sold unit of lot A exists, so stock alone would let the wrong lot through.
  await t.db.batch([t.db.q("INSERT INTO movement(entity,lot,qty,to_loc,to_bucket,reason,ref,person,at) VALUES(?,?,1,?,'sold','count','other','test',?)", w.entity, a, w.store, t.now)])
  const r1 = await open(), r2 = await open()
  await t.do('ID', 'cashier', 'rma.receive', { id: r1.id, lot: a, location: w.store, seal: 'sealed' })
  await refuses(t.do('ID', 'cashier', 'rma.receive', { id: r2.id, lot: a, location: w.store, seal: 'sealed' }), 'LOT_NOT_SOLD')
  await t.do('ID', 'cashier', 'rma.receive', { id: r2.id, lot: b, location: w.store, seal: 'sealed' })
  await refuses(t.do('ID', 'safety', 'rma.close', { id: r1.id, disposition: 'dispose', location: w.second!, reason: 'Wrong store' }), 'RETURN_LOCATION')
})

test('R058 money that arrives after an order expired can be sent back', async () => {
  const w = t.w.ID, { o, q } = await t.web('ID', [{ sku: w.sku.S02, qty: 1 }])
  await t.do('ID', 'manager', 'order.cancel', { id: o.id, reason: 'Customer asked' })
  const late = await t.pay('ID', o.id, q.total); assert.equal(late.state, 'review')
  const before = await t.account('ID', 'unallocated'); assert(before < 0)
  await refuses(t.do('ID', 'finance', 'tender.return', { id: late.id, reference: 'OUT-0001', reason: 'Order was cancelled' }).then(r => t.do('ID', 'finance', 'approval.decide', { id: r.pending, accept: true, reason: 'Own request' })), 'SELF_APPROVAL')
  await t.dual('ID', 'finance', 'controller', 'tender.return', { id: late.id, reference: 'OUT-0002', reason: 'Order was cancelled' })
  assert.equal(await t.account('ID', 'unallocated') - before, q.total)
  assert.equal((await t.view('ID', 'finance', 'tenders')).review.some((x: any) => x.id === late.id), false)
  await refuses(t.dual('ID', 'finance', 'controller', 'tender.return', { id: late.id, reference: 'OUT-0003', reason: 'Again' }), 'TENDER')
  await refuses(t.do('ID', 'finance', 'tender.match', { id: late.id, order: o.id, reason: 'Again' }), 'TENDER')
})

test('R058 paying twice does not trap an order that is fully paid', async () => {
  const w = t.w.ID, { o, q } = await t.web('ID', [{ sku: w.sku.S02, qty: 1 }])
  await t.pay('ID', o.id, q.total); const extra = await t.pay('ID', o.id, q.total)
  assert.equal((await orderOf(o.id)).pay, 'review')
  await t.dual('ID', 'finance', 'controller', 'tender.return', { id: extra.id, reference: 'OUT-0004', reason: 'Paid twice' })
  assert.equal((await orderOf(o.id)).pay, 'paid'); await t.pick('ID', o.id)
})

test('R058 matching a payment to the right order frees the wrong one', async () => {
  const w = t.w.ID, a = await t.web('ID', [{ sku: w.sku.S02, qty: 1 }]), b = await t.web('ID', [{ sku: w.sku.S02, qty: 1 }])
  await t.pay('ID', a.o.id, a.q.total); const extra = await t.pay('ID', a.o.id, b.q.total)
  await t.do('ID', 'controller', 'tender.match', { id: extra.id, order: b.o.id, reason: 'Customer named the other order' })
  assert.equal((await orderOf(a.o.id)).pay, 'paid'); assert.equal((await orderOf(b.o.id)).pay, 'paid')
})

test('R091 a recall reaches samples given away and returns still open, and the stock can be destroyed', async () => {
  const w = t.w.ID, id = await lot('V01', 5, 100)
  await t.do('ID', 'adviser', 'sample.give', { location: w.store, sku: w.sku.V01, ref: 'visit-1', subject: 'Guest 1' })
  const bottle = await lot('S01', 2, 90), sale = await t.sale('ID', w.sku.S01), rma = await comeBack(sale.id, bottle, 'sealed')
  await t.do('ID', 'safety', 'recall.open', { lot: bottle, reason: 'Leaking pump' })
  await refuses(t.do('ID', 'manager', 'rma.close', { id: rma, disposition: 'restock', location: w.store, reason: 'Sealed' }), 'LOT_HELD')
  await t.do('ID', 'manager', 'rma.close', { id: rma, disposition: 'dispose', location: w.store, reason: 'Recalled' })
  // A refill and a trade parcel written directly, because both routes are closed in the seed.
  await t.db.batch([t.db.q("INSERT INTO movement(entity,lot,qty,from_loc,from_bucket,to_loc,to_bucket,reason,ref,person,at) VALUES(?,?,1,?,'available',?,'consumed','refill','job-1','test',?)", w.entity, id, w.store, w.store, t.now),
    t.db.q("INSERT INTO trade_parcel(id,entity,quote,recipient_enc,sku,qty,state,problem,lot,location,purge_at) VALUES('tp_test',?,'q',NULL,?,1,'sent','',?,?,?)", w.entity, w.sku.V01, id, w.store, t.now)])
  const r = await t.do('ID', 'safety', 'recall.open', { lot: id, reason: 'Wrong label' }), v = await t.view('ID', 'safety', 'recall', { id: r.id })
  assert.equal(v.items.filter((x: any) => x.kind === 'contact' && x.target.startsWith('sample:')).length, 1)
  assert.deepEqual(v.items.filter((x: any) => x.kind === 'contact' && /^(refill|trade):/.test(x.target)).map((x: any) => x.target).sort(), ['refill:job-1', 'trade:tp_test'])
  assert.equal(await t.qty(id, 'recall'), 3)
  await t.dual('ID', 'warehouse', 'safety', 'stock.move', { lot: id, location: w.store, from: 'recall', to: 'disposed', qty: 3, reason: 'Destroyed with witness' })
  assert.deepEqual((await t.view('ID', 'warehouse', 'losses')).items.filter((x: any) => x.lot === id).map((x: any) => [x.cause, x.qty, x.reason]), [['recall', 3, 'Destroyed with witness']])
  assert.equal(await t.qty(id, 'recall'), 0)
})

test('R091 a tester of a recalled lot can still be closed without a second cost', async () => {
  const w = t.w.ID, id = await lot('S03', 2, 90), ts = await t.do('ID', 'adviser', 'tester.open', { location: w.store, lot: id, check_days: 30 })
  await t.do('ID', 'safety', 'recall.open', { lot: id, reason: 'Wrong label' })
  await refuses(t.dual('ID', 'warehouse', 'safety', 'stock.move', { lot: id, location: w.store, from: 'recall', to: 'disposed', qty: 2, reason: 'Destroyed' }), 'TESTER_OPEN')
  await t.do('ID', 'adviser', 'tester.close', { id: ts.id, outcome: 'Destroyed' })
  await t.dual('ID', 'warehouse', 'safety', 'stock.move', { lot: id, location: w.store, from: 'recall', to: 'disposed', qty: 1, reason: 'Destroyed' })
  assert.equal(await t.qty(id, 'recall'), 0)
})

test('R062 goods in a labelled parcel cannot be cancelled or swapped away', async () => {
  const w = t.w.ID, { o, q } = await t.web('ID', [{ sku: w.sku.S02, qty: 1 }]); await t.pay('ID', o.id, q.total); await t.pick('ID', o.id)
  const h = (await t.db.one('SELECT * FROM hold WHERE order_id=?', o.id))!
  // Delivery lanes are closed in the seed, so the parcel is written directly.
  await t.db.batch([t.db.q("INSERT INTO parcel(id,entity,order_id,state,at) VALUES('pa_test',?,?,'labelled',?)", w.entity, o.id, t.now), t.db.q("UPDATE hold SET parcel='pa_test' WHERE id=?", h.id)])
  await refuses(t.do('ID', 'manager', 'order.cancel', { id: o.id, reason: 'Too late' }), 'PARCEL_OPEN')
  await refuses(t.do('ID', 'warehouse', 'pick.swap', { hold: h.id, lot: h.lot, reason: 'Other bottle' }), 'PARCEL_OPEN')
  await t.do('ID', 'warehouse', 'parcel.update', { id: 'pa_test', to: 'cancelled', evidence: 'Label voided' })
  await t.do('ID', 'manager', 'order.cancel', { id: o.id, reason: 'Label voided' })
  assert.equal((await orderOf(o.id)).state, 'cancelled')
})

test('R056 a cash refund cannot slip in between the count and the seal', async () => {
  const w = t.w.ID, sale = await t.sale('ID', w.sku.S02), sh = sale.shift
  const { Ctx, registry } = await import('../server/bus.ts'), c = new Ctx(t.env, w.who.cashier, t.now)
  const till = (await t.db.one("SELECT COALESCE(sum(amount),0) n FROM tender WHERE shift=? AND kind='cash'", sh))!.n
  await registry['shift.close'].run(c, { shift: sh, counted: till })
  await t.do('ID', 'cashier', 'shift.cash', { shift: sh, kind: 'paid_out', amount: 5000, reason: 'Water' })
  await refuses(c.db.batch(c.stmts), 'SHIFT_MOVED')
})

test('every journal balances and no stock is negative', () => t.balanced())
