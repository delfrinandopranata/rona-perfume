// The account of a supplier: bills, credit notes and payments in order, the balance after each, and nobody else's money.
import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { open, refuses } from './rig.ts'
import type { Rig } from './rig.ts'
import { DAY, dayIn } from '../server/core.ts'
import type { Row } from '../server/core.ts'

let t: Rig, n = 0
before(async () => { t = await open() }); after(async () => { await t.close() })
for (const m of ['ID', 'MY'] as const) test(`${m}: the account of a supplier`, async () => {
  const w = t.w[m], supplier = w.doc['supplier.ember'], start = t.now, day = (d = 0) => dayIn(m, t.now + d * DAY), see = (p: Row = {}, who = 'finance') => t.view(m, who, 'purchasing.account', { supplier, ...p }) as Promise<Row>
  const later = (to = t.now + DAY) => { t.now = to; for (const who of Object.values(w.who)) who.stepUp = to + 300000 }
  const po = (await t.do(m, 'buyer', 'po.save', { supplier, lines: [{ sku: w.sku.P01, ordered: 20, unit_cost: 1000 }] })).id as string, bill = async (number: string, amount: number, more: Row = {}) => (await t.do(m, 'finance', 'po.invoice', { po, number: m + number, amount, ...more })).id as string
  const bank = async (amount: number, more: Row) => { const reference = `ACC-${m}-${++n}`; await t.do(m, 'finance', 'bank.import', { account: 'MAIN', rows: [{ reference, amount, day: day() }] }); await t.do(m, 'finance', 'bank.book', { bank: (await t.db.one('SELECT id FROM bank_entry WHERE reference=?', reference))!.id, as: 'supplier', ...more }); return reference }
  const told = (x: Row) => (x.items as Row[]).map(i => [i.what, i.amount, i.balance, !!i.open])
  try {
    let x = await see(); assert.deepEqual([x.items, x.opening, x.closing, x.late], [[], 0, 0, 0]); assert.ok(x.supplier && x.buyer.name)
    const a = await bill('-A', 5000, { due: day(2) }); later(); const b = await bill('-B', 3000, { due: day(1) }), k = await bill('-C', 1000, { credit: true }), gone = await bill('-GONE', 700); await t.do(m, 'finance', 'po.invoice_fix', { id: gone, amount: 0, reason: 'Withdrawn' }); later()
    // One transfer for a bill less a credit note reads as one line that names both.
    const ref = await bank(-4000, { bills: [a, k] }); later(); x = await see()
    assert.deepEqual(told(x).slice(0, 1), [['bill', 5000, 5000, false]]); assert.deepEqual(new Set(told(x).slice(1, 3).map(r => r[0])), new Set(['bill', 'credit'])); assert.deepEqual(told(x)[3], ['paid', -4000, 3000, false]); assert.equal(x.items.length, 4)
    assert.deepEqual([x.items[3].number, x.items[3].pays], [ref, [m + '-A', m + '-C']]); assert.deepEqual([x.billed, x.credit, x.paid, x.closing, x.late], [8000, -1000, -4000, 3000, 3000]); assert.equal(x.opening + x.billed + x.credit + x.paid, x.closing)
    // The end is what the list of who is owed what says too.
    assert.equal(((await t.view(m, 'finance', 'owed', {})).suppliers as Row[]).find(s => s.id === supplier)!.total, x.closing)
    // Fewer days: what came before stands in the opening balance, what came later is left out.
    const some = await see({ from: day(-1), to: day(-1) }); assert.deepEqual([some.opening, told(some).map(r => r[0]), some.closing], [7000, ['paid'], 3000]); const first = await see({ to: day(-3) }); assert.equal(first.closing, 5000); await refuses(see({ from: day(), to: day(-1) }), 'INPUT')
    // A credit that the supplier pays back, and money booked without a bill, which is counted and belongs to no account.
    await bank(-3000, { bills: [b] }); const back = await bill('-D', 400, { credit: true }); assert.equal((await see()).closing, -400); await bank(400, { bills: [back] }); assert.equal((await see()).loose, 0); await bank(-250, { note: 'PRIVATE-NOTE' }); x = await see(); assert.deepEqual([x.closing, x.loose, x.items.at(-1).balance], [0, 1, 0]); assert.ok((x.items as Row[]).some(i => i.what === 'refund' && i.amount === 400)); assert.doesNotMatch(JSON.stringify(x), /PRIVATE|Withdrawn|GONE/)
    // Another supplier's account stays empty, and each role and country sees only its own.
    const other = await t.approve(m, 'buyer', 'finance', 'supplier', (await t.db.one('SELECT subject FROM doc WHERE id=?', supplier))!.subject, JSON.parse((await t.db.one('SELECT data FROM doc WHERE id=?', supplier))!.data)); assert.deepEqual((await see({ supplier: other })).items, [])
    for (const who of ['manager', 'warehouse', 'cashier']) await refuses(see({}, who), 'FORBIDDEN'); assert.equal((await see({}, 'owner')).closing, 0); await refuses(t.view(m === 'ID' ? 'MY' : 'ID', 'finance', 'purchasing.account', { supplier }), 'SUPPLIER'); await refuses(see({ supplier: w.store }), 'SUPPLIER')
  } finally { later(start) }
})
