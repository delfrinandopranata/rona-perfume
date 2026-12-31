// The budget for running costs: it holds until it is changed, past months keep theirs, and what is spent comes from the books.
import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { open, refuses } from './rig.ts'
import type { Rig } from './rig.ts'
import type { Row } from '../server/core.ts'
import { holds } from '../server/budget.ts'
import { budgeted } from '../server/profit.ts'

let t: Rig, n = 0
before(async () => { t = await open() }); after(async () => { await t.close() })
test('a budget holds from its month until the next one, and only running costs can have one', () => {
  const rows = [{ account: 'a', since: '2026-03', amount: 5 }, { account: 'a', since: '2026-06', amount: 0 }, { account: 'b', since: '2026-01', amount: 9 }]
  assert.deepEqual(['2026-02', '2026-03', '2026-05', '2026-06', '2026-07'].map(m => holds(rows, 'a', m)), [0, 5, 5, 0, 0])
  assert.deepEqual(['expense:rent', 'expense:new', 'cash_variance', 'fees:commission', 'cogs', 'revenue', 'bank'].map(budgeted), [true, true, false, false, false, false, false])
})
for (const m of ['ID', 'MY'] as const) test(`${m}: budget and spending of a month and of the year`, async () => {
  const w = t.w[m], see = (p: Row = {}, who = 'finance') => t.view(m, who, 'budget', p) as Promise<Row>, set = (account: string, since: string, amount: number, who = 'finance') => t.do(m, who, 'budget.set', { account, since, amount }), of = (x: Row, id: string) => (x.items as Row[]).find(i => i.id === id)!
  const spend = async (as: string, amount: number, day: string) => { const reference = `BUD-${m}-${++n}`; await t.do(m, 'finance', 'bank.import', { account: 'MAIN', rows: [{ reference, amount: -amount, day }] }); await t.do(m, 'finance', 'bank.book', { bank: (await t.db.one('SELECT id FROM bank_entry WHERE reference=?', reference))!.id, as, note: 'Made-up cost' }) }
  let x = await see(); const now = x.now as string, next = x.starts[1] as string, last = x.months[1] as string, base = of(x, 'expense:rent').spent, other = x.total.unplanned
  assert.equal(x.total.budget, 0); assert.ok(x.day >= 1 && x.day <= x.days)
  await set('expense:rent', now, 7000); await spend('rent', 5000, now + '-01'); await spend('marketing', 300, now + '-01'); x = await see()
  assert.deepEqual([of(x, 'expense:rent').budget, of(x, 'expense:rent').spent - base, x.total.budget, x.total.spent - base, x.total.unplanned - other + base], [7000, 5000, 7000, 5000, 300]); assert.equal(x.items[0].id, 'expense:rent')
  // Saving again replaces it, a later month waits, and the owner may set it too.
  await set('expense:rent', now, 4000, 'owner'); await set('expense:rent', next, 0); x = await see(); assert.equal(of(x, 'expense:rent').budget, 4000); assert.deepEqual(of(x, 'expense:rent').next, { since: next, amount: 0 })
  // The year counts only months that had a budget, on both sides. A row from an earlier month is put in by hand, because the past can't be changed.
  if (last.slice(0, 4) === now.slice(0, 4)) { await spend('rent', 900, last + '-10'); assert.deepEqual(of(await see(), 'expense:rent').ytd, { budget: 4000, spent: of(x, 'expense:rent').spent }); await t.db.batch([t.db.q('INSERT INTO cost_budget(entity,account,since,amount,person,at) VALUES(?,?,?,?,?,?)', w.entity, 'expense:rent', last, 1000, 'x', t.now)]); const y = of(await see(), 'expense:rent'); assert.equal(y.ytd.budget, 5000); assert.ok(y.ytd.spent >= of(x, 'expense:rent').spent + 900); assert.equal(of(await see({ ym: last }), 'expense:rent').budget, 1000) }
  assert.equal(((await t.view(m, 'finance', 'profit')).accounts as Row[]).find(a => a.id === 'expense:rent')!.now, -of(x, 'expense:rent').spent)
  await refuses(set('expense:rent', last, 1), 'BUDGET_PAST'); await refuses(set('expense:rent', '2026-13', 1), 'INPUT'); for (const a of ['fees:commission', 'bank', 'expense:unheard']) await refuses(set(a, now, 1), 'ACCOUNT'); await refuses(see({ ym: next }), 'INPUT')
  for (const who of ['manager', 'buyer', 'cashier', 'marketing']) { await refuses(see({}, who), 'FORBIDDEN'); await refuses(set('expense:rent', now, 1, who), 'FORBIDDEN') }
  if (m === 'ID') assert.equal((await t.view('MY', 'owner', 'budget', {})).total.budget, 0, 'the other country has its own')
})
