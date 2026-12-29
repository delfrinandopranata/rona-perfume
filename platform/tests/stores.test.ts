// The stores side by side: the same sums as the report, each order at the store that hands it over.
import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { open, refuses } from './rig.ts'
import type { Rig } from './rig.ts'
import { DAY, dayIn } from '../server/core.ts'
import type { Row } from '../server/core.ts'

let t: Rig
before(async () => { t = await open() }); after(async () => { await t.close() })
for (const m of ['ID', 'MY'] as const) test(`${m}: sales, change, returns and margin of each store`, async () => {
  const w = t.w[m], two = w.second ?? w.warehouse, to = dayIn(m, t.now), from = dayIn(m, t.now - 6 * DAY), see = (who = 'finance') => t.view(m, who, 'stores', { from, to }) as Promise<Row>, mine = async (who?: string) => ((await see(who)).items as Row[]).find(x => x.id === w.store)!, move = (id: string, ago: number, place = w.store) => t.db.batch([t.db.q('UPDATE orders SET day=?,location=? WHERE id=?', dayIn(m, t.now - ago * DAY), place, id)])
  const was = await mine(), one = await t.sale(m, w.sku.S01, 2), x = await mine(), line = (await t.db.one('SELECT l.*,(SELECT sum(h.qty*o.unit_cost) FROM hold h JOIN lot o ON o.id=h.lot WHERE h.line=l.id) cost FROM order_line l WHERE l.order_id=?', one.id))!
  assert.deepEqual([x.orders - was.orders, x.units - was.units, x.sales - was.sales, x.left - was.left], [1, 2, line.net, line.net - line.tax - line.cost]); assert.ok(x.till >= was.till && x.till <= x.sales); assert.equal(x.net - was.net, line.net - line.tax)
  // Seven days before count as the time before, the eighth day back belongs to neither list of this week.
  const old = await t.sale(m, w.sku.S01); await move(old.id, 7); assert.equal((await mine()).before - x.before, line.net / 2); assert.equal((await mine()).sales, x.sales); await move(old.id, 14); assert.equal((await mine()).before, x.before); await move(old.id, 13); assert.equal((await mine()).before - x.before, line.net / 2)
  // Another place has its own line, and all of them add up to the report.
  const far = await t.sale(m, w.sku.S01), other = async () => ((await see()).items as Row[]).find(r => r.id === two), had = (await other())?.sales ?? 0; await move(far.id, 0, two); assert.equal((await other())!.sales - had, line.net / 2); assert.equal((await mine()).sales, x.sales)
  const all = await see(), report = await t.view(m, 'finance', 'report', { from, to }) as Row, own = (report.lines as Row[]).filter(l => l.channel !== 'trade'), sum = (l: Row[], k: string) => l.reduce((a, r) => a + r[k], 0); assert.deepEqual([all.sales, sum(all.items, 'units'), sum(all.items, 'left')], [sum(own, 'sales'), sum(own, 'units'), sum(own, 'contribution')])
  assert.deepEqual((all.items as Row[]).map(r => r.sales), (all.items as Row[]).map(r => r.sales).sort((a, b) => b - a))
  // A bottle that came back stays in the sales, as in the report, and is counted beside them.
  const h = (await t.db.one('SELECT * FROM hold WHERE order_id=?', one.id))!, r = await t.do(m, 'cashier', 'rma.open', { order: one.id, line: h.line, qty: 1, reason: 'Changed mind', seal: 'sealed' }); assert.equal((await mine()).back, x.back); await t.do(m, 'warehouse', 'rma.receive', { id: r.id, lot: h.lot, location: w.store, seal: 'sealed' }); assert.deepEqual([(await mine()).back - x.back, (await mine()).sales], [1, x.sales])
  // Marketing reads the sales without the margin. More than a year has nothing to compare with.
  const ads = await mine('marketing'); assert.equal(ads.sales, x.sales); assert.deepEqual([ads.left, ads.net, ads.cost], [undefined, undefined, undefined]); await refuses(see('cashier'), 'FORBIDDEN'); await refuses(t.view(m, 'finance', 'stores', { from: to, to: from }), 'INPUT')
  const long = await t.view(m, 'finance', 'stores', { from: dayIn(m, t.now - 400 * DAY), to }) as Row; assert.equal(long.before, null); assert.ok((long.items as Row[]).every(i => i.before === null))
})
