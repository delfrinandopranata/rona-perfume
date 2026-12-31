// The price a marketplace needs: the smallest step that leaves as much as the own shop, with the share from the payout statements.
import { after as end, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { open, refuses } from './rig.ts'
import type { Rig } from './rig.ts'
import { dayIn } from '../server/core.ts'
import type { Row } from '../server/core.ts'
import { after, enough } from '../server/market-price.ts'

let t: Rig
before(async () => { t = await open() }); end(async () => { await t.close() })
test('the smallest price in whole steps that leaves enough', () => {
  const lot = { unit_cost: 100000 }, tax = { rate: 1100, inclusive: true }, want = after(389000, lot, tax, 0)!
  for (const share of [0, 500, 1200, 3000]) { const p = enough(want, 389000, lot, tax, share, 1000)!; assert.equal(p % 1000, 0); assert.ok(after(p, lot, tax, share)! >= want); assert.ok(after(p - 1000, lot, tax, share)! < want) }
  assert.equal(enough(want, 389000, lot, tax, 0, 1000), 389000); assert.equal(enough(want, 389000, lot, tax, 9500, 1000), null, 'the marketplace keeps more than a sale leaves'); assert.equal(enough(want, 389000, null, tax, 500, 1000), null)
})
for (const m of ['ID', 'MY'] as const) test(`${m}: beside the price that is asked there today`, async () => {
  const w = t.w[m], sku = w.sku.S01!, route = 'shopee-' + m.toLowerCase(), connection = w.conn[route], look = (p = {}, who = 'finance') => t.view(m, who, 'leaves.market', p) as Promise<Row>, one = (x: Row) => (x.items as Row[]).find(r => r.id === sku)!
  const none = await look(); if (!none.shops.length) assert.deepEqual([none.shop, none.items], [null, []])
  await t.do(m, 'finance', 'statement.import', { connection, ext: 'MP-1', day: dayIn(m, t.now), declared: 850000, lines: [{ order: 'MP-1', kind: 'item_gross', amount: 1000000 }, { order: 'MP-1', kind: 'commission', amount: -150000 }] })
  const x = await look({ shop: connection }), share = (await t.view(m, 'finance', 'kept') as Row).items.find((s: Row) => s.id === connection).share, r = one(x), old = ((await t.view(m, 'finance', 'leaves')).items as Row[]).find(l => l.sku === sku && l.channel === '*' && l.place === null)!
  assert.equal(x.shop.share, share); assert.ok(share > 0); assert.deepEqual([r.own, r.want, r.there, r.own_price, r.why], [old.pays, old.left, old.pays, false, null]); assert.equal(r.now, old.left - Math.round(old.pays * share / 10000)); assert.equal(r.less, r.want - r.now); assert.ok(r.amount > old.pays && r.amount % x.step === 0); assert.ok(x.low >= 1)
  // Asked there from now on: it leaves as much, and the product is no longer too cheap there.
  t.now += 1000; await t.do(m, 'finance', 'price.set', { sku, channel: route, amount: r.amount, reason: 'Fees' }); const y = await look({ shop: connection }), s = one(y); assert.deepEqual([s.there, s.own_price, s.amount], [r.needs, true, r.amount]); assert.ok(s.now >= s.want); assert.equal(y.low, x.low - 1)
  // A price for the web shop is the one to match there. Nothing is written by looking.
  t.now += 1000; await t.do(m, 'finance', 'price.set', { sku, channel: 'web', amount: r.amount * 2, reason: 'Web' }); const z = one(await look({ shop: connection })); assert.equal(z.own, 2 * r.needs); assert.ok(z.amount > r.amount * 2)
  // Under cost in the own shop there is nothing to match.
  await t.db.batch([t.db.q('UPDATE lot SET unit_cost=? WHERE entity=? AND sku=?', z.own, w.entity, sku)]); assert.deepEqual([one(await look({ shop: connection })).why, one(await look({ shop: connection })).amount], ['loses', null])
  await refuses(look({ shop: t.w[m === 'ID' ? 'MY' : 'ID'].conn['shopee-' + (m === 'ID' ? 'my' : 'id')] }), 'NOT_FOUND'); for (const who of ['buyer', 'manager', 'channels', 'cashier']) await refuses(look({}, who), 'FORBIDDEN'); assert.equal((await look({}, 'owner')).items.length, x.items.length)
})
