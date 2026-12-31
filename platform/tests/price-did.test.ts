// What past price changes did: whole weeks on both sides, web and stores together, and only sales that saw the change.
import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { open, refuses } from './rig.ts'
import type { Rig } from './rig.ts'
import { DAY } from '../server/core.ts'
import type { Row } from '../server/core.ts'
import { spans, weeksOf } from '../server/price-did.ts'

let t: Rig
before(async () => { t = await open() }); after(async () => { await t.close() })
const set = (sql: string, ...a: unknown[]) => t.db.batch([t.db.q(sql, ...a)])
test('the price through time, without slips and repeats', () => {
  const p = (id: string, amount: number, starts: number, ends: number | null = null, channel = '*', location = '*') => ({ id, amount, starts: starts * DAY, ends: ends === null ? null : ends * DAY, channel, location }), of = (rows: Row[], ch = 'pos') => spans(rows, ch, 100 * DAY).map(s => [s.at / DAY, s.end / DAY, s.amount])
  assert.deepEqual(of([p('a', 10, 0), p('b', 12, 40)]), [[0, 40, 10], [40, 100, 12]])
  // A wrong price that stood for an hour is no change, and the same price set again is none either.
  assert.deepEqual(of([p('a', 10, 0), p('b', 99, 40, 40.04), p('c', 10, 60)]), [[0, 100, 10]]); assert.deepEqual(of([p('a', 10, 0), p('b', 99, 40), p('c', 12, 40.04)]), [[0, 40, 10], [40.04, 100, 12]])
  // A price that ends gives way to the one before. One for the web is none for the store. A store's own price is not this line.
  assert.deepEqual(of([p('a', 10, 0), p('b', 12, 40, 70)]), [[0, 40, 10], [40, 70, 12], [70, 100, 10]]); assert.deepEqual(of([p('a', 10, 0), p('b', 12, 40, null, 'web')]), [[0, 100, 10]]); assert.deepEqual(of([p('a', 10, 0), p('b', 12, 40, null, 'web')], 'web'), [[0, 40, 10], [40, 100, 12]]); assert.deepEqual(of([p('a', 10, 0), p('b', 12, 40, null, '*', 'lc')]), [[0, 100, 10]])
  assert.deepEqual(of([p('a', 10, 0, 20), p('b', 12, 40)]), [[0, 20, 10], [20, 40, null], [40, 100, 12]]); assert.deepEqual(of([p('a', 10, 0), p('b', 12, 200)]), [[0, 100, 10]])
  const w = (a: number, b: number, c: number, now = 100) => weeksOf({ at: a * DAY, end: b * DAY, amount: 1 }, { at: b * DAY, end: c * DAY, amount: 2 }, now * DAY)
  assert.deepEqual([w(0, 60, 100), w(0, 80, 100), w(0, 90, 100), w(0, 20, 30), w(50, 60, 100), w(40, 61, 100)], [4, 2, null, 0, 0, 3])
})
for (const m of ['ID', 'MY'] as const) test(`${m}: sales before and after a change`, async () => {
  const w = t.w[m], sku = w.sku.S01!, see = (who = 'finance') => t.view(m, who, 'leaves.did') as Promise<Row>, T = t.now, at = T - 30 * DAY, cur = m === 'ID' ? 'IDR' : 'MYR'
  await set('UPDATE price SET starts=? WHERE entity=?', T - 100 * DAY, w.entity); assert.deepEqual((({ items, waiting, short }) => ({ items, waiting, short }))(await see()), { items: [], waiting: 0, short: 0 })
  const old = (await t.db.one("SELECT amount FROM price WHERE entity=? AND sku=? AND location='*' AND channel='*' AND state='approved'", w.entity, sku))!.amount as number, next = old + (m === 'ID' ? 20000 : 2000), add = (id: string, amount: number, starts: number, location = '*', channel = '*') => set("INSERT INTO price(id,entity,sku,location,channel,amount,currency,starts,ends,state) VALUES(?,?,?,?,?,?,?,?,NULL,'approved')", id + m, w.entity, sku, location, channel, amount, cur, starts)
  const sell = async (qty: number, when: number) => { const o = await t.sale(m, sku, qty) as Row; await set('UPDATE orders SET at=? WHERE id=?', when, o.id); return (await t.db.one('SELECT l.net-l.tax net,l.tax,(SELECT sum(h.qty*x.unit_cost) FROM hold h JOIN lot x ON x.id=h.lot WHERE h.line=l.id) cost FROM order_line l WHERE l.order_id=?', o.id))! }
  // 30 days after the change there are four whole weeks on each side. What lies outside does not count.
  const a = await sell(3, at - 5 * DAY); await sell(1, at - 29 * DAY); await add('p1', next, at); const b = await sell(1, at + 2 * DAY); await sell(1, at + 29 * DAY)
  const x = await see(), one = (x.items as Row[])[0]!; assert.equal(x.items.length, 1); assert.deepEqual([one.sku, one.at, one.up, one.channels, one.weeks], [sku, at, true, ['web', 'pos'], 4]); assert.deepEqual([one.before.units, one.after.units, one.before.pace, one.after.pace], [3, 1, 0.8, 0.3])
  assert.deepEqual([one.before.left, one.after.left], [Math.round((a.net - a.cost) / 4), Math.round((b.net - b.cost) / 4)]); assert.equal(one.gain, one.after.left - one.before.left); assert.deepEqual([x.more, x.less, one.quiet, one.out], [0, 1, false, false]); assert.ok(one.now > one.was)
  // An order from a marketplace has its own price.
  await set("UPDATE orders SET channel='shopee' WHERE entity=? AND at=?", w.entity, at + 2 * DAY); assert.equal((await see()).items[0].after.units, 0); await set("UPDATE orders SET channel='pos' WHERE entity=? AND at=?", w.entity, at + 2 * DAY)
  // The store with a price of its own did not see the change.
  await add('p2', old, T - 90 * DAY, w.store); const own = (await see()).items[0]; assert.deepEqual([own.before.units, own.after.units, own.quiet, own.out], [0, 0, true, true]); await set('DELETE FROM price WHERE id=?', 'p2' + m)
  // A second change a week ago waits until two weeks have passed, and does not cut the first one short.
  await add('p3', old, T - 1 * DAY); const wait = await see(); assert.equal(wait.waiting, 1); assert.equal(wait.waits[0].due, T + 13 * DAY); assert.equal(wait.waits[0].up, false); assert.equal(wait.items[0].weeks, 4)
  // A price that stood nine days can't be judged, and neither can the one after it.
  await set('UPDATE price SET starts=? WHERE id=?', at + 9 * DAY, 'p3' + m); const brief = await see(); assert.deepEqual([brief.items.length, brief.waiting, brief.short], [0, 0, 2])
  for (const who of ['buyer', 'owner']) assert.equal((await see(who)).short, 2); for (const who of ['manager', 'marketing', 'cashier']) await refuses(see(who), 'FORBIDDEN')
})
