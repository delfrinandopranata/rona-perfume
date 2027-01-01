// A bottle that turns out damaged while an order is picked: it is set aside, a good one takes its place, and the rest of the line stays as it is.
import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { open, refuses } from './rig.ts'
import type { Rig } from './rig.ts'
import type { Row } from '../server/core.ts'

let t: Rig
before(async () => { t = await open() }); after(async () => { await t.close() })
type M = 'ID' | 'MY'
const holds = (o: string) => t.db.all("SELECT id,lot,qty,state FROM hold WHERE order_id=? ORDER BY qty DESC,id", o), stock = async (lot: string) => Object.fromEntries(await Promise.all(['available', 'reserved', 'picked', 'damaged'].map(async b => [b, await t.qty(lot, b)])))
/** A paid order of three bottles from one lot. */
async function three(m: M, sku = 'S01') { const { o, q } = await t.web(m, [{ sku: t.w[m].sku[sku]!, qty: 3 }]); await t.pay(m, o.id, q.total); return { id: o.id as string, hold: (await holds(o.id))[0]! } }
/** A second released lot of a product in the store. */
async function second(m: M, sku: string, code: string, qty: number) {
  const w = t.w[m], { id } = await t.do(m, 'warehouse', 'lot.receive', { location: w.store, sku: w.sku[sku], code, ownership: 'own', unit_cost: 1000, expiry: '2031-12-31', good: qty, damaged: 0 }); await t.db.batch([t.db.q("UPDATE lot SET state='released' WHERE id=?", id), t.db.q("UPDATE stock SET bucket='available' WHERE lot=? AND bucket='quarantine'", id)]); return id as string
}

for (const m of ['ID', 'MY'] as const) test(`R058 ${m}: a damaged bottle is set aside and one from the same lot takes its place`, async () => {
  const x = await three(m), lot = x.hold.lot, was = await stock(lot), swap = (more: Row, who = 'warehouse') => t.do(m, who, 'pick.swap', { hold: x.hold.id, lot, qty: 1, damaged: true, reason: 'Leaks', ...more })
  await refuses(swap({ qty: 4 }), 'QUANTITY'); await refuses(swap({}, 'cashier'), 'FORBIDDEN'); await swap({}); assert.deepEqual(await stock(lot), { ...was, available: was.available! - 1, damaged: was.damaged! + 1 }); assert.deepEqual(await holds(x.id), [x.hold])
  // Found only after picking: every unit of the lot is looked at again, and the order is not ready until then.
  await t.pick(m, x.id); const code = () => t.db.one('SELECT hash FROM pickup WHERE order_id=?', x.id); assert(await code()); await swap({}); assert.deepEqual(await stock(lot), { ...was, available: was.available! - 2, damaged: was.damaged! + 2 }); assert.deepEqual([(await t.db.one('SELECT ready_at FROM orders WHERE id=?', x.id))!.ready_at, await code()], [null, null])
  await t.pick(m, x.id); assert(await code()); await t.balanced()
})

for (const m of ['ID', 'MY'] as const) test(`R058 ${m}: another lot replaces only the units it has to`, async () => {
  const x = await three(m, 'S03'), b = await second(m, 'S03', 'SPLIT-' + m, 2), lot = x.hold.lot; await t.pick(m, x.id); const was = await stock(lot)
  await refuses(t.do(m, 'warehouse', 'pick.swap', { hold: x.hold.id, lot: b, reason: 'Scratched' }), 'STOCK')
  await t.do(m, 'warehouse', 'pick.swap', { hold: x.hold.id, lot: b, qty: 1, damaged: true, reason: 'Broken' }); assert.deepEqual(await stock(lot), { ...was, picked: was.picked! - 1, damaged: was.damaged! + 1 })
  const [kept, fresh] = await holds(x.id) as [Row, Row]; assert.deepEqual([kept.lot, kept.qty, kept.state, fresh.lot, fresh.qty, fresh.state], [lot, 2, 'picked', b, 1, 'held']); await refuses(t.do(m, 'manager', 'order.collect', { order: x.id, exception: 'x' }), 'PICKUP_CODE')
  await t.pick(m, x.id); await t.do(m, 'manager', 'order.collect', { order: x.id, exception: 'Phone broken' }); assert.equal((await t.db.one('SELECT state FROM orders WHERE id=?', x.id))!.state, 'done'); await t.balanced()
})

test('R058 a swap without damage puts the units back on sale, as before', async () => {
  const x = await three('ID'), b = await second('ID', 'S01', 'WHOLE', 5), was = await stock(x.hold.lot); await t.do('ID', 'warehouse', 'pick.swap', { hold: x.hold.id, lot: b, reason: 'Older first' })
  assert.deepEqual(await stock(x.hold.lot), { ...was, available: was.available! + 3, reserved: was.reserved! - 3 }); assert.deepEqual((await holds(x.id)).map(h => [h.id, h.lot, h.qty]), [[x.hold.id, b, 3]]); await t.balanced()
})
