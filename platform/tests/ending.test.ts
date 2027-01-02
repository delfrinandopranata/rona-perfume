// Terms, approvals and accounts that run out: whoever writes them hears of it a month ahead, until they are renewed or ended.
import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { open } from './rig.ts'
import type { Rig } from './rig.ts'
import { DAY, dayIn } from '../server/core.ts'
import type { Row } from '../server/core.ts'

let t: Rig; before(async () => { t = await open() }); after(async () => { await t.close() })
for (const m of ['ID', 'MY'] as const) test(`${m}: an agreement that ends is work for the one who writes it`, async () => {
  const w = t.w[m], now = t.now, on = (n: number) => dayIn(m, now + n * DAY), at = async (days: number, f: () => Promise<void>) => { t.now = now + days * DAY; try { await f() } finally { t.now = now } }
  const job = async (kind: string, who: string) => { const x = ((await t.view(m, who, 'work')).work as Row[]).find(x => x.id === 'ending' && x.kind === kind); return x ? [x.n, x.late, x.href] : null }
  const account = { legal_name: 'Example Hotel', territories: [m], rights: 'Gifts', credit_limit: 1000, contact: 'Fictional', expires: on(50) }, before = await job('trade_account', 'buyer'); assert.equal(before, null)
  const id = await t.approve(m, 'buyer', 'finance', 'trade_account', '', account); assert.equal(await job('trade_account', 'buyer'), null, 'seven weeks are left')
  await at(25, async () => { for (const who of ['buyer', 'manager']) assert.deepEqual(await job('trade_account', who), [1, 0, '/staff/records/trade_account'], who); for (const who of ['finance', 'warehouse', 'owner']) assert.equal(await job('trade_account', who), null, who) })
  await at(52, async () => assert.deepEqual(await job('trade_account', 'buyer'), [1, 1, '/staff/records/trade_account'], 'it ended'))
  // Renewed or ended by a person, it is off the list.
  await t.do(m, 'buyer', 'doc.save', { id, rev: 1, kind: 'trade_account', subject: '', data: { ...account, expires: on(200) } }); await t.do(m, 'buyer', 'doc.move', { id, rev: 2, to: 'review', reason: 'Renewed' }); await t.do(m, 'finance', 'doc.move', { id, rev: 2, to: 'approved', reason: 'Read' })
  await at(52, async () => assert.equal(await job('trade_account', 'buyer'), null)); await at(190, async () => assert.equal((await job('trade_account', 'buyer'))![1], 0))
  await t.do(m, 'finance', 'doc.move', { id, rev: 2, to: 'retired', reason: 'Hotel closes' }); await at(190, async () => assert.equal(await job('trade_account', 'buyer'), null))
  // Each of the other papers goes to its own writer.
  await t.approve(m, 'buyer', 'finance', 'consignment', '', { commission_basis: 'unit_cost', return_days: 30, evidence: ['Signed'], expires: on(50) }); await t.approve(m, 'channels', 'owner', 'contract', 'shopee', { provider: 'shopee', market: m, integration: 'own_seller', document: 'Test', version: '1', captured: on(0), operations: ['order_read'], expires: on(50) })
  await at(25, async () => { assert.equal((await job('consignment', 'buyer'))![0], 1); assert.equal((await job('contract', 'channels'))![0], 1); assert.equal(await job('contract', 'buyer'), null); assert.equal(await job('consignment', 'channels'), null) })
  // A refill approval belongs to a store, and a manager hears only of the own one.
  const refill = (location: string) => t.approve(m, 'safety', 'owner', 'refill', w.sku.S01, { market: m, manufacturer_ok: true, process: 'Wash, fill, seal', safety_ok: true, location, evidence: ['Sheet'], expires: on(50) }), had = async (who: string) => (await job('refill', who))?.[0] ?? 0
  let a = 0, b = 0; await at(25, async () => { a = await had('manager') as number; b = await had('safety') as number }); if (w.second) await refill(w.second); await refill(w.store); await at(25, async () => { assert.equal(await had('manager'), a + 1); assert.equal(await had('safety'), b + (w.second ? 2 : 1)) })
})
