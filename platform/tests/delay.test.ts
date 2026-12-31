// The store moves the day it promised for an order. The customer reads it, and the store sees which promises have passed.
import test, { afterEach, beforeEach } from 'node:test'
import assert from 'node:assert/strict'
import { iso, open, refuses } from './rig.ts'
import type { Rig } from './rig.ts'
import * as pub from '../server/public.ts'
import { come } from '../server/coming.ts'
import { causes } from '../server/delay.ts'
import { localDay } from '../server/core.ts'
import type { Row } from '../server/core.ts'

let t: Rig; const DAY = 86400000
beforeEach(async () => { t = await open() }); afterEach(() => t.close())
for (const m of ['ID', 'MY'] as const) test(`${m}: the store moves the day of an order and the customer reads the new one, until it is ready`, async () => {
  const tz = m === 'ID' ? 'Asia/Jakarta' : 'Asia/Kuala_Lumpur', on = (n: number) => localDay(tz, t.now + n * DAY), w = await t.web(m, [{ sku: t.w[m].sku.S01!, qty: 1 }]), move = (day: string, cause = 'stock', who = 'manager') => t.do(m, who, 'order.delay', { order: w.o.id, day, cause }), seen = () => pub.lookup(t.env, { secret: w.secret }, '1', t.now) as Promise<Row>, staff = async () => { const o = await t.view(m, 'warehouse', 'order', { id: w.o.id }); return [o.gift.promise, o.delay] }
  await refuses(move(on(5)), 'UNPAID'); await t.pay(m, w.o.id, w.q.total); const first = (await seen()).promise as string; assert.equal((await seen()).delay, null); assert.deepEqual(await staff(), [first, null])
  await refuses(move(on(5), 'stock', 'cashier'), 'FORBIDDEN'); await refuses(move(on(-1)), 'NEW_DAY'); await refuses(move(on(61)), 'NEW_DAY'); await refuses(move(first), 'NEW_DAY'); await refuses(move(on(5), 'because'), 'INPUT'); await refuses(t.do(m === 'ID' ? 'MY' : 'ID', 'manager', 'order.delay', { order: w.o.id, day: on(5), cause: 'stock' }), 'ORDER')
  // They wanted to come before the new day, so they choose again, from the new day on.
  await come(t.env, { secret: w.secret, day: (await seen()).coming.days[0].day }, '1.2.3.7', t.now); await move(on(5)); let o = await seen(); assert.equal(o.promise, on(5)); assert.deepEqual(o.delay, { at: t.now, was: first, cause: 'stock' }); assert.equal(o.coming.day, null); assert(o.coming.days.every((d: Row) => d.day >= on(5))); assert.deepEqual(await staff(), [on(5), { at: t.now, was: first, cause: 'stock' }])
  // Whoever comes later than that keeps their day.
  const later = o.coming.days.at(-1).day; await come(t.env, { secret: w.secret, day: later }, '1.2.3.7', t.now); await move(on(6), 'label', 'warehouse'); o = await seen(); assert.deepEqual([o.promise, o.delay.was, o.delay.cause, o.coming.day], [on(6), on(5), 'label', later])
  await t.pick(m, w.o.id); await refuses(move(on(9)), 'ORDER_READY')
})
test('a store sees which promised days have passed, and a new day settles it', async () => {
  const w = await t.web('ID', [{ sku: t.w.ID.sku.S01!, qty: 1 }]), job = async (who = 'manager') => (await t.view('ID', who, 'work')).work.find((x: Row) => x.id === 'newday')?.n ?? 0, past = async () => (await t.view('ID', 'manager', 'dispatch')).orders.find((x: Row) => x.id === w.o.id)?.past, was = await job(); await t.pay('ID', w.o.id, w.q.total)
  assert.equal(await job(), was); assert.equal(await past(), false); t.now += 6 * DAY; assert.equal(await job(), was + 1); assert.equal(await job('warehouse'), was + 1); assert.equal(await job('cashier'), 0); assert.equal(await past(), true)
  await t.do('ID', 'manager', 'order.delay', { order: w.o.id, day: localDay('Asia/Jakarta', t.now + 2 * DAY), cause: 'other' }); assert.equal(await job(), was); assert.equal(await past(), false)
})
test('a collection is never moved to a day on which the store is closed', async () => {
  const w = await t.web('ID', [{ sku: t.w.ID.sku.S01!, qty: 1 }]); await t.pay('ID', w.o.id, w.q.total); const loc = (await t.db.one('SELECT location FROM orders WHERE id=?', w.o.id))!.location, day = localDay('Asia/Jakarta', t.now + 5 * DAY), move = (d = day) => t.do('ID', 'manager', 'order.delay', { order: w.o.id, day: d, cause: 'closed' })
  const by = (await t.db.one('SELECT id FROM staff WHERE entity=? LIMIT 1', t.w.ID.entity))!.id; await t.db.batch([t.db.q('DELETE FROM open_hours WHERE location=?', loc), ...[0, 1, 2, 3, 4, 5, 6].map(d => t.db.q("INSERT INTO open_hours(entity,location,day,begins,until,staff,at) VALUES(?,?,?,'10:00','22:00',?,1)", t.w.ID.entity, loc, String(d), by)), t.db.q("INSERT INTO open_hours(entity,location,day,staff,at) VALUES(?,?,?,?,1)", t.w.ID.entity, loc, day, by)])
  await refuses(move(), 'NEW_DAY_SHUT'); await move(localDay('Asia/Jakarta', t.now + 6 * DAY))
})
test('a delivery can be moved until the courier has it', async () => {
  const lane = await t.approve('ID', 'warehouse', 'safety', 'lane', 'own-road', { carrier: 'Example', service: 'Road', direction: 'outward', mode: 'road', from: 'Store', to: 'Example town', max_ml: 100, max_units: 9, fee: 1800, classification: 'Fictional', contract: 'EXAMPLE', accepted: true, promise_days: 3, expires: iso(t.now + 200 * DAY) }), w = await t.web('ID', [{ sku: t.w.ID.sku.S01!, qty: 1 }], { fulfil: 'delivery', lane }, { name: 'Sri', address: 'Example lane 9, Jakarta 10000' }), move = (n: number) => t.do('ID', 'manager', 'order.delay', { order: w.o.id, day: localDay('Asia/Jakarta', t.now + n * DAY), cause: 'courier' })
  await t.pay('ID', w.o.id, w.q.total); await move(5); await t.pick('ID', w.o.id); await move(6); const holds = (await t.db.all('SELECT id FROM hold WHERE order_id=?', w.o.id)).map(h => h.id), p = await t.do('ID', 'warehouse', 'parcel.pack', { documents: 'Example form', order: w.o.id, holds, lane }); await move(7)
  await t.do('ID', 'warehouse', 'parcel.update', { id: p.id, to: 'labelled', tracking: 'T1', evidence: 'Label' }); await t.do('ID', 'warehouse', 'parcel.update', { id: p.id, to: 'accepted', evidence: 'Receipt' }); await refuses(move(8), 'ORDER_STATE')
})
test('every reason has words for the customer in three languages', async () => { const { copy } = await import('../web/src/shop/copy.ts'); for (const c of causes) assert.equal((copy as Record<string, string[]>)['nd_' + c]?.length, 3, c) })
