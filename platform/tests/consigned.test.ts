// Goods that belong to a supplier until they are sold: what is still here and until when it can go back, what one settlement pays for, and terms that came after the goods.
import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { open, refuses } from './rig.ts'
import type { Rig } from './rig.ts'
import { DAY, dayIn } from '../server/core.ts'
import type { Row } from '../server/core.ts'

let t: Rig, n = 0
before(async () => { t = await open() }); after(async () => { await t.close() })
const markets = ['ID', 'MY'] as const, supplierOf = (m: 'ID' | 'MY') => t.w[m].doc['supplier.ember']
const terms = (m: 'ID' | 'MY', data: Row) => t.approve(m, 'buyer', 'finance', 'consignment', supplierOf(m), { return_days: 30, evidence: ['Signed terms'], expires: '2027-12-01', ...data })
const arrive = async (m: 'ID' | 'MY', good: number, location = t.w[m].store) => {
  const id = (await t.do(m, 'warehouse', 'lot.receive', { location, sku: t.w[m].sku.P01, code: 'CG-' + ++n, ownership: 'consignment', supplier: supplierOf(m), unit_cost: 700, expiry: '2028-12-31', good, damaged: 0 })).id as string
  await t.approve(m, 'warehouse', 'safety', 'authenticity', id, { packaging: 'match', lot_evidence: 'Photo', provenance: 'Invoice', expiry_checked: true }); await t.do(m, 'safety', 'lot.release', { id, reason: 'Checked' }); return id
}
const only = (m: 'ID' | 'MY') => t.db.batch([t.db.q("UPDATE lot SET state='held' WHERE sku=? AND state='released'", t.w[m].sku.P01)])
const pass = async (days: number) => { t.now += days * DAY; await t.db.batch([t.db.q('UPDATE session SET created=?1,seen=?1,step_up=?1,expires=?2', t.now, t.now + DAY)]); for (const m of markets) for (const a of Object.values(t.w[m].who)) a.stepUp = t.now + DAY }
const job = async (m: 'ID' | 'MY', who: string) => (await t.view(m, who, 'console')).work.find((x: Row) => x.id === 'goback')

for (const m of markets) test(`R028 ${m}: terms approved after the goods came can still be put on them, once, and count from the day they came`, async () => {
  const w = t.w[m]; await only(m); const came = t.now, lot = await arrive(m, 5), of = async () => (await t.db.one('SELECT terms,commission_bp,return_by,rev FROM lot WHERE id=?', lot))!, put = (who = 'buyer', id = lot) => t.do(m, who, 'lot.terms', { id })
  assert.equal((await of()).terms, null); await refuses(put(), 'TERMS_NONE'); const first = await t.sale(m, w.sku.P01), owes = async (order: string) => (await t.db.one('SELECT i.amount,i.gross FROM consign_item i JOIN hold h ON h.id=i.ref WHERE h.order_id=?', order))!
  assert.deepEqual({ ...await owes(first.id) }, { amount: 700, gross: 0 }); await pass(1); const deal = await terms(m, { commission_basis: 'share', commission_bp: 4000 })
  await refuses(put('warehouse'), 'FORBIDDEN'); await refuses(put('buyer', w.lot.S01), 'TERMS_FIXED'); await put(); const now = await of(); assert.deepEqual([now.terms.split('@')[0], now.commission_bp, now.return_by], [deal, 4000, came + 30 * DAY]); await refuses(put('finance'), 'TERMS_FIXED')
  // What was sold before stays owed as it was booked.
  const next = await owes((await t.sale(m, w.sku.P01)).id); assert(next.gross > 0); assert.equal(next.amount, next.gross - Math.round(next.gross * .4)); assert.equal((await owes(first.id)).amount, 700); await t.balanced()
})

for (const m of markets) test(`R028 ${m}: goods of a supplier that are still here are listed with the last day to send them back`, async () => {
  const w = t.w[m]; await terms(m, { commission_basis: 'unit_cost' }); await only(m); await t.db.batch([t.db.q('UPDATE lot SET return_by=NULL')]); const lot = await arrive(m, 4), at = async (who = 'buyer') => ((await t.view(m, who, 'consigned')).items as Row[]).find(r => r.id === lot)
  const r = (await at())!; assert.deepEqual([r.units, r.return_by, r.supplier, r.places.map((p: Row) => p.units)], [4, t.now + 30 * DAY, supplierOf(m), [4]]); assert.equal((await t.view(m, 'buyer', 'consigned')).items.some((x: Row) => x.id === w.lot.P01), false, 'bought goods are not on it')
  assert.equal(await job(m, 'manager'), undefined); await refuses(t.view(m, 'cashier', 'consigned'), 'FORBIDDEN'); assert(!JSON.stringify(await t.view(m, 'warehouse', 'consigned')).includes('cost'))
  await pass(17); assert.deepEqual([(await job(m, 'manager')).n, (await job(m, 'manager')).late], [1, 0]); assert.equal(await job(m, 'cashier'), undefined)
  await pass(11); assert.equal((await job(m, 'warehouse')).late, 1)
  await t.do(m, 'warehouse', 'stock.move', { lot, location: w.store, from: 'available', to: 'supplier_return', qty: 4, reason: 'Unsold' }); assert.equal(await job(m, 'manager'), undefined); assert.equal(await at(), undefined)
})

test('R028 another store\'s goods are not on the list of a manager, and goods past their day stay on it without a job', async () => {
  const w = t.w.ID; await only('ID'); const lot = await arrive('ID', 3, w.second!), has = async (who: string) => ((await t.view('ID', who, 'consigned')).items as Row[]).some(r => r.id === lot)
  assert.equal(await has('manager'), false); assert.equal(await has('buyer'), true); await pass(31); assert.equal(await has('buyer'), true); assert.equal(await job('ID', 'warehouse'), undefined)
})

for (const m of markets) test(`R028 ${m}: a settlement shows what it pays for, and a later return names the settlement it corrects`, async () => {
  const w = t.w[m], supplier = supplierOf(m), buying = async () => t.view(m, 'finance', 'purchasing'), read = (who: string, statement = '') => t.view(m, who, 'consign.items', { supplier, ...(statement ? { statement } : {}) }), settle = async () => { const { amount } = (await buying()).consignment.find((x: Row) => x.supplier === supplier); return (await t.dual(m, 'finance', 'controller', 'consign.settle', { supplier, day: dayIn(m, t.now), expect: amount })) }
  await terms(m, { commission_basis: 'share', commission_bp: 3000 }); await only(m); const lot = await arrive(m, 6), s = await t.sale(m, w.sku.P01, 3), line = (await t.db.one('SELECT id FROM order_line WHERE order_id=?', s.id))!.id
  const back = async () => { const r = await t.do(m, 'cashier', 'rma.open', { order: s.id, line, qty: 1, reason: 'Unwanted', seal: 'sealed' }); await t.do(m, 'warehouse', 'rma.receive', { id: r.id, lot, location: w.store, seal: 'sealed' }); await t.do(m, 'manager', 'rma.close', { id: r.id, location: w.store, reason: 'Checked', disposition: 'restock' }) }
  await back(); const open = await read('finance'), mine = (open.items as Row[]).find(r => r.lot === lot)!, owed = (await buying()).consignment.find((x: Row) => x.supplier === supplier)
  assert.deepEqual([mine.sold, mine.back, mine.gross - mine.commission], [3, 1, mine.amount]); assert.equal((open.items as Row[]).reduce((a, r) => a + r.amount, 0), owed.amount); assert.equal(open.amount, owed.amount)
  await settle(); const st = (await buying()).statements[0], paid = await read('buyer', st.id); assert.deepEqual([paid.amount, paid.day], [st.amount, st.day]); assert.deepEqual(paid.items, open.items, 'the same goods, now paid'); assert.equal((await read('finance')).items.length, 0)
  await back(); const fix = (await read('finance')).items as Row[]; assert.equal(fix.length, 1); assert.deepEqual([fix[0].sold, fix[0].back, fix[0].corrects], [0, 1, st.day]); assert(fix[0].amount < 0); assert.deepEqual((await read('buyer', st.id)).items, paid.items, 'paid history stays')
  for (const who of ['warehouse', 'manager', 'cashier']) await refuses(read(who), 'FORBIDDEN'); await refuses(t.view(m === 'ID' ? 'MY' : 'ID', 'finance', 'consign.items', { supplier, statement: st.id }), 'STATEMENT'); assert(!JSON.stringify(paid).includes(s.id), 'no order is named')
})
test('the books still balance', () => t.balanced())

for (const m of markets) test(`R028 ${m}: a settlement on paper for the owner of the goods, before and after it is paid`, async () => {
  const w = t.w[m], supplier = supplierOf(m), see = (statement = '', who = 'finance') => t.view(m, who, 'consign.paper', { supplier, ...(statement ? { statement } : {}) }) as Promise<Row>
  await pass(1); await terms(m, { commission_basis: 'share', commission_bp: 4000 }); await only(m); const lot = await arrive(m, 6), was = await see(); await t.sale(m, w.sku.P01); await t.sale(m, w.sku.P01); let x = await see()
  assert.deepEqual([x.ref, x.day, x.sold - was.sold, was.left - x.left], [null, null, 2, 2], 'what is sold is no longer with us'); const mine = x.items.find((r: Row) => r.lot === lot); assert.deepEqual([mine.sold, mine.back], [2, 0]); assert.equal(mine.amount, mine.gross - mine.commission); assert.ok(x.supplier && x.from.name)
  // Paid: the paper keeps what it paid for, and the next one starts empty and names the day of this one.
  await t.dual(m, 'finance', 'controller', 'consign.settle', { supplier, day: dayIn(m, t.now), expect: x.amount })
  const st = await t.db.one('SELECT id,amount FROM consign_statement WHERE supplier=? ORDER BY at DESC LIMIT 1', supplier), p = await see(st!.id); assert.deepEqual([p.amount, p.items, p.day], [x.amount, x.items, dayIn(m, t.now)]); assert.equal(p.ref, st!.id.slice(-8).toUpperCase())
  x = await see(); assert.deepEqual([x.items, x.amount, x.since], [[], 0, p.day]); assert.doesNotMatch(JSON.stringify(p), /or_|ho_|unit_cost|"location"|contact/)
  await refuses(see('', 'manager'), 'FORBIDDEN'); await refuses(t.view(m === 'ID' ? 'MY' : 'ID', 'finance', 'consign.paper', { supplier }), 'SUPPLIER'); await refuses(see('cs_none'), 'STATEMENT')
})
