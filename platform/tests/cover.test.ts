// How long the stock lasts: the pace of 90 days, own goods only, and the money beyond the next 90 days.
import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { open, refuses } from './rig.ts'
import type { Rig } from './rig.ts'
import { DAY } from '../server/core.ts'
import type { Row } from '../server/core.ts'

let t: Rig
before(async () => { t = await open() }); after(async () => { await t.close() })
for (const m of ['ID', 'MY'] as const) test(`${m}: weeks of stock and the money that lies longer`, async () => {
  const w = t.w[m], sku = w.sku.S01, see = (who = 'finance') => t.view(m, who, 'cover') as Promise<Row>, mine = async () => ((await see()).items as Row[]).find(x => x.id === sku)
  // Only this lot, 200 units that came long ago, and nothing sold yet.
  await t.db.batch([t.db.q("UPDATE orders SET at=? WHERE id IN (SELECT order_id FROM order_line WHERE sku=?)", t.now - 200 * DAY, sku), t.db.q('UPDATE lot SET received_at=? WHERE sku=?', t.now - 200 * DAY, sku), t.db.q("UPDATE stock SET qty=0 WHERE bucket IN ('available','quarantine','transit') AND lot IN (SELECT id FROM lot WHERE sku=?)", sku), t.db.q("UPDATE stock SET qty=200 WHERE lot=? AND location=? AND bucket='available'", w.lot.S01, w.store)])
  const cost = (await t.db.one('SELECT unit_cost n FROM lot WHERE id=?', w.lot.S01))!.n, x = (await mine())!
  assert.deepEqual([x.units, x.value, x.sold, x.weeks, x.spare, x.tied], [200, 200 * cost, 0, null, 200, 200 * cost], 'goods that nobody buys lie there in full')
  await t.sale(m, sku, 9); await t.sale(m, sku, 9); const y = (await mine())!; assert.deepEqual([y.units, y.sold, y.weeks, y.spare, y.tied], [182, 18, Math.round(182 / (18 / 90) / 7), 164, 164 * cost])
  const all = await see(); assert.equal(all.tied, (all.items as Row[]).reduce((a, r) => a + r.tied, 0)); assert.equal(all.products, (all.items as Row[]).filter(r => r.spare > 0).length); assert.deepEqual((all.items as Row[]).map(r => r.tied), (all.items as Row[]).map(r => r.tied).sort((a, b) => b - a))
  // Goods that came within a month are too young to judge, and older ones are measured over their own days.
  const came = (days: number) => t.db.batch([t.db.q('UPDATE lot SET received_at=? WHERE sku=?', t.now - days * DAY, sku)]); await came(20); const z = (await mine())!; assert.deepEqual([z.young, z.spare, z.tied], [true, 0, 0]); await came(45); assert.deepEqual([(await mine())!.young, (await mine())!.spare], [false, 182 - 36])
  // Goods of a supplier tie up no money, and held goods are no stock to sell.
  const set = (sql: string, ...a: unknown[]) => t.db.batch([t.db.q(sql, ...a)]); await set("UPDATE lot SET state='held' WHERE id=?", w.lot.S01); assert.equal(await mine(), undefined); await set("UPDATE lot SET state='released' WHERE id=?", w.lot.S01); assert.ok(await mine())
  for (const who of ['buyer', 'manager', 'marketing', 'cashier']) await refuses(see(who), 'FORBIDDEN'); assert.equal((await see('owner')).tied, (await see()).tied)
})
test('a product with too much stock that is still on order is named', async () => {
  const w = t.w.ID, sku = w.sku.P01, mine = async () => ((await t.view('ID', 'finance', 'cover')).items as Row[]).find(x => x.id === sku)
  await t.db.batch([t.db.q('UPDATE lot SET received_at=?,ownership=? WHERE sku=?', t.now - 200 * DAY, 'purchased', sku)]); const x = (await mine())!, was = (await t.view('ID', 'finance', 'cover')).due
  assert.ok(x.spare > 0); await t.do('ID', 'buyer', 'po.save', { supplier: w.doc['supplier.ember'], lines: [{ sku, ordered: 9, unit_cost: 1000 }] }); assert.equal((await mine())!.due, x.due + 9); assert.equal((await t.view('ID', 'finance', 'cover')).due, was + (x.due ? 0 : 1))
  await t.db.batch([t.db.q("UPDATE lot SET ownership='consignment' WHERE sku=?", sku)]); assert.equal(await mine(), undefined)
})
