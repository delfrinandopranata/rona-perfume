// A store or a warehouse that closes, opens again, or is no longer supplied from somewhere.
import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { iso, open, refuses } from './rig.ts'
import type { Rig } from './rig.ts'
import { DAY } from '../server/core.ts'
import type { Row } from '../server/core.ts'
import { staff } from '../tools/seed.ts'
import { Ctx } from '../server/bus.ts'
import * as pub from '../server/public.ts'

let t: Rig, n = 0
before(async () => { t = await open(); for (const m of ['ID', 'MY'] as const) t.w[m].who['manager-all'] = await staff(t.env, t.w[m].entity, m.toLowerCase() + '.manager-all', [['manager']], t.now) }); after(async () => { await t.close() })
type M = 'ID' | 'MY'
const zone = { ID: 'Asia/Jakarta', MY: 'Asia/Kuala_Lumpur' }
const place = async (m: M, kind = 'store') => (await t.do(m, 'owner', 'location.save', { name: 'Place ' + ++n, kind, tz: zone[m] })).id as string
const close = (m: M, id: string, who = 'owner') => t.do(m, who, 'location.close', { id, reason: 'The lease ends' }), state = async (id: string) => (await t.db.one('SELECT state FROM location WHERE id=?', id))!.state
const left = async (m: M, id: string) => Object.fromEntries(((await t.view(m, 'owner', 'closing', { id })).items as Row[]).map(x => [x.what, x.n]))
const link = (m: M, store: string, warehouse: string, on?: boolean) => t.do(m, 'owner', 'location.source', { store, warehouse, ...(on === undefined ? {} : { on }) }), links = async (store: string) => (await t.db.all('SELECT warehouse FROM store_source WHERE store=?', store)).map(x => x.warehouse)

test('R026 a store closes once nothing is left there, leaves the shop and the lists of work, and can open again', async () => {
  for (const m of ['ID', 'MY'] as const) {
    const w = t.w[m], at = await place(m), till = (await t.do(m, 'owner', 'till.save', { location: at, name: 'Till 9' })).id; await link(m, at, w.warehouse)
    const shown = async () => (await pub.build(t.env, m, t.now)).page.stores.some((s: Row) => s.id === at); assert(await shown())
    const lot = (await t.do(m, 'warehouse', 'lot.receive', { location: at, sku: w.sku.S01, code: 'PL-' + ++n, ownership: 'own', unit_cost: 1000, expiry: iso(t.now + 300 * DAY), good: 3, damaged: 0 })).id
    const shift = (await t.do(m, 'manager-all', 'shift.open', { till, float: 0 })).id
    assert.deepEqual(await left(m, at), { stock: 3, till: 1 }); await refuses(close(m, at), 'PLACE_BUSY'); await refuses(close(m, at, 'finance'), 'FORBIDDEN')
    await t.do(m, 'manager-all', 'shift.close', { shift, counted: 0 }); await t.do(m, 'warehouse', 'stock.move', { lot, location: at, from: 'quarantine', to: 'disposed', qty: 3, reason: 'Emptied' })
    const slot = (await t.do(m, 'manager-all', 'slot.save', { location: at, service: 'consultation', starts: t.now + 3 * DAY, langs: '0', operator: w.who['manager-all']!.staff, capacity: 1 })).id, b = (await t.do(m, 'manager-all', 'booking.make', { slot, name: 'Example' })).id
    assert.deepEqual(await left(m, at), { visit: 1 }); await refuses(close(m, at), 'PLACE_BUSY'); await t.db.batch([t.db.q("UPDATE booking SET state='cancelled' WHERE id=?", b)])
    await close(m, at); assert.equal(await state(at), 'closed'); assert(!await shown()); assert.deepEqual(await links(at), []); assert.equal((await t.db.one('SELECT state FROM slot WHERE id=?', slot))!.state, 'withdrawn')
    await refuses(close(m, at), 'LOCATION'); await refuses(t.do(m, 'manager-all', 'shift.open', { till, float: 0 }), 'LOCATION')
    assert(!((await t.view(m, 'manager-all', 'till')).tills as Row[]).some(x => x.id === till)); assert(!((await t.view(m, 'buyer', 'reorder')).items as Row[]).some(x => x.location === at), 'nothing is bought for it')
    await t.do(m, 'owner', 'location.open', { id: at, reason: 'New lease' }); assert.equal(await state(at), 'active'); await refuses(t.do(m, 'owner', 'location.open', { id: at, reason: 'x' }), 'LOCATION'); await close(m, at)
  }
})

test('R026 a warehouse with a shipment under way or an online shop behind it stays open', async () => {
  const m = 'ID', w = t.w[m], from = await place(m, 'warehouse'), code = 'PL-' + ++n, lot = (await t.do(m, 'warehouse', 'lot.receive', { location: from, sku: w.sku.S01, code, ownership: 'own', unit_cost: 1000, expiry: iso(t.now + 300 * DAY), good: 2, damaged: 0 })).id
  await t.approve(m, 'studio', 'safety', 'lotfile', lot, { batch: code, quality: 'pass', retention_sample: 'A', packaging_copy: '1', documents: ['x'] }); await t.do(m, 'safety', 'lot.release', { id: lot, reason: 'Complete' })
  const tr = (await t.do(m, 'warehouse', 'transfer.send', { lot, from, to: w.warehouse, qty: 2 })).id; assert.deepEqual(await left(m, from), { transfer: 1 }); await refuses(close(m, from), 'PLACE_BUSY')
  await t.do(m, 'warehouse', 'transfer.receive', { id: tr, received: 2 }); const c = (await t.do(m, 'owner', 'connection.create', { route: 'shopee-id', shop: 'closing', location: from, owner: 'Ops' })).id
  await t.do(m, 'owner', 'connection.mode', { id: c, to: 'fixture', reason: 'Try' }); assert.deepEqual(await left(m, from), { channel: 1 }); await refuses(close(m, from), 'PLACE_BUSY')
  await t.do(m, 'owner', 'connection.mode', { id: c, to: 'disabled', reason: 'Done' }); await close(m, from); await refuses(t.do(m, 'owner', 'connection.mode', { id: c, to: 'fixture', reason: 'Again' }), 'LOCATION')
})

test('R026 a warehouse link names a store and a warehouse, is saved once, and can end', async () => {
  const m = 'MY', w = t.w[m], at = await place(m); await refuses(link(m, at, w.store), 'PLACE_KIND'); await refuses(link(m, w.warehouse, w.warehouse), 'PLACE_KIND')
  await link(m, at, w.warehouse); await link(m, at, w.warehouse); assert.deepEqual(await links(at), [w.warehouse]); await link(m, at, w.warehouse, false); assert.deepEqual(await links(at), [])
  await refuses(t.do(m, 'warehouse', 'transfer.send', { lot: w.lot.S01, from: w.warehouse, to: at, qty: 1 }), 'SOURCE_NOT_APPROVED')
})

test('R056 money of an old order can still go back after its store closed, and access there can still be changed', async () => {
  const m = 'ID', w = t.w[m], at = await place(m), who = await staff(t.env, w.entity, 'id.closing', [['cashier', at]], t.now)
  const day = async () => new Ctx(t.env, w.who.owner!, t.now).day(at), was = await day(); await close(m, at); assert.equal(await day(), was, 'its business day is still known')
  await t.do(m, 'owner', 'staff.grants', { id: who.staff, grants: ['cashier@' + at, 'cashier@' + w.store], reason: 'Moves' })
  await refuses(t.do(m, 'owner', 'staff.grants', { id: who.staff, grants: ['manager@' + at], reason: 'x' }), 'LOCATION')
  const other = await staff(t.env, w.entity, 'id.closing2', [['cashier', w.store]], t.now); await refuses(t.do(m, 'owner', 'staff.grants', { id: other.staff, grants: ['cashier@' + at], reason: 'x' }), 'LOCATION')
})

test('R026 the last store of a company stays open', async () => {
  const m = 'MY', w = t.w[m]; for (const s of await t.db.all("SELECT id FROM location WHERE entity=? AND kind='store' AND state='active' AND id<>?", w.entity, w.store)) await t.db.batch([t.db.q("UPDATE location SET state='closed' WHERE id=?", s.id)])
  await refuses(close(m, w.store), 'LAST_STORE')
})
