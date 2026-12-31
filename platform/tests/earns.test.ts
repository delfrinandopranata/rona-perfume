// What the money in stock earns: gross profit of 90 days after returns, own goods only, sets with their vials.
import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { open, refuses } from './rig.ts'
import type { Rig } from './rig.ts'
import { DAY } from '../server/core.ts'
import type { Row } from '../server/core.ts'

let t: Rig
before(async () => { t = await open() }); after(async () => { await t.close() })
const set = (sql: string, ...a: unknown[]) => t.db.batch([t.db.q(sql, ...a)])
for (const m of ['ID', 'MY'] as const) test(`${m}: the profit beside the cost of the stock`, async () => {
  const w = t.w[m], sku = w.sku.S01, see = (who = 'finance') => t.view(m, who, 'earns') as Promise<Row>, mine = async () => ((await see()).items as Row[]).find(x => x.id === sku)!
  await set('UPDATE lot SET received_at=? WHERE entity=?', t.now - 200 * DAY, w.entity)
  const cost = (await t.db.one('SELECT unit_cost n FROM lot WHERE id=?', w.lot.S01))!.n, x = await mine(); assert.deepEqual([x.sold, x.sales, x.earned, x.share, x.young], [0, 0, 0, 0, false])
  const one = await t.sale(m, sku, 2) as Row; await t.sale(m, sku, 1); const lines = await t.db.all('SELECT l.*,h.lot FROM order_line l JOIN hold h ON h.line=l.id JOIN orders o ON o.id=l.order_id WHERE o.entity=? AND l.sku=? ORDER BY l.qty DESC', w.entity, sku), net = lines.reduce((a, l) => a + l.net - l.tax, 0)
  const y = await mine(); assert.equal(lines.length, 2); assert.deepEqual([y.units, y.value, y.sold, y.sales, y.earned], [x.units - 3, x.value - 3 * cost, 3, net, net - 3 * cost]); assert.equal(y.share, Math.round(y.earned * 10000 / y.value))
  // It earned, everything else did not, so it is ahead and the rest is behind.
  const all = await see(), items = all.items as Row[]; assert.equal(y.behind, false); assert.equal(items.at(-1)!.id, sku); assert.ok(items.slice(0, -1).every(r => r.behind)); for (const k of ['value', 'earned', 'units', 'sales']) for (const list of [items, all.houses as Row[]]) assert.equal(list.reduce((a, r) => a + r[k], 0), all.total[k], k)
  // One of two comes back: half of that line's profit goes, and the piece is stock again only once it is checked.
  const r = await t.do(m, 'cashier', 'rma.open', { order: one.id, line: lines[0]!.id, qty: 1, reason: 'Changed mind', seal: 'sealed' }); await t.do(m, 'warehouse', 'rma.receive', { id: r.id, lot: lines[0]!.lot, location: w.store, seal: 'sealed' }); const z = await mine(), part = Math.floor((lines[0]!.net - lines[0]!.tax) / 2)
  assert.deepEqual([z.sold, z.sales, z.earned], [2, part + lines[1]!.net - lines[1]!.tax, part + lines[1]!.net - lines[1]!.tax - 2 * cost])
  // Goods that came within a month are not judged. Sales older than 90 days are over. Goods of a supplier count on neither side.
  await set('UPDATE lot SET received_at=? WHERE sku=?', t.now - 10 * DAY, sku); assert.deepEqual([(await mine()).young, (await mine()).behind], [true, false]); await set('UPDATE lot SET received_at=? WHERE sku=?', t.now - 200 * DAY, sku)
  await set('UPDATE orders SET at=? WHERE entity=?', t.now - 91 * DAY, w.entity); assert.deepEqual([(await mine()).sold, (await mine()).earned], [0, 0]); await set('UPDATE orders SET at=? WHERE entity=?', t.now, w.entity)
  await set("UPDATE lot SET ownership='consignment' WHERE sku=?", sku); assert.equal(await mine(), undefined); await set("UPDATE lot SET ownership='purchased' WHERE sku=?", sku)
  // Sold out: the profit stays, a share would be made up.
  await set("UPDATE stock SET qty=0 WHERE lot IN (SELECT id FROM lot WHERE sku=?)", sku); const gone = await mine(); assert.deepEqual([gone.value, gone.share, gone.behind, gone.earned], [0, null, false, z.earned]); assert.equal((await see()).items.at(-1).id, sku)
  for (const who of ['buyer', 'manager', 'marketing', 'cashier']) await refuses(see(who), 'FORBIDDEN'); assert.deepEqual((await see('owner')).total, (await see()).total)
})
test('a discovery set earns for the vials it is made of', async () => {
  const w = t.w.ID, kit = (await t.db.one("SELECT id FROM sku WHERE entity=? AND kind='kit'", w.entity))!.id, mine = async () => ((await t.view('ID', 'finance', 'earns')).items as Row[]).filter(r => r.set), was = await mine()
  assert.equal(was.length, 1); await t.sale('ID', kit, 1); const now = await mine(), line = (await t.db.one('SELECT l.net-l.tax net,(SELECT sum(h.qty*t.unit_cost) FROM hold h JOIN lot t ON t.id=h.lot WHERE h.line=l.id) cost FROM order_line l WHERE l.sku=? ORDER BY l.id LIMIT 1', kit))!
  assert.equal(now.length, 1); assert.ok(line.cost > 0); assert.deepEqual([now[0]!.sold - was[0]!.sold, now[0]!.earned - was[0]!.earned, was[0]!.value - now[0]!.value], [1, line.net - line.cost, line.cost]); assert.ok(now[0]!.units < was[0]!.units)
})
