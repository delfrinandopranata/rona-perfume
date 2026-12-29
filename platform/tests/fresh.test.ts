// How new scents start: the first weeks count from the first sold bottle, after returns, in the stores a person reads.
import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { open, refuses } from './rig.ts'
import type { Rig } from './rig.ts'
import { DAY, dayIn } from '../server/core.ts'
import type { Row } from '../server/core.ts'
import { staff } from '../tools/seed.ts'

let t: Rig
before(async () => { t = await open() }); after(async () => { await t.close() })
for (const m of ['ID', 'MY'] as const) test(`${m}: the first 4, 8 and 12 weeks of a scent`, async () => {
  const w = t.w[m], id = w.scent.pagi, see = async (who = 'finance') => ((await t.view(m, who, 'fresh')).items as Row[]).find(x => x.id === id), day = (n: number) => dayIn(m, t.now - n * DAY)
  const sale = async (ago: number, qty = 1) => { const o = await t.sale(m, w.sku.S01, qty); await t.db.batch([t.db.q('UPDATE orders SET day=? WHERE id=?', day(ago), o.id)]); return o }
  // Everything this shop sold of the scent before the test moves out of the way.
  await t.db.batch([t.db.q('UPDATE orders SET day=? WHERE id IN (SELECT l.order_id FROM order_line l JOIN sku k ON k.id=l.sku WHERE k.scent=?)', day(99), id)])
  const was = await see(), old = was?.units ?? 0; assert.ok(was!.stock > 0)
  if (!old) { assert.deepEqual([was!.start, was!.days, was!.first], [null, null, [null, null, null]]); await sale(99) }
  const base = await see(), more = async () => (await see())!.first.map((f: Row, i: number) => f.units - base!.first[i].units)
  assert.equal(base!.start, day(99)); assert.equal(base!.days, 100); assert.ok(base!.first.every((f: Row) => !f.runs))
  await sale(99 - 27, 2); assert.deepEqual(await more(), [2, 2, 2], 'the 28th day is the last of four weeks'); await sale(99 - 28); assert.deepEqual(await more(), [2, 3, 3])
  await sale(99 - 83); assert.deepEqual(await more(), [2, 3, 4]); await sale(99 - 84); assert.deepEqual(await more(), [2, 3, 4], 'later sales are in the total only'); assert.equal((await see())!.units - base!.units, 5)
  const back = await sale(90, 1), h = (await t.db.one('SELECT * FROM hold WHERE order_id=?', back.id))!; assert.deepEqual(await more(), [3, 4, 5]); const before = (await see())!.sales
  const r = await t.do(m, 'cashier', 'rma.open', { order: back.id, line: h.line, qty: 1, reason: 'Changed mind', seal: 'sealed' }); await t.do(m, 'warehouse', 'rma.receive', { id: r.id, lot: h.lot, location: w.store, seal: 'sealed' }); assert.deepEqual(await more(), [2, 3, 4], 'a bottle that came back was not sold'); assert.ok((await see())!.sales < before)
  // A scent on its tenth day: four weeks still run, eight have not begun.
  await t.db.batch([t.db.q('UPDATE orders SET day=? WHERE id IN (SELECT l.order_id FROM order_line l JOIN sku k ON k.id=l.sku WHERE k.scent=?)', day(9), id)]); const x = (await see())!; assert.equal(x.days, 10); assert.deepEqual(x.first, [{ units: x.units, runs: true }, null, null])
  await t.sale(m, w.sku.V02); assert.equal((await see())!.units, x.units); await refuses(t.view(m, 'cashier', 'fresh'), 'FORBIDDEN')
  // A scent whose first lot is older than a year is no longer new.
  await t.db.batch([t.db.q('UPDATE lot SET received_at=? WHERE id=?', t.now - 366 * DAY, w.lot.S01)]); assert.equal(await see(), undefined)
})
test('a manager of another store reads only that store', async () => {
  const w = t.w.MY; w.who.away = await staff(t.env, w.entity, 'my.away', [['manager', w.warehouse]], t.now); const x = (await t.view('MY', 'away', 'fresh')).items as Row[]; assert.ok(x.every(i => !i.units && !i.start && i.stock > 0))
})
