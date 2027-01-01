// A trade buyer accepted a quote. Until somebody makes parcels of it, nothing else says that goods are owed.
import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { open } from './rig.ts'
import type { Rig } from './rig.ts'
import { DAY, dayIn } from '../server/core.ts'
import type { Row } from '../server/core.ts'

let t: Rig; before(async () => { t = await open() }); after(async () => { await t.close() })
for (const m of ['ID', 'MY'] as const) test(`${m}: an accepted quote is work until every unit has a parcel`, async () => {
  const w = t.w[m], now = t.now, on = (n: number) => dayIn(m, now + n * DAY), unit = m === 'ID' ? 300000 : 9001
  const job = async (id: string, who: string) => { const x = ((await t.view(m, who, 'work')).work as Row[]).find(x => x.id === id); return x ? [x.n, x.late, x.href, x.since] : null }, at = async (days: number, f: () => Promise<void>) => { t.now = now + days * DAY; try { await f() } finally { t.now = now } }
  const account = await t.approve(m, 'buyer', 'finance', 'trade_account', '', { legal_name: 'Example Hotel', territories: [m], rights: 'Gifts', credit_limit: 900000000, contact: 'Fictional', expires: on(150) })
  const offer = (o: Row = {}) => t.approve(m, 'buyer', 'finance', 'trade_quote', '', { account, location: w.store, lines: [`${w.sku.S01}|6|${unit}`, `${w.sku.S02}|2|${unit}`], min_units: 1, deposit: 0, lead_days: 7, sample_allowance: 0, artwork: 'A', partial: true, expires: on(30), ...o }), accept = (quote: string) => t.do(m, 'buyer', 'trade.accept', { quote, rev: 1, artwork: 'A', evidence: 'Signed' })
  const reserve = (quote: string, sku: string, qty: number) => t.do(m, 'warehouse', 'trade.reserve', { quote, keep_days: 30, recipients: [{ address: 'Jalan Contoh 1, Kota Contoh', sku, qty }] })
  const a = await offer(); assert.equal(await job('toprepare', 'warehouse'), null, 'the buyer has not answered'); await accept(a)
  for (const who of ['warehouse', 'manager']) assert.deepEqual(await job('toprepare', who), [1, 0, '/staff/trade', now], who); for (const who of ['finance', 'buyer']) assert.equal(await job('toprepare', who), null, who)
  await at(6, async () => assert.equal((await job('toprepare', 'warehouse'))![1], 0)); await at(7, async () => assert.equal((await job('toprepare', 'warehouse'))![1], 1, 'the promised days are over')); await at(31, async () => assert.equal(await job('toprepare', 'warehouse'), null, 'an expired quote takes no parcels'))
  await reserve(a, w.sku.S01, 6); assert.equal((await job('toprepare', 'warehouse'))![0], 1, 'two units are left'); await reserve(a, w.sku.S02, 2); assert.equal(await job('toprepare', 'warehouse'), null)
  // A released parcel gives its units back to the quote.
  const p = (await t.db.one("SELECT id FROM trade_parcel WHERE quote=? AND sku=?", a, w.sku.S02))!.id; await t.do(m, 'warehouse', 'trade.release', { parcel: p, reason: 'Wrong address' }); assert.equal((await job('toprepare', 'warehouse'))![0], 1); await reserve(a, w.sku.S02, 2)
  // Close to its last day a quote is late before the promised days are over.
  const b = await offer({ lead_days: 20, expires: on(10), lines: [`${w.sku.S01}|1|${unit}`] }); await accept(b); await at(6, async () => assert.equal((await job('toprepare', 'warehouse'))![1], 0)); await at(8, async () => assert.equal((await job('toprepare', 'warehouse'))![1], 1)); await reserve(b, w.sku.S01, 1)
  // Goods stay here until the deposit is paid, so it is finance that waits first.
  const d = await offer({ deposit: unit, lines: [`${w.sku.S01}|2|${unit}`] }); assert.equal(await job('deposit', 'finance'), null); await accept(d)
  assert.equal(await job('toprepare', 'warehouse'), null); assert.deepEqual(await job('deposit', 'finance'), [1, 0, '/staff/trade', now]); assert.equal(await job('deposit', 'manager'), null); await at(7, async () => assert.equal((await job('deposit', 'finance'))![1], 1))
  const unpaid = async () => { const q = ((await t.view(m, 'warehouse', 'trade')).quotes as Row[]).find(q => q.id === d)!; assert.ok(!('deposit' in q || 'paid' in q), 'no amounts for the warehouse'); return q.unpaid }; assert.equal(await unpaid(), true)
  const pay = (amount: number) => t.do(m, 'finance', 'trade.payment', { quote: d, kind: 'transfer', amount, reference: 'DEP-' + amount }); await pay(unit - 1); assert.equal((await job('deposit', 'finance'))![0], 1, 'one short'); await pay(1); assert.equal(await unpaid(), false)
  assert.equal(await job('deposit', 'finance'), null); assert.equal((await job('toprepare', 'warehouse'))![0], 1)
})
test('the payments of other quotes are not read to find the deposit of one', async () => {
  const plan = (await t.db.all("EXPLAIN QUERY PLAN SELECT sum(amount) FROM tender n WHERE n.entity=? AND substr(n.note,1,6)='trade:' AND n.note='trade:'||? AND n.state='confirmed'", t.w.ID.entity, 'x')).map(x => x.detail).join(); assert.match(plan, /tender_trade_note \(entity=\? AND note=\?\)/)
})
