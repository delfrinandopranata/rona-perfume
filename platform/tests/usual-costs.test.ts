// Costs that come every month and are missing before a close, and costs that look booked twice.
import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { open, refuses } from './rig.ts'
import type { Rig } from './rig.ts'
import type { Row } from '../server/core.ts'
import { unusual } from '../server/usual-costs.ts'

let t: Rig
before(async () => { t = await open() }); after(async () => { await t.close() })
const B = ['2026-10', '2026-09', '2026-08'], costs = (account: string, ...n: number[]) => [...B, '2026-11'].map((ym, i) => ({ account, ym, n: n[i] ?? 0 })).filter(r => r.n), told = (c: Row[], b: Row[] = []) => unusual(c, b, '2026-11', B).map(r => [r.id, r.why, r.usual, r.plan])
test('missing means usual in all three months before, or planned; much means nearly twice the usual', () => {
  assert.deepEqual(told(costs('expense:rent', 100, 110, 90)), [['expense:rent', 'none', 100, 0]]); assert.deepEqual(told(costs('expense:rent', 100, 0, 90)), [], 'not every month, so not usual')
  assert.deepEqual(told(costs('expense:rent', 100, 100, 100, 179)), []); assert.deepEqual(told(costs('expense:rent', 100, 100, 100, 180)), [['expense:rent', 'much', 100, 0]]); assert.deepEqual(told(costs('expense:rent', 100, 100, 100, 5)), [])
  const plan = [{ account: 'expense:marketing', since: '2026-11', amount: 70 }]; assert.deepEqual(told([], plan), [['expense:marketing', 'none', 0, 70]]); assert.deepEqual(told(costs('expense:marketing', 0, 0, 0, 1), plan), []); assert.deepEqual(told([], [...plan, { account: 'expense:marketing', since: '2026-12', amount: 9 }]), [['expense:marketing', 'none', 0, 70]])
  assert.deepEqual(told([...costs('fees:commission', 5, 5, 5), ...costs('cogs', 5, 5, 5), ...costs('cash_variance', 5, 5, 5)]), [], 'these follow the sales or the tills')
  assert.deepEqual(told([...costs('expense:other', 10, 10, 10, 40), ...costs('expense:salary', 20, 20, 20), ...costs('expense:rent', 90, 90, 90)]).map(r => r[0]), ['expense:rent', 'expense:salary', 'expense:other'])
})
for (const m of ['ID', 'MY'] as const) test(`${m}: an open month that is over names them, a running or closed one does not`, async () => {
  const w = t.w[m], now = (await t.view(m, 'finance', 'budget', {})) as Row, ym = now.months[1] as string, see = (p: Row = { ym }, who = 'finance') => t.view(m, who, 'costcheck', p) as Promise<Row>, was = (await see()).items.length
  await t.db.batch((now.months as string[]).slice(2, 5).map(x => t.db.q("INSERT INTO running(entity,kind,key,period,n,amount) VALUES(?,'ledger','expense:petty',?,1,3000)", w.entity, x))); let x = await see(); assert.equal(x.items.length, was + 1); assert.deepEqual((x.items as Row[]).find(i => i.id === 'expense:petty'), { id: 'expense:petty', why: 'none', booked: 0, usual: 3000, plan: 0 })
  await t.db.batch([t.db.q("INSERT INTO running(entity,kind,key,period,n,amount) VALUES(?,'ledger','expense:petty',?,1,6000)", w.entity, ym)]); x = await see(); assert.equal((x.items as Row[]).find(i => i.id === 'expense:petty')!.why, 'much')
  assert.deepEqual((await see({ ym: now.now })).items, []); await refuses(see({ ym: '2026-13' }), 'INPUT'); await refuses(see({}), 'INPUT'); for (const who of ['manager', 'buyer', 'cashier']) await refuses(see({ ym }, who), 'FORBIDDEN'); assert.equal((await see({ ym }, 'owner')).items.length, was + 1)
  await t.db.batch([t.db.q("INSERT INTO period(entity,ym,state,at) VALUES(?,?,'closed',?) ON CONFLICT DO UPDATE SET state='closed'", w.entity, ym, t.now)]); assert.deepEqual((await see()).items, [])
})
