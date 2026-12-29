// What each price leaves: the same sum as a sale, the smallest first, and nothing guessed.
import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { open, refuses } from './rig.ts'
import type { Rig } from './rig.ts'
import type { Row } from '../server/core.ts'
import { remains } from '../server/leaves.ts'

let t: Rig
before(async () => { t = await open() }); after(async () => { await t.close() })
test('tax inside or on top of the price, and a part nobody knows', () => {
  const lot = { unit_cost: 60000 }, rule = { rate: 1100, inclusive: true }
  assert.deepEqual(remains(389000, lot, rule), { pays: 389000, tax: 38550, cost: 60000, left: 290450 }); assert.deepEqual(remains(100000, lot, { rate: 1100, inclusive: false }), { pays: 111000, tax: 11000, cost: 60000, left: 40000 })
  assert.deepEqual(remains(111000, { unit_cost: 1, commission_bp: 3000 }, rule), { pays: 111000, tax: 11000, cost: 70000, left: 30000 }, 'the owner of the goods gets a share of what is left after tax')
  assert.equal(remains(1000, lot, undefined).left, null); assert.equal(remains(1000, null, rule).left, null); assert.equal(remains(1000, { unit_cost: 1, commission_bp: 3000 }, undefined).cost, null); assert.equal(remains(50000, lot, { rate: 0, inclusive: true }).left, -10000)
})
for (const m of ['ID', 'MY'] as const) test(`${m}: the list agrees with a sale and with the product's own page`, async () => {
  const w = t.w[m], sku = w.sku.S01!, see = (who = 'finance') => t.view(m, who, 'leaves') as Promise<Row>, mine = async (channel = '*') => ((await see()).items as Row[]).find(x => x.sku === sku && x.channel === channel && x.place === null)
  const x = (await mine())!, sale = await t.sale(m, sku), line = (await t.db.one('SELECT l.net,l.tax,o.unit_cost FROM order_line l JOIN hold h ON h.line=l.id JOIN lot o ON o.id=h.lot WHERE l.order_id=?', sale.id))!
  assert.deepEqual([x.pays, x.tax, x.left], [line.net, line.tax, line.net - line.tax - line.unit_cost]); assert.equal(x.share, Math.round(x.left / (x.pays - x.tax) * 10000))
  const page = ((await t.view(m, 'finance', 'sku', { id: sku })).margin as Row[]).find(r => r.channel === '*' && r.location === '*')!; assert.deepEqual([page.price, page.tax, page.landed, page.contribution], [x.pays, x.tax, x.cost, x.left])
  // A price for one store under cost needs two people. It then stands first, and the general price stays as it is.
  const was = await see(); await t.dual(m, 'finance', 'owner', 'price.set', { sku, location: w.store, amount: line.unit_cost, reason: 'Clearance' }); let all = await see(); const low = (all.items as Row[])[0]!
  assert.deepEqual([low.sku, low.pays, all.loses - was.loses, all.prices - was.prices], [sku, line.unit_cost, 1, 1]); assert.ok(low.place && low.left <= 0); assert.deepEqual(await mine(), x)
  // A marketplace price is shown before its fees, and says so.
  const shop = m === 'ID' ? 'shopee-id' : 'shopee-my'; assert.equal(x.fees, false); await t.do(m, 'finance', 'price.set', { sku, channel: shop, amount: x.pays, reason: 'Shop' }); const there = (await mine(shop))!; assert.deepEqual([there.fees, there.left], [true, x.left])
  // Without a lot or a tax rule there is no number, and such a line stands last.
  await t.db.batch([t.db.q("UPDATE doc SET state='retired' WHERE entity=? AND kind='tax'", w.entity)]); all = await see(); assert.equal(all.open, all.prices); assert.equal(all.middle, null); assert.ok((all.items as Row[]).every(i => i.left === null && i.why)); assert.equal((await mine())!.why, 'tax')
  for (const who of ['buyer', 'owner']) assert.equal((await see(who)).prices, all.prices); for (const who of ['manager', 'marketing', 'cashier']) await refuses(see(who), 'FORBIDDEN')
})
