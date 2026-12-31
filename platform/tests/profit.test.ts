// Profit by month: it agrees with the books to the last unit, and no account slips out of it.
import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { open, refuses } from './rig.ts'
import type { Rig } from './rig.ts'
import { accountsOf } from '../server/commands/finance.ts'
import type { Row } from '../server/core.ts'
import { evenOf, groupOf } from '../server/profit.ts'

let t: Rig, n = 0
type M = 'ID' | 'MY'
before(async () => { t = await open() }); after(async () => { await t.close() })

test('every account of the chart is either a balance or in one group of the result', async () => {
  const all = await accountsOf(t.db, t.w.ID.entity), out = all.filter(a => !groupOf(a)); assert.deepEqual(['revenue', 'revenue:trade', 'cogs', 'fees:commission', 'expense:rent', 'write_off', 'cash_variance', 'expense:new'].map(groupOf), ['sales', 'sales', 'goods', 'fees', 'running', 'goods', 'running', 'running'])
  for (const a of ['bank', 'cash', 'inventory', 'tax_payable', 'receivable:shopee', 'receivable:trade:dc_1', 'payable:supplier', 'clearing:qris', 'owner_funds', 'opening_balance', 'suspense', 'gift_liability']) assert.equal(groupOf(a), null, a)
  for (const a of out) assert.doesNotMatch(a, /^(expense|fees|revenue|cogs|income|sampling|write_off|discounts|sales_returns|shipping_income|cash_variance)/)
})
for (const m of ['ID', 'MY'] as M[]) test(`${m}: the months add up to the books, and rent lowers the month it was paid in`, async () => {
  const w = t.w[m], see = (who = 'finance') => t.view(m, who, 'profit') as Promise<Row>, x = await see(), now = (r: Row) => (r.months as Row[]).find(i => i.ym === r.now)!
  // Each entry balances, so the result is what the balance accounts gained in the same months.
  const books = await t.db.all("SELECT key account,sum(amount) n FROM running WHERE entity=? AND kind='ledger' AND period>=? AND period<=? GROUP BY key", w.entity, (x.months as Row[]).at(-1)!.ym, x.now), gained = books.filter(b => !groupOf(b.account)).reduce((a, b) => a + b.n, 0)
  assert.equal(x.total.result, gained); assert.equal((x.months as Row[]).reduce((a, i) => a + i.result, 0), x.total.result); assert.equal((x.accounts as Row[]).reduce((a, i) => a + i.total, 0), x.total.result)
  for (const i of [...x.months as Row[], x.total]) { assert.equal(i.gross, i.sales + i.goods); assert.equal(i.result, i.gross + i.fees + i.running) } assert.equal(now(x).state, 'now')
  const reference = `RENT-${m}-${++n}`, day = x.now + '-01'; await t.do(m, 'finance', 'bank.import', { account: 'MAIN', rows: [{ reference, amount: -7000, day }] }); assert.equal((await see()).total.result, x.total.result, 'a bank line changes nothing until it is booked')
  await t.do(m, 'finance', 'bank.book', { bank: (await t.db.one('SELECT id FROM bank_entry WHERE reference=?', reference))!.id, as: 'rent', note: 'Made-up rent' }); const y = await see(); assert.equal(y.total.running, x.total.running - 7000); assert.equal(now(y).result, now(x).result - 7000); assert.equal(y.rent, true); assert.equal((y.accounts as Row[]).find(a => a.id === 'expense:rent')!.now, -7000)
  // Money from the owner is no income.
  const ref2 = `OWNER-${m}`; await t.do(m, 'finance', 'bank.import', { account: 'MAIN', rows: [{ reference: ref2, amount: 9000, day }] }); await t.do(m, 'finance', 'bank.book', { bank: (await t.db.one('SELECT id FROM bank_entry WHERE reference=?', ref2))!.id, as: 'owner', note: 'Made-up money' }); assert.equal((await see()).total.result, y.total.result)
  assert.deepEqual(y.even, evenOf(y.months)); assert.deepEqual((await see('owner')).total, y.total); for (const who of ['manager', 'buyer', 'cashier', 'marketing']) await refuses(see(who), 'FORBIDDEN')
})

test('the sales a month needs cover its goods, fees and running costs, and there is no number without a base', () => {
  const m = (state: string, sales: number, goods: number, fees: number, running: number, ym = '2026-01') => ({ ym, state, sales, goods, fees, running }), now = m('now', 500, -100, 0, 0)
  // 60 of each 100 stay, and 300 a month has to be covered. The fourth month back does not count.
  const x = evenOf([now, m('open', 1000, -300, -100, -300, '2026-04'), m('closed', 2000, -600, -200, -600, '2026-03'), m('closed', 0, 0, 0, 0, '2026-02'), m('closed', 9, -9, 0, -9000)])
  assert.deepEqual(x, { months: ['2026-04', '2026-03', '2026-02'], why: null, costs: 300, usual: 1000, share: 6000, need: 500, sofar: 500 })
  const y = evenOf([m('open', 997, -331, -13, -301)]); assert.ok(y.need! * (997 - 331 - 13) / 997 >= 301); assert.ok((y.need! - 1) * (997 - 331 - 13) / 997 < 301); assert.equal(y.sofar, 0)
  for (const [months, why] of [[[now], 'early'], [[], 'early'], [[now, m('open', 1000, -300, 0, 0)], 'costs'], [[now, m('open', 100, -100, -1, -50)], 'margin'], [[now, m('open', 0, 0, 0, -50)], 'margin']] as const) { const z = evenOf([...months]); assert.equal(z.why, why); assert.equal(z.need, null) }
})
