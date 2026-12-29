// Which stores the warehouse should send goods to, before anything new is bought.
import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { open } from './rig.ts'
import { staff } from '../tools/seed.ts'
import type { Rig } from './rig.ts'
import type { Row } from '../server/core.ts'

let t: Rig
before(async () => { t = await open() }); after(async () => { await t.close() })
type M = 'ID' | 'MY'
const look = (m: M, who = 'buyer') => t.view(m, who, 'reorder') as Promise<Row>, ways = async (m: M, who?: string) => (await look(m, who)).send as Row[]
const move = async (m: M, from: string, to: string, qty: number, arrive = true) => { const x = await t.do(m, 'warehouse', 'transfer.send', { lot: t.w[m].lot.S02, from, to, qty }); if (arrive) await t.do(m, 'warehouse', 'transfer.receive', { id: x.id, received: qty }); return x.id as string }

for (const m of ['ID', 'MY'] as M[]) test(`${m}: a store that runs short of what the warehouse has is named, until the goods are on their way`, async () => {
  const w = t.w[m], sku = w.sku.S02, row = async () => ((await look(m)).items as Row[]).find(r => r.sku === sku && r.location === w.store)!, line = async (who?: string) => (await ways(m, who)).find(r => r.from === w.warehouse && r.to === w.store)?.lines.find((l: Row) => l.sku === sku)?.units ?? 0
  await t.do(m, 'owner', 'location.source', { store: w.store, warehouse: w.warehouse }); assert.equal(await line(), 0, 'the warehouse is empty')
  const all = (await row()).free as number; await move(m, w.store, w.warehouse, all - 6); assert.equal(await line(), Math.max(0, Math.ceil((await row()).demand / 28 * 21) - 6))
  for (let i = 0; i < 5; i++) await t.sale(m, sku); const r = await row(), want = Math.ceil(r.demand / 28 * 21) - r.free; assert.equal(r.free, 1); assert(want > 0 && want <= all - 6)
  assert.equal(await line(), want); assert.equal(r.suggest, 0, 'nothing is bought while the warehouse has it'); assert.equal((await ways(m)).find(x => x.to === w.store)!.units, (await ways(m)).find(x => x.to === w.store)!.lines.reduce((a: number, l: Row) => a + l.units, 0))
  const id = await move(m, w.warehouse, w.store, want, false); assert.equal(await line(), 0, 'on the way counts'); await t.do(m, 'warehouse', 'transfer.receive', { id, received: want }); assert.equal(await line(), 0)
  await t.do(m, 'warehouse', 'stock.move', { lot: w.lot.S02, location: w.store, from: 'available', to: 'damaged', qty: want, reason: 'Water' }); assert.equal(await line(), Math.min(want, all - 6 - want), 'never more than the warehouse has')
  await t.do(m, 'owner', 'location.source', { store: w.store, warehouse: w.warehouse, on: false }); assert.equal(await line(), 0, 'a warehouse that does not supply the store sends nothing')
  const other = t.w[m === 'ID' ? 'MY' : 'ID']; assert((await ways(m)).every(x => ![other.store, other.warehouse].includes(x.to) && ![other.store, other.warehouse].includes(x.from)))
})
test('someone of another store does not read it', async () => {
  const w = t.w.ID; for (const [who, at] of [['far', w.second!], ['depot', w.warehouse]] as const) w.who[who] = await staff(t.env, w.entity, 'id.' + who, [['warehouse', at]], t.now)
  await t.do('ID', 'owner', 'location.source', { store: w.store, warehouse: w.warehouse }); assert((await ways('ID')).some(x => x.to === w.store)); assert((await ways('ID', 'far')).every(x => x.to === w.second))
  assert((await ways('ID', 'depot')).some(x => x.to === w.store && x.units), 'whoever keeps the warehouse sees which stores to fill')
})
