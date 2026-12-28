// A purchase from order to payment when it does not go straight: goods sent back, a price that changed, a credit note, a supplier whose approval ended.
import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { open } from './rig.ts'
import type { Rig } from './rig.ts'
import { dayIn } from '../server/core.ts'
import type { Row } from '../server/core.ts'
import { disagree } from './days.ts'

let t: Rig, n = 0
before(async () => { t = await open() }); after(async () => { await t.close() })
type M = 'ID' | 'MY'
const markets: M[] = ['ID', 'MY'], code = (e: Promise<unknown>) => e.then(() => 'done', (x: Row) => String(x.code)), shop = (m: M) => t.view(m, 'finance', 'purchasing', { n: '1000' })
const order = async (m: M, ordered = 5, unit_cost = 1000) => (await t.do(m, 'buyer', 'po.save', { supplier: t.w[m].doc['supplier.ember'], lines: [{ sku: t.w[m].sku.P01, ordered, unit_cost }] })).id as string
const arrive = async (m: M, po: string, good: number, ownership = 'purchased', damaged = 0) => (await t.do(m, 'warehouse', 'lot.receive', { location: t.w[m].store, sku: t.w[m].sku.P01, code: 'BY-' + ++n, po, ownership, expiry: '2028-12-31', good, damaged })).id as string
const bill = async (m: M, po: string, amount: number, more: Row = {}) => (await t.do(m, 'finance', 'po.invoice', { po, number: 'BY-' + ++n, amount, ...more })).id as string, sendBack = (m: M, lot: string, qty: number, from = 'quarantine') => t.do(m, 'warehouse', 'stock.move', { lot, location: t.w[m].store, from, to: 'supplier_return', qty, reason: 'Leaks' })
const row = async (m: M, id: string) => ((await shop(m)).bills as Row[]).find(b => b.id === id), pay = async (m: M, amount: number, bills: string[]) => { const reference = 'BANK-BY-' + ++n; await t.do(m, 'finance', 'bank.import', { account: 'MAIN', rows: [{ reference, amount, day: dayIn(m, t.now) }] }); return t.do(m, 'finance', 'bank.book', { bank: (await t.db.one('SELECT id FROM bank_entry WHERE reference=?', reference))!.id, as: 'supplier', bills }) }
const owed = async (m: M) => -((await t.db.one("SELECT COALESCE(sum(l.amount),0) n FROM journal j JOIN journal_line l ON l.journal=j.id WHERE j.entity=? AND l.account='payable:supplier'", t.w[m].entity))!.n as number)

test('R026.2 beside a bill stands what is kept and owed: no goods sent back, none on consignment, each at the price it came in at', async () => {
  for (const m of markets) {
    const po = await order(m, 9), a = await arrive(m, po, 3, 'purchased', 1), b = await bill(m, po, 4000), was = await owed(m); assert.deepEqual([(await row(m, b))!.arrived, (await row(m, b))!.back], [4000, 0])
    await sendBack(m, a, 1, 'damaged'); assert.equal(await owed(m), was - 1000); assert.deepEqual([(await row(m, b))!.arrived, (await row(m, b))!.back], [4000, 1000])
    const o = ((await shop(m)).orders as Row[]).find(x => x.id === po)!; await t.do(m, 'buyer', 'po.save', { id: po, rev: o.rev, supplier: o.supplier, reason: 'New price', lines: [{ sku: t.w[m].sku.P01, ordered: 9, unit_cost: 1500 }] }); assert.equal((await row(m, b))!.arrived, 4000, 'what came at the old price keeps it')
    await arrive(m, po, 2); assert.equal((await row(m, b))!.arrived, 7000); await arrive(m, po, 1, 'consignment'); assert.equal((await row(m, b))!.arrived, 7000, 'consigned goods are paid by settlement'); assert.deepEqual(await disagree(t, m), [])
    await t.do(m, 'finance', 'po.invoice_fix', { id: b, amount: 0, reason: 'Withdrawn' })
  }
})
test('R026.2 goods sent back after the bill was paid are asked back with a credit note, which lowers the next payment or comes in by bank', async () => {
  for (const m of markets) {
    const po = await order(m), lot = await arrive(m, po, 5), first = await bill(m, po, 5000), start = await owed(m), claims = async () => ((await shop(m)).claims as Row[]).filter(c => c.id === po).map(c => c.amount); await pay(m, -5000, [first]); assert.deepEqual(await claims(), [])
    await sendBack(m, lot, 2); assert.deepEqual(await claims(), [2000]); assert.equal(await owed(m), start - 7000)
    assert.equal(await code(bill(m, po, 5001, { credit: true })), 'CREDIT_OVER'); const note = await bill(m, po, 2000, { credit: true }); assert.deepEqual(await claims(), []); const all = await shop(m); assert.equal((await row(m, note))!.amount, -2000); assert.equal(all.unpaid.amount, (all.bills as Row[]).reduce((s, b) => s + b.amount, 0))
    // Against the next bill of the same supplier.
    const next = await order(m); await arrive(m, next, 5); const second = await bill(m, next, 5000); assert.equal(await code(pay(m, -5000, [second, note])), 'BANK_DIFFERENCE'); await pay(m, -3000, [second, note]); assert.equal(await row(m, note), undefined); assert.equal(await row(m, second), undefined); assert.equal(await owed(m), start - 5000)
    // Or paid back.
    await sendBack(m, lot, 1); assert.deepEqual(await claims(), [1000]); const again = await bill(m, po, 1200, { credit: true }); await t.do(m, 'finance', 'po.invoice_fix', { id: again, amount: 1000, reason: 'Typed wrongly' }); assert.equal((await row(m, again))!.amount, -1000)
    assert.equal(await code(pay(m, -1000, [again])), 'BANK_DIFFERENCE'); await pay(m, 1000, [again]); assert.equal(await row(m, again), undefined); assert.equal(await owed(m), start - 5000); assert.deepEqual(await disagree(t, m), [])
  }
})
test('R026.2 a wrong price on an order can be put right on the lot that came with it', async () => {
  for (const m of markets) {
    const po = await order(m), lot = await arrive(m, po, 5), b = await bill(m, po, 6000), was = await owed(m); await t.dual(m, 'finance', 'controller', 'lot.cost', { id: lot, unit_cost: 1200, reason: 'Order had the old price' })
    assert.equal(await owed(m), was + 1000); assert.equal((await row(m, b))!.arrived, 6000); assert.deepEqual(await disagree(t, m), []); await t.do(m, 'finance', 'po.invoice_fix', { id: b, amount: 0, reason: 'Withdrawn' })
  }
})
test('R025.1 an open order with a supplier whose approval ended can be made smaller, never bigger', async () => {
  for (const m of markets) {
    const po = await order(m, 5), w = t.w[m], change = (ordered: number, more: Row[] = [], cost = 1000) => t.do(m, 'buyer', 'po.save', { id: po, rev: 1, supplier: w.doc['supplier.ember'], reason: 'Less', lines: [{ sku: w.sku.P01, ordered, unit_cost: cost }, ...more] }), was = (await t.db.one('SELECT expires FROM doc WHERE id=?', w.doc['supplier.ember']))!.expires
    await t.db.batch([t.db.q('UPDATE doc SET expires=? WHERE id=?', t.now - 1, w.doc['supplier.ember'])])
    try { for (const [n, more, cost] of [[6, [], 1000], [5, [{ sku: w.sku.S01, ordered: 1, unit_cost: 1 }], 1000], [4, [], 1001]] as [number, Row[], number][]) assert.equal(await code(change(n, more, cost)), 'SUPPLIER_LAPSED'); assert.equal(await code(order(m)), 'SUPPLIER_LAPSED'); assert.equal((await change(3)).rev, 2) } finally { await t.db.batch([t.db.q('UPDATE doc SET expires=? WHERE id=?', was, w.doc['supplier.ember'])]) }
  }
})
