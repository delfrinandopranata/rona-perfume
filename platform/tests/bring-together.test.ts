// Goods that one store has too much of and another runs short of. They go back to the warehouse first, which alone may supply a store.
import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { open } from './rig.ts'
import { staff } from '../tools/seed.ts'
import type { Rig } from './rig.ts'
import type { Row } from '../server/core.ts'

let t: Rig
before(async () => { t = await open() }); after(async () => { await t.close() })
type M = 'ID' | 'MY'
const back = async (m: M, who = 'buyer') => (await t.view(m, who, 'reorder')).back as Row[]
const line = async (m: M, from: string, sku: string, who?: string) => (await back(m, who)).find(r => r.from === from)?.lines.find((l: Row) => l.sku === sku)?.units ?? 0
const send = async (m: M, from: string, to: string, lot: string, qty: number, arrive = true) => { const x = await t.do(m, 'warehouse', 'transfer.send', { lot, from, to, qty }); if (arrive) await t.do(m, 'warehouse', 'transfer.receive', { id: x.id, received: qty }) }

for (const m of ['ID', 'MY'] as M[]) test(`${m}: what a store can spare is named while another runs short, and never more than that`, async () => {
  const w = t.w[m], sku = w.sku.S02!, lot = w.lot.S02!, row = async (at: string) => ((await t.view(m, 'buyer', 'reorder')).items as Row[]).find(r => r.sku === sku && r.location === at)!
  const other = w.second ?? (await t.do(m, 'owner', 'location.save', { name: 'Second store', kind: 'store', tz: 'Asia/Kuala_Lumpur' })).id as string; await t.do(m, 'owner', 'location.source', { store: other, warehouse: w.warehouse }); await t.do(m, 'owner', 'location.source', { store: w.store, warehouse: w.warehouse })
  // The first store sells, then keeps one unit. Everything else lies in the second one, which sells none.
  for (let i = 0; i < 4; i++) await t.sale(m, sku); const all = (await row(w.store)).free as number, much = all - 1; assert(much > 4, `only ${much}`); await send(m, w.store, w.warehouse, lot, much); assert.equal(await line(m, other, sku), 0, 'the warehouse has it')
  const was = (await row(other))?.free ?? 0; await send(m, w.warehouse, other, lot, much); const r = await row(w.store), want = Math.ceil(r.demand / 28 * 21) - 1; assert(want >= 2); const n = await line(m, other, sku); assert.equal(n, Math.min(want, was + much - 2))
  assert.equal((await row(w.store)).elsewhere, Math.min(n, (await row(w.store)).suggest), 'the suggested order can say so'); assert.equal((await row(other)).elsewhere, 0)
  const way = (await back(m)).find(x => x.from === other)!; assert.equal(way.to, w.warehouse); assert.equal(way.stores.length, 1); assert.equal(way.units, way.lines.reduce((a: number, l: Row) => a + l.units, 0)); assert.equal(await line(m, w.store, sku), 0, 'the short store gives nothing')
  // What another channel may still sell from there stays there.
  const conn = 'bring', keep = was + much - 1; await t.db.batch([t.db.q("INSERT INTO allocation(entity,sku,location,slice,target,confirmed,updated) VALUES(?,?,?,?,?,0,?)", w.entity, sku, other, conn, keep, t.now)]); assert.equal(await line(m, other, sku), 1); await t.db.batch([t.db.q('DELETE FROM allocation WHERE slice=?', conn)])
  // Goods already on their way back are not asked for twice.
  await send(m, other, w.warehouse, lot, 1, false); assert.equal(await line(m, other, sku), n - 1); await t.do(m, 'warehouse', 'transfer.load', { from: other, to: w.warehouse, rows: [{ lot, qty: n - 1 }] }); assert.equal(await line(m, other, sku), 0)
  assert.equal(((await t.view(m, 'buyer', 'reorder')).send as Row[]).find(x => x.to === w.store)?.lines.find((l: Row) => l.sku === sku), undefined, 'not at the warehouse yet')
  const moving = (await t.view(m, 'warehouse', 'lots')).transfers.filter((x: Row) => x.to_loc === w.warehouse && x.state === 'sent') as Row[]; await t.do(m, 'warehouse', 'transfer.take', { location: w.warehouse, ids: moving.map(x => x.id) })
  assert.equal(((await t.view(m, 'buyer', 'reorder')).send as Row[]).find(x => x.to === w.store)!.lines.find((l: Row) => l.sku === sku).units, n, 'now the warehouse sends it on')
})
test('a store keeps eight weeks of its own sales, and only the two ends read the way', async () => {
  const m = 'ID', w = t.w[m], sku = w.sku.S01!, lot = w.lot.S01!, far = w.second!; for (let i = 0; i < 8; i++) await t.sale(m, sku)
  const free = async (at: string) => (await t.db.one('SELECT qty n FROM free_stock WHERE location=? AND sku=?', at, sku))?.n ?? 0; await send(m, w.store, w.warehouse, lot, await free(w.store) - 1); await send(m, w.warehouse, far, lot, await free(w.warehouse)); const has = await free(far), n = await line(m, far, sku); assert(n > 2)
  const sold = async (qty: number) => { const id = 'bt' + qty; await t.db.batch([t.db.q("INSERT INTO orders(id,entity,number,channel,origin,location,fulfil,day,currency,total,state,pay,person,at) VALUES(?,?,?,'pos','pos',?,'counter','2026-12-09','IDR',0,'done','paid','test',?)", id, w.entity, id, far, t.now), t.db.q("INSERT INTO order_line(id,entity,order_id,sku,qty,fulfilled,unit,net,snapshot) VALUES(?,?,?,?,?,?,1,0,'{}')", 'l' + id, w.entity, id, sku, qty, qty)]) }
  const four = Math.floor((has - 1) / 2); await sold(four); assert.equal(await line(m, far, sku), Math.min(n, has - 2 * four)); await sold(four + 1); assert.equal(await line(m, far, sku), 0)
  await t.db.batch([t.db.q("DELETE FROM order_line WHERE id LIKE 'lbt%'")]); assert.equal(await line(m, far, sku), n)
  for (const [who, at] of [['here', w.store], ['there', far], ['depot', w.warehouse]] as const) w.who[who] = await staff(t.env, w.entity, 'bt.' + who, [['warehouse', at]], t.now)
  assert.equal(await line(m, far, sku, 'here'), 0); assert.equal(await line(m, far, sku, 'there'), n); assert.equal(await line(m, far, sku, 'depot'), n)
  await t.do(m, 'owner', 'location.source', { store: w.store, warehouse: w.warehouse, on: false }); assert.equal(await line(m, far, sku), 0, 'nothing could reach the short store')
})
