// Supplier bills that nobody would see: one without a last day to pay, and goods whose bill never came.
import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { open } from './rig.ts'
import type { Rig } from './rig.ts'
import { DAY, dayIn } from '../server/core.ts'

let t: Rig
type M = 'ID' | 'MY'
type Row = Record<string, any>
before(async () => { t = await open() }); after(() => t.close())
const both: M[] = ['ID', 'MY']
const job = async (m: M, id: string, who = 'finance') => ((await t.view(m, who, 'console')).work as Row[]).find(x => x.id === id), shop = (m: M, who = 'finance'): Promise<Row> => t.view(m, who, 'purchasing')
const order = async (m: M, ordered = 4, unit_cost = 1000) => (await t.do(m, 'buyer', 'po.save', { supplier: t.w[m].doc['supplier.ember'], lines: [{ sku: t.w[m].sku.P01, ordered, unit_cost }] })).id as string
let k = 0
const code = () => 'BS-' + ++k, arrive = async (m: M, po: string, good: number, ownership = 'purchased') => (await t.do(m, 'warehouse', 'lot.receive', { location: t.w[m].store, sku: t.w[m].sku.P01, code: code(), po, ownership, good, damaged: 0 })).id as string
const bill = async (m: M, po: string, amount: number, more: object = {}) => (await t.do(m, 'finance', 'po.invoice', { po, number: code(), amount, ...more })).id as string, fix = (m: M, id: string, amount: number, due?: string) => t.do(m, 'finance', 'po.invoice_fix', { id, amount, reason: 'Typed wrongly', ...(due ? { due } : {}) })
const older = (po: string, days: number) => t.db.batch([t.db.q('UPDATE po SET unbilled=unbilled-? WHERE id=?', days * DAY, po), t.db.q('UPDATE lot SET received_at=received_at-? WHERE po=?', days * DAY, po)]), listed = async (m: M, po: string) => ((await shop(m)).goods as Row[]).find(g => g.id === po)

test('[R109] a bill without a last day to pay comes up until it has one', async () => {
  for (const m of both) {
    const was = (await job(m, 'bill'))?.n ?? 0, b = await bill(m, await order(m), 4000)
    assert.equal((await job(m, 'bill'))!.n, was + 1); await fix(m, b, 4000, dayIn(m, t.now + 20 * DAY)); assert.equal((await job(m, 'bill'))?.n ?? 0, was)
    await fix(m, b, 4000, dayIn(m, t.now + 2 * DAY)); assert.equal((await job(m, 'bill'))!.n, was + 1); await fix(m, b, 0); assert.equal((await job(m, 'bill'))?.n ?? 0, was)
  }
})
test('[R109] goods that came without a bill are listed at once, and asked for after a week', async () => {
  for (const m of both) {
    const was = (await job(m, 'unbilled'))?.n ?? 0, po = await order(m); assert.equal(await listed(m, po), undefined)
    await arrive(m, po, 1); assert.equal((await listed(m, po))!.amount, 1000); await older(po, 6); assert.equal((await job(m, 'unbilled'))?.n ?? 0, was)
    await older(po, 2); const from = (await listed(m, po))!.since; assert.equal((await job(m, 'unbilled'))!.n, was + 1); assert.equal(await job(m, 'unbilled', 'warehouse'), undefined)
    // More goods on the same order keep the day of the first ones.
    await t.do(m, 'warehouse', 'lot.load', { location: t.w[m].store, po, ownership: 'purchased', rows: [{ sku: t.w[m].sku.P01, code: code(), good: 2 }] }); assert.deepEqual([(await listed(m, po))!.amount, (await listed(m, po))!.since], [3000, from])
    const late = (await job(m, 'unbilled'))!.late; await older(po, 30); assert.equal((await job(m, 'unbilled'))!.late, late + 1)
    const b = await bill(m, po, 3000, { due: dayIn(m, t.now + 20 * DAY) }); assert.equal(await listed(m, po), undefined); assert.equal((await job(m, 'unbilled'))?.n ?? 0, was)
    await arrive(m, po, 1); assert.equal(await listed(m, po), undefined, 'the order has its bill')
    // A bill that is withdrawn leaves the goods without one again.
    await fix(m, b, 0); assert.equal((await listed(m, po))!.amount, 4000)
  }
})
test('[R109] goods that ask for no money are not listed: on consignment, free, or all sent back', async () => {
  for (const m of both) {
    const lent = await order(m), free = await order(m, 2, 0), back = await order(m, 2); await arrive(m, lent, 1, 'consignment'); await arrive(m, free, 2); const lot = await arrive(m, back, 2); assert(await listed(m, back))
    await t.do(m, 'warehouse', 'stock.move', { lot, location: t.w[m].store, from: 'quarantine', to: 'supplier_return', qty: 2, reason: 'Leaks' })
    for (const po of [lent, free, back]) { assert.equal(await listed(m, po), undefined); await older(po, 9) }
    const all = (await shop(m)).goods as Row[]; assert.equal((await job(m, 'unbilled'))?.n ?? 0, all.filter(g => g.since < t.now - 7 * DAY).length)
  }
})
test('[R109] goods without a bill show their cost only to those who may see it', async () => {
  const po = await order('ID'); await arrive('ID', po, 1); assert(await listed('ID', po)); const w = await shop('ID', 'warehouse').catch(() => null); if (w) assert.deepEqual(w.goods, [])
})
