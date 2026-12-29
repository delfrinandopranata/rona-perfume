// What has to be paid in the next weeks: each bill and each promised delivery counts once, on its own day, and the bank balance is the one in the books.
import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { open, refuses } from './rig.ts'
import type { Rig } from './rig.ts'
import { DAY, dayIn } from '../server/core.ts'
import type { Row } from '../server/core.ts'
import { toBill } from '../server/cash.ts'

let t: Rig, n = 0
type M = 'ID' | 'MY'
before(async () => { t = await open() }); after(async () => { await t.close() })
const day = (m: M, d = 0) => dayIn(m, t.now + d * DAY), see = (m: M, who = 'finance') => t.view(m, who, 'cash') as Promise<Row>, undated = (x: Row, of: string) => (x.open as Row[]).find(o => o.of === of)?.amount ?? 0
const sums = (x: Row) => (x.rows as Row[]).filter(r => r.part === 'week').map(r => [r.bills, r.goods]), late = (x: Row) => (x.rows as Row[]).find(r => r.part === 'late')?.bills ?? 0

test('goods to come stand on their promised days, and a bill that came first takes the earliest of them', () => {
  const l = (ordered: number, received: number, unit_cost: number, schedule: [string, number][] = []) => ({ ordered, received, unit_cost, schedule: JSON.stringify(schedule.map(([day, units]) => ({ day, units }))) }), a = '2027-01-05', b = '2027-01-20'
  assert.deepEqual(toBill([l(10, 0, 100, [[b, 4], [a, 4]])], 0), [{ day: a, amount: 400 }, { day: b, amount: 400 }, { day: null, amount: 200 }]); assert.deepEqual(toBill([l(10, 5, 100, [[a, 4], [b, 6]])], 0), [{ day: b, amount: 500 }])
  assert.deepEqual(toBill([l(10, 0, 100, [[a, 4], [b, 6]])], 500), [{ day: b, amount: 500 }]); assert.deepEqual(toBill([l(10, 0, 100, [[a, 10]])], 5000), []); assert.deepEqual(toBill([l(3, 0, 10, [[a, 3]]), l(2, 0, 50, [[a, 2]])], 0), [{ day: a, amount: 130 }])
})
for (const m of ['ID', 'MY'] as M[]) test(`${m}: bills and promised goods by week, counted once, against the bank in the books`, async () => {
  const w = t.w[m], supplier = w.doc['supplier.ember'], was = await see(m), first = sums(was), grew = (x: Row) => sums(x).map(([b, g], i) => [b - first[i][0], g - first[i][1]]).flatMap(([b, g], i) => b || g ? [[i, b, g]] : [])
  assert.equal(first.length, 8); assert.equal(was.bank, await t.account(m, 'bank')); assert.equal(was.left, was.bank - was.out)
  const order = async (ordered: number, schedule: [number, number][]) => (await t.do(m, 'buyer', 'po.save', { supplier, lines: [{ sku: w.sku.P01, ordered, unit_cost: 1000, schedule: schedule.map(([d, units]) => ({ day: day(m, d), units })) }] })).id as string
  const bill = (po: string, amount: number, due?: string, credit = false) => t.do(m, 'finance', 'po.invoice', { po, number: 'CASH-' + ++n, amount, credit, ...(due ? { due } : {}) }), come = (po: string, good: number) => t.do(m, 'warehouse', 'lot.receive', { location: w.store, sku: w.sku.P01, code: 'CASH-' + ++n, po, ownership: 'purchased', expiry: '2028-12-31', good, damaged: 0 })
  // Three units promised in week 1, five in week 3, and an order of two without a day.
  const po = await order(8, [[3, 3], [15, 5]]); await order(2, []); let x = await see(m); assert.deepEqual(grew(x), [[0, 0, 3000], [2, 0, 5000]]); assert.equal(undated(x, 'goods') - undated(was, 'goods'), 2000)
  // Four came: they have no day until the bill asks for them.
  await come(po, 4); x = await see(m); assert.deepEqual(grew(x), [[2, 0, 4000]]); assert.equal(undated(x, 'unbilled') - undated(was, 'unbilled'), 4000)
  await bill(po, 4000, day(m, 8)); x = await see(m); assert.deepEqual(grew(x), [[1, 4000, 0], [2, 0, 4000]]); assert.equal(undated(x, 'unbilled'), undated(was, 'unbilled'))
  // A bill for goods that did not come yet is not counted beside those goods.
  await bill(po, 4500, day(m, 7)); x = await see(m); assert.deepEqual(grew(x), [[1, 8500, 0]]); assert.equal(undated(x, 'goods') - undated(was, 'goods'), 2000); assert.equal(undated(x, 'unbilled'), undated(was, 'unbilled'))
  await bill(po, 500, day(m, -1)); await bill(po, 300, day(m, 56)); await bill(po, 200, day(m, 55)); await bill(po, 40); await bill(po, 60, undefined, true); x = await see(m)
  assert.equal(late(x) - late(was), 500); assert.equal(x.later - was.later, 300); assert.deepEqual(grew(x), [[1, 8500, 0], [7, 200, 0]]); assert.equal(undated(x, 'bill') - undated(was, 'bill'), 40); assert.equal(undated(x, 'credit') - undated(was, 'credit'), -60); assert.equal(x.out - was.out, 9200)
  let left = x.bank; for (const r of x.rows as Row[]) { left -= r.bills + r.goods; assert.equal(r.left, left) } assert.equal(x.left, left)
  assert.equal((x.items as Row[]).reduce((s, i) => s + i.amount, 0), x.out); assert.ok((x.items as Row[]).some(i => i.late && i.of === 'bill' && i.supplier))
  // The bank does not cover it: the page names the first week and the largest gap. Money from the owner closes it.
  assert.ok(x.short); assert.equal(x.short.gap, -Math.min(...(x.rows as Row[]).map(r => r.left))); const need = x.short.gap, reference = 'CASH-IN-' + m
  await t.do(m, 'finance', 'bank.import', { account: 'MAIN', rows: [{ reference, amount: need, day: day(m) }] }); x = await see(m); assert.equal(x.unplaced.n - was.unplaced.n, 1); assert.equal(x.bank, was.bank)
  await t.do(m, 'finance', 'bank.book', { bank: (await t.db.one('SELECT id FROM bank_entry WHERE reference=?', reference))!.id, as: 'owner', note: 'Made-up money from the owner' }); x = await see(m); assert.equal(x.bank - was.bank, need); assert.equal(x.short, null); assert.equal(x.unplaced.n, was.unplaced.n)
  assert.deepEqual((await see(m, 'owner')).rows, x.rows); for (const who of ['manager', 'buyer', 'cashier', 'channels']) await refuses(see(m, who), 'FORBIDDEN')
})
