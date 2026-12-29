// What has to be paid in the next weeks: each bill and each promised delivery counts once, on its own day, and the bank balance is the one in the books.
import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { open, refuses } from './rig.ts'
import type { Rig } from './rig.ts'
import { DAY, dayIn } from '../server/core.ts'
import type { Row } from '../server/core.ts'
import { toBill, usualOf } from '../server/cash.ts'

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

test('usual costs are the average of the last full months, and only of months that the books hold', () => {
  const r = (ym: string, account: string, n: number) => ({ ym, account, n }), today = '2027-02-10', rows = [r('2026-10', 'expense:rent', 999), r('2026-11', 'expense:rent', 3000), r('2026-12', 'expense:rent', 3000), r('2027-01', 'expense:rent', 3000), r('2027-01', 'expense:salary', 9000), r('2027-01', 'expense:petty', 500), r('2027-02', 'expense:rent', 7000)]
  const x = usualOf(rows, '2026-01', today); assert.deepEqual(x.months, ['2026-11', '2026-12', '2027-01']); assert.deepEqual(x.costs, [{ id: 'expense:rent', by: [3000, 3000, 3000], month: 3000 }, { id: 'expense:salary', by: [0, 0, 9000], month: 3000 }]); assert.equal(x.month, 6000); assert.equal(x.ahead, Math.round(6000 * 12 * 56 / 365))
  // The books began in January, so January alone is the average.
  const y = usualOf(rows.filter(i => i.ym >= '2027-01'), '2027-01', today); assert.deepEqual(y.months, ['2027-01']); assert.equal(y.month, 12000)
  for (const first of ['2027-02', null]) assert.deepEqual(usualOf([], first, today), { months: [], costs: [], month: 0, ahead: 0 })
  // A cost that was taken back adds nothing to the bank.
  assert.equal(usualOf([r('2027-01', 'expense:other', -400)], '2027-01', today).ahead, 0)
})
for (const m of ['ID', 'MY'] as M[]) test(`${m}: rent booked in the last full month stands beside the weeks, not in them`, async () => {
  const was = await see(m), d = new Date(was.today.slice(0, 7) + '-01'); d.setUTCDate(0); const last = d.toISOString().slice(0, 10), at = (x: Row, id: string) => (x.usual.costs as Row[]).find(r => r.id === id)?.by.at(-1) ?? 0
  const pay = async (amount: number, on: string) => { const reference = `USUAL-${m}-${++n}`; await t.do(m, 'finance', 'bank.import', { account: 'MAIN', rows: [{ reference, amount: -amount, day: on }] }); await t.do(m, 'finance', 'bank.book', { bank: (await t.db.one('SELECT id FROM bank_entry WHERE reference=?', reference))!.id, as: 'rent', note: 'Made-up rent' }) }
  await pay(90000, last); const x = await see(m), k = x.usual.months.length; assert.ok(k >= 1 && k <= 3); assert.equal(x.usual.months.at(-1), last.slice(0, 7)); assert.equal(at(x, 'expense:rent') - at(was, 'expense:rent'), 90000)
  const rent = (x.usual.costs as Row[]).find(r => r.id === 'expense:rent')!; assert.equal(rent.month, Math.round(rent.by.reduce((a: number, i: number) => a + i, 0) / k)); assert.equal(x.usual.left, x.left - x.usual.ahead); assert.deepEqual(sums(x), sums(was)); assert.equal(x.out, was.out); assert.equal(x.bank, was.bank - 90000)
  // Rent paid this month is gone from the bank and changes no average.
  await pay(5000, was.today); const y = await see(m); assert.deepEqual(y.usual.costs, x.usual.costs); assert.equal(y.bank, x.bank - 5000)
})
