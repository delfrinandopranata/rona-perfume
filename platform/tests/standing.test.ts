// Goods that nobody bought for a while, and the store where people do buy them.
import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { open, refuses } from './rig.ts'
import { staff } from '../tools/seed.ts'
import type { Rig } from './rig.ts'
import type { Row } from '../server/core.ts'
import { DAY } from '../server/core.ts'

let t: Rig, n = 0
before(async () => { t = await open(); await t.db.all('UPDATE session SET expires=expires+?', 400 * DAY) }); after(async () => { await t.close() })
type M = 'ID' | 'MY'
const list = async (m: M, days = 60, who = 'buyer') => (await t.view(m, who, 'standing', { days: String(days) })).items as Row[], row = async (m: M, k: string, at: string, days?: number, who?: string) => (await list(m, days, who)).find(r => r.sku === t.w[m].sku[k] && r.location === at)
const sold = async (m: M, k: string, at: string, qty: number, ago: number) => { const id = 'st_' + ++n, w = t.w[m]; await t.db.batch([
  t.db.q("INSERT INTO orders(id,entity,number,channel,origin,location,fulfil,day,currency,total,state,pay,person,at) VALUES(?,?,?,'pos','pos',?,'counter','2026-12-09',?,0,'done','paid','test',?)", 'or' + id, w.entity, 'S-' + id, at, m === 'ID' ? 'IDR' : 'MYR', t.now - ago * DAY),
  t.db.q("INSERT INTO order_line(id,entity,order_id,sku,qty,fulfilled,unit,net,snapshot) VALUES(?,?,?,?,?,?,1,0,'{}')", 'ol' + id, w.entity, 'or' + id, w.sku[k], qty, qty)]) }

for (const m of ['ID', 'MY'] as M[]) test(`${m}: goods stand still after the chosen days, not before, and a sale or a delivery ends it`, async () => {
  const w = t.w[m], start = t.now; assert.deepEqual(await list(m, 30), [], 'everything has just arrived')
  t.now = start + 45 * DAY; const a = (await row(m, 'S02', w.store, 30))!; assert(a); assert.equal(a.units, await t.free(w.sku.S02!)); assert.equal(a.better, null); assert.equal(await row(m, 'S02', w.store, 60), undefined, 'there for 45 days only')
  // A sale 40 days ago counts for the last 60 days and not for the last 30.
  t.now = start + 100 * DAY; assert(await row(m, 'S01', w.store, 60)); await sold(m, 'S01', w.store, 2, 40); assert.equal(await row(m, 'S01', w.store, 60), undefined); const b = (await row(m, 'S01', w.store, 30))!; assert.equal(b.sold, t.now - 40 * DAY)
  // Goods in the warehouse stand still only when no store sold them.
  const x = await t.do(m, 'warehouse', 'transfer.send', { lot: w.lot.S01, from: w.store, to: w.warehouse, qty: 3 }); await t.do(m, 'warehouse', 'transfer.receive', { id: x.id, received: 3 }); const y = await t.do(m, 'warehouse', 'transfer.send', { lot: w.lot.S02, from: w.store, to: w.warehouse, qty: 3 }); await t.do(m, 'warehouse', 'transfer.receive', { id: y.id, received: 3 })
  assert.equal(await row(m, 'S02', w.warehouse, 30), undefined, 'it has just arrived'); assert(await row(m, 'S02', w.store, 30), 'what left does not make the rest new'); t.now += 35 * DAY; assert.equal((await row(m, 'S02', w.warehouse, 30))!.units, 3)
  assert(await row(m, 'S01', w.warehouse, 30)); await sold(m, 'S01', w.store, 1, 10); assert.equal(await row(m, 'S01', w.warehouse, 30), undefined, 'a store sold it')
  // Units that come in make the goods new again. A count that changes nothing on the shelf does not.
  const z = await t.do(m, 'warehouse', 'transfer.send', { lot: w.lot.S02, from: w.warehouse, to: w.store, qty: 1 }); assert(await row(m, 'S02', w.store, 30), 'still on the way'); await t.do(m, 'warehouse', 'transfer.receive', { id: z.id, received: 1 }); assert.equal(await row(m, 'S02', w.store, 30), undefined)
  for (const who of ['finance', 'cashier', 'marketing']) await refuses(t.view(m, who, 'standing'), 'FORBIDDEN'); assert.equal((await t.view(m, 'owner', 'standing', { days: '7' })).days, 60, 'an unknown number of days is 60'); t.now = start
})
test('the store where it does sell is named, and only to who may see that store', async () => {
  const w = t.w.ID, start = t.now; t.now = start + 370 * DAY; assert.equal((await row('ID', 'S03', w.store))!.came, null, 'over a year ago, when its movement may have moved away'); t.now = start + 200 * DAY; assert((await row('ID', 'S03', w.store))!.came > 0); await sold('ID', 'S03', w.second!, 5, 10); await sold('ID', 'S03', w.second!, 2, 100)
  assert.deepEqual((await row('ID', 'S03', w.store))!.better, { location: w.second, store: 'Seminyak', units: 5 })
  w.who.near = await staff(t.env, w.entity, 'id.near', [['manager', w.store]], t.now); assert.equal((await row('ID', 'S03', w.store, 60, 'near'))!.better, null); assert((await list('ID', 60, 'near')).every(r => r.location === w.store)); t.now = start
})
