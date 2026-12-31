// A price change that is only tried: the same sum as a price in force, a careful limit for the sales, and nothing written.
import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { open, refuses } from './rig.ts'
import type { Rig } from './rig.ts'
import type { Row } from '../server/core.ts'
import { changed, room } from '../server/try-price.ts'

let t: Rig
before(async () => { t = await open() }); after(async () => { await t.close() })
test('new prices end on a thousand rupiah or ten sen, and the limit is on the careful side', () => {
  assert.deepEqual([changed(389000, 5, 1000), changed(389000, -10, 1000), changed(3990, 5, 10), changed(9000, 5, 1000), changed(1000, -50, 1000), changed(400, -50, 1000)], [408000, 350000, 4190, 9000, 1000, 1000])
  // 100 left instead of 90: a tenth of the units may go. 90 instead of 100: a good ninth has to come.
  assert.equal(room(90, 100), -1000); assert.equal(room(100, 90), 1120); assert.equal(room(100, 100), 0)
  assert.ok(230 * (10000 + room(200, 230)!) >= 200 * 10000); assert.ok(200 * (10000 + room(230, 200)!) >= 230 * 10000)
  for (const [a, b] of [[0, 5], [5, 0], [-1, 5], [null, 5], [5, null]] as const) assert.equal(room(a, b), null)
})
for (const m of ['ID', 'MY'] as const) test(`${m}: a tried price leaves what the same price in force leaves`, async () => {
  const w = t.w[m], sku = w.sku.S01!, look = (percent: unknown, who = 'finance') => t.view(m, who, 'leaves.try', { percent: String(percent) }) as Promise<Row>, one = (x: Row) => (x.items as Row[]).find(r => r.sku === sku && r.channel === '*' && r.place === null)!, all = await t.view(m, 'finance', 'leaves') as Row, old = one(all)
  const x = await look(10), row = one(x), count = async () => (await t.db.one('SELECT count(*) n FROM price WHERE entity=?', w.entity))!.n, prices = await count(); assert.equal(x.prices, all.prices); assert.deepEqual([row.was, row.before], [old.pays, old.left]); assert.ok(row.left > old.left && row.room < 0); assert.equal(row.amount % x.step, 0)
  const down = one(await look(-10)); assert.ok(down.left < old.left && down.room > 0); assert.equal(await count(), prices)
  // Under cost there is no number of sales that helps.
  await t.db.batch([t.db.q('UPDATE lot SET unit_cost=? WHERE entity=? AND sku=?', old.pays - old.tax - 1, w.entity, sku)]); const low = await look(-10); assert.equal(one(low).room, null); assert.ok(one(low).left <= 0 && low.loses >= 1)
  await t.db.batch([t.db.q('UPDATE lot SET unit_cost=? WHERE entity=? AND sku=?', old.cost, w.entity, sku)]); t.now += 1000; await t.do(m, 'finance', 'price.set', { sku, amount: row.amount, reason: 'Tried first' }); const now = one(await t.view(m, 'finance', 'leaves') as Row); assert.deepEqual([now.pays, now.tax, now.cost, now.left, now.share], [row.pays, row.tax, row.cost, row.left, row.share])
  for (const bad of [0, 101, -51, 2.5, 'x', '']) await refuses(look(bad), 'INPUT'); for (const who of ['buyer', 'owner']) assert.equal((await look(5, who)).prices, x.prices); for (const who of ['manager', 'marketing', 'cashier']) await refuses(look(5, who), 'FORBIDDEN')
})
