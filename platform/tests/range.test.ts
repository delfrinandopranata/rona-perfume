// What kind of scent sells: by family, size, strength and brand, beside the stock that is ready to sell.
import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { iso, open, refuses } from './rig.ts'
import { staff } from '../tools/seed.ts'
import type { Rig } from './rig.ts'
import type { Row } from '../server/core.ts'
import { DAY } from '../server/core.ts'

let t: Rig
before(async () => { t = await open() }); after(async () => { await t.close() })
const zero = { products: 0, units: 0, sales: 0, stock: 0 }
for (const m of ['ID', 'MY'] as const) test(`${m}: a sale moves its own kind, and every grouping adds up to the same`, async () => {
  const w = t.w[m], see = (q: Record<string, string> = {}, who = 'finance') => t.view(m, who, 'range', q), row = (x: Row, by: string, id: string): Row => (x.by[by] as Row[]).find(r => r.id === id) ?? zero
  const a = await see(), sale = await t.sale(m, w.sku.S01!, 2); await t.sale(m, w.sku.V02!, 1); const b = await see(), net = (await t.db.one('SELECT sum(net) n FROM order_line WHERE order_id=?', sale.id))!.n as number
  for (const [by, id] of [['family', 'fresh'], ['size', '30000'], ['strength', '2'], ['house', 'own']] as const) { const [x, y] = [row(a, by, id), row(b, by, id)]; assert.deepEqual([y.units - x.units, y.sales - x.sales, y.stock - x.stock], [2, net, -2], `${by}: the vial is not a bottle`) }
  assert.deepEqual(row(b, 'family', 'floral').units, row(a, 'family', 'floral').units); assert.equal(row(b, 'size', '2000'), zero, 'no size of a vial')
  for (const by of ['family', 'size', 'strength', 'house']) for (const k of ['units', 'stock']) assert.equal((b.by[by] as Row[]).reduce((n, r) => n + r[k], 0), b[k], `${by} ${k}`)
  assert.equal(b.stock, (await t.db.one("SELECT sum(f.qty) n FROM free_stock f JOIN sku k ON k.id=f.sku WHERE f.entity=? AND k.kind IN ('bottle','partner')", w.entity))!.n)
  // Goods that nobody bought still stand in the list, and days to come do not slow the pace.
  const old = await see({ from: '2020-01-01', to: '2020-01-31' }); assert.deepEqual([old.units, old.days, old.stock], [0, 31, b.stock]); assert.equal((await see({ from: b.to, to: iso(Date.parse(b.to) + 9 * DAY) })).days, 1)
  await refuses(see({}, 'cashier'), 'FORBIDDEN'); await refuses(see({ from: '2027-02-01', to: '2027-01-01' }), 'INPUT')
})
test('a manager of another store sees neither the sales nor the stock of this one', async () => {
  const w = t.w.ID; w.who.away = await staff(t.env, w.entity, 'id.away', [['manager', w.second!]], t.now); const x = await t.view('ID', 'away', 'range')
  assert.equal(x.units, (await t.db.one("SELECT COALESCE(sum(l.fulfilled),0) n FROM order_line l JOIN orders o ON o.id=l.order_id WHERE o.location=?", w.second))!.n); assert.equal(x.stock, (await t.db.one("SELECT COALESCE(sum(f.qty),0) n FROM free_stock f JOIN sku k ON k.id=f.sku WHERE f.location=? AND k.kind IN ('bottle','partner')", w.second))!.n)
})
