// Units kept for a sales channel stay where they are. Every list that offers to send stock says so before somebody tries.
import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { open, refuses } from './rig.ts'
import type { Rig } from './rig.ts'
import type { Row } from '../server/core.ts'

let t: Rig
before(async () => { t = await open() }); after(async () => { await t.close() })
const keep = (m: 'ID' | 'MY', sku: string, location: string, target: number) => t.db.batch([t.db.q("INSERT INTO allocation(entity,sku,location,slice,target,confirmed,updated) VALUES(?,?,?,'kept',?,0,?) ON CONFLICT DO UPDATE SET target=excluded.target", t.w[m].entity, sku, location, target, t.now)])

for (const m of ['ID', 'MY'] as const) test(`[R034] ${m}: what may leave a place is known before it is sent`, async () => {
  const w = t.w[m], sku = w.sku.S02!, lot = w.lot.S02!, free = (await t.db.one('SELECT qty FROM free_stock WHERE sku=? AND location=?', sku, w.store))!.qty as number, list = (at = w.store) => t.view(m, 'warehouse', 'lots', { at, n: '1000' }) as Promise<Row>, row = async () => ((await t.view(m, 'warehouse', 'lot', { id: lot })).stock as Row[]).find(s => s.location === w.store && s.bucket === 'available')!
  assert.ok(free > 7); assert.equal((await list()).room[sku], undefined, 'nothing is kept'); assert.equal((await row()).room, undefined); assert.equal((await t.view(m, 'warehouse', 'lots')).room, undefined, 'only for one place')
  await keep(m, sku, w.store, free - 3); assert.equal((await list()).room[sku], 3); assert.equal((await row()).room, 3); assert.equal((await list(w.warehouse)).room[sku], undefined, 'kept in the store, not in the warehouse')
  const send = (qty: number) => t.do(m, 'warehouse', 'transfer.send', { lot, from: w.store, to: w.warehouse, qty }); await refuses(send(4), 'ALLOCATED'); const id = (await send(3)).id; assert.equal((await list()).room[sku], 0); assert.equal((await row()).room, 0); await refuses(send(1), 'ALLOCATED')
  // More kept than there is, after a count came out short: still nothing to send, never less than nothing.
  await keep(m, sku, w.store, free + 5); assert.equal((await list()).room[sku], 0); await keep(m, sku, w.store, free - 3)
  // The warehouse is not asked to fill a store with what it keeps for a channel.
  await t.do(m, 'warehouse', 'transfer.receive', { id, received: 3 }); await keep(m, sku, w.store, 0); await t.do(m, 'owner', 'location.source', { store: w.store, warehouse: w.warehouse })
  await t.do(m, 'warehouse', 'stock.move', { lot, location: w.store, from: 'available', to: 'damaged', qty: free - 7, reason: 'Water' }); for (let i = 0; i < 4; i++) await t.sale(m, sku); const units = async () => (((await t.view(m, 'buyer', 'reorder')).send as Row[]).find(r => r.from === w.warehouse && r.to === w.store)?.lines as Row[] | undefined)?.find(l => l.sku === sku)?.units ?? 0
  const all = await units(); assert.ok(all > 1, 'the store runs short: ' + all); await keep(m, sku, w.warehouse, 2); assert.equal(await units(), Math.min(all, 1)); await keep(m, sku, w.warehouse, 3); assert.equal(await units(), 0)
})
