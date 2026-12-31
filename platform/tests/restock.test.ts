// What restocking costs: the buyer's list for the whole company, at the newest cost, consigned and unknown goods apart.
import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { open, refuses } from './rig.ts'
import type { Rig } from './rig.ts'
import type { Row } from '../server/core.ts'

let t: Rig, n = 0
before(async () => { t = await open() }); after(async () => { await t.close() })
const set = (sql: string, ...a: unknown[]) => t.db.batch([t.db.q(sql, ...a)])
for (const m of ['ID', 'MY'] as const) test(`${m}: the list to buy, in money`, async () => {
  const w = t.w[m], sku = w.sku.P01, see = (who = 'finance', p = {}) => t.view(m, who, 'restock', p) as Promise<Row>, mine = async (p = {}) => ((await see('finance', p)).items as Row[]).find(x => x.id === sku), list = async (p = {}) => ((await t.view(m, 'buyer', 'reorder', p)).items as Row[]).filter(r => r.sku === sku).reduce((a, r) => a + r.suggest - r.elsewhere, 0)
  // Two were sold and nothing is left, so the list asks for more.
  await t.sale(m, sku, 2); await set("UPDATE stock SET qty=0 WHERE bucket='available' AND lot IN (SELECT id FROM lot WHERE sku=?)", sku); await set("UPDATE lot SET ownership='purchased' WHERE sku=?", sku); const cost = (await t.db.one("SELECT unit_cost n,max(received_at) FROM lot WHERE sku=? AND state<>'rejected'", sku))!.n, units = await list(), x = (await mine())!
  assert.ok(units > 0); assert.deepEqual([x.units, x.cost, x.amount, x.how], [units, cost, units * cost, 'buy'])
  const all = await see(), buy = (all.items as Row[]).filter(r => r.how === 'buy'); for (const k of ['amount', 'units']) { assert.equal(buy.reduce((a, r) => a + r[k], 0), all[k]); assert.equal((all.suppliers as Row[]).reduce((a, r) => a + r[k], 0), all[k]) }
  // A longer wait asks for more, and a wait that nobody offers falls back to three weeks.
  assert.equal((await mine({ lead: '90' }))!.units, await list({ lead: '90' })); assert.ok((await mine({ lead: '90' }))!.units > units); assert.equal((await see('finance', { lead: 'x' })).lead, 21)
  // The newest delivery sets the cost. A rejected one does not.
  t.now += 1000; const come = async (unit_cost: number, ownership = 'purchased') => (await t.do(m, 'warehouse', 'lot.receive', { location: w.store, sku, code: 'RB-' + ++n, ownership, supplier: w.doc['supplier.ember'], unit_cost, expiry: '2029-12-31', good: 1, damaged: 0 })).id as string
  const lot = await come(cost + 700); await set("UPDATE stock SET qty=0 WHERE lot=?", lot); assert.deepEqual([(await mine())!.cost, (await mine())!.units], [cost + 700, units]); await set("UPDATE lot SET state='rejected' WHERE id=?", lot); assert.equal((await mine())!.cost, cost)
  // Goods on consignment cost nothing when they come, and goods without a delivery have no cost.
  await set("UPDATE lot SET ownership='consignment' WHERE sku=?", sku); const lent = await see(); assert.deepEqual([(await mine())!.how, (await mine())!.amount], ['lent', 0]); assert.deepEqual([lent.lent.units - all.lent.units, all.amount - lent.amount], [units, units * cost])
  await set("UPDATE lot SET state='rejected' WHERE sku=?", sku); assert.equal((await mine())!.how, 'unknown'); assert.equal((await see()).unknown.products, all.unknown.products + 1)
  for (const who of ['buyer', 'manager', 'warehouse', 'cashier']) await refuses(see(who), 'FORBIDDEN'); assert.equal((await see('owner')).amount, (await see()).amount)
})
