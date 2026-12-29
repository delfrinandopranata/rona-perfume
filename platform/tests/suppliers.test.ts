// What may be ordered and received, and what a supplier is paid, in both countries.
import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { open, refuses } from './rig.ts'
import type { Rig } from './rig.ts'
import { DAY } from '../server/core.ts'

let t: Rig
type M = 'ID' | 'MY'
const both: M[] = ['ID', 'MY']
before(async () => { t = await open() })
after(async () => { await t.close() })
const iso = (n: number) => new Date(t.now + n * DAY + 8 * 3600000).toISOString().slice(0, 10)
const receive = (m: M, sku: string, more: object = {}) => t.do(m, 'warehouse', 'lot.receive', { location: t.w[m].store, sku, code: 'SU-' + Math.random().toString(36).slice(2, 9), ownership: 'purchased', unit_cost: 1000, good: 1, damaged: 0, ...more })
const order = async (m: M, ordered = 5) => (await t.do(m, 'buyer', 'po.save', { supplier: t.w[m].doc['supplier.ember'], lines: [{ sku: t.w[m].sku.P01, ordered, unit_cost: 1000 }] })).id as string

test('a bill is never made smaller than the credit notes of its order', async () => {
  for (const m of both) {
    const po = await order(m), paper = async (number: string, amount: number, credit = false) => (await t.do(m, 'finance', 'po.invoice', { po, number, amount, credit })).id as string, fix = (id: string, amount: number) => t.do(m, 'finance', 'po.invoice_fix', { id, amount, reason: 'Typed wrongly' })
    const bill = await paper('SB-1', 5000), credit = await paper('SC-1', 2000, true)
    await refuses(fix(bill, 1999), 'CREDIT_OVER'); await refuses(fix(bill, 0), 'CREDIT_OVER'); await fix(bill, 2000)
    await fix(credit, 0); await fix(bill, 0)
    assert.equal((await t.view(m, 'finance', 'purchasing')).bills.filter((b: any) => [bill, credit].includes(b.id)).length, 0)
  }
})
test('a supplier is not settled on a day that has not come, or in a closed month, and nobody is asked to agree to it', async () => {
  for (const m of both) {
    const w = t.w[m], supplier = w.doc['supplier.ember'], asked = async () => (await t.db.one("SELECT count(*) n FROM approval WHERE entity=? AND op='consign.settle'", w.entity))!.n
    await t.db.batch([t.db.q("INSERT INTO consign_item(ref,entity,supplier,lot,amount,gross,commission,at) VALUES(?,?,?,?,700,0,0,?)", 'su-' + m, w.entity, supplier, w.lot.P01, t.now), t.db.q("INSERT INTO period(entity,ym,state,at) VALUES(?,'2026-01','closed',?)", w.entity, t.now)])
    const pay = (day: string) => t.do(m, 'finance', 'consign.settle', { supplier, day, expect: 700 })
    await refuses(pay(iso(1)), 'FUTURE_DAY'); await refuses(pay('2026-01-20'), 'PERIOD_CLOSED'); await refuses(t.do(m, 'finance', 'consign.settle', { supplier, day: iso(0), expect: 701 }), 'AMOUNT_CHANGED'); assert.equal(await asked(), 0)
    await t.dual(m, 'finance', 'controller', 'consign.settle', { supplier, day: iso(0), expect: 700 })
  }
})
test('goods past their date come in only as damaged, one by one and from a packing list', async () => {
  for (const m of both) {
    const { sku, store } = t.w[m], po = await order(m), load = (row: object) => t.do(m, 'warehouse', 'lot.load', { location: store, po, ownership: 'purchased', rows: [{ sku: sku.P01, code: 'SL-1', good: 1, ...row }] })
    await refuses(receive(m, sku.P01, { po, expiry: iso(-2) }), 'LOT_EXPIRED'); await refuses(load({ expiry: iso(-2) }), 'LOT_EXPIRED')
    assert((await receive(m, sku.P01, { po, expiry: iso(-2), good: 0, damaged: 1 })).id); assert.equal((await load({ expiry: iso(-2), good: 0, damaged: 1 })).units, 1); assert((await receive(m, sku.P01, { po, expiry: iso(0) })).id)
  }
})
test('a gift set is packed here, so it is neither ordered nor received', async () => {
  for (const m of both) {
    const w = t.w[m], kit = (await t.db.one("SELECT id FROM sku WHERE entity=? AND kind='kit' LIMIT 1", w.entity))!.id as string
    await refuses(receive(m, kit, { ownership: 'own' }), 'KIT_PACKED'); await refuses(t.do(m, 'buyer', 'po.save', { supplier: w.doc['supplier.ember'], lines: [{ sku: kit, ordered: 2, unit_cost: 1 }] }), 'KIT_PACKED')
  }
})
test('the books still balance', () => t.balanced())
