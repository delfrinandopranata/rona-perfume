// Packing, labels, prices, names and returns against a pretend shop. Vendor answers are made up. Requirements R069 to R083.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { refuses } from './rig.ts'
import { conn, fresh, live, load, t, vendor } from './channel-rig.ts'
import { handle } from '../server/index.ts'
import { dispatch, returned, sweep } from '../server/jobs.ts'
import { Timeout, transports } from '../server/adapters.ts'
import type { ExtReturn, Package } from '../server/adapters.ts'
import { Fail, meter } from '../server/core.ts'
import type { Row } from '../server/core.ts'

const all = ['offer', 'price', 'pack', 'label', 'return'], why = { reason: 'Test' }
async function shop(extra = all) {
  await fresh(); vendor('shopee', 'alpha', 'ID'); const c = await live('ID', 'shopee-id', 'limited', 'shopee', extra), f = transports.shopee!
  const v = { pack: { id: 'PK1', state: 'open', tracking: '' } as Package, late: '', arranged: 0, fail: '' as '' | 'refuse' | 'after' | 'already', price: 389000, title: 'Pagi 30 ml', locked: false, writes: 0, labels: 0, returns: [] as ExtReturn[], asked: [] as string[] }
  Object.assign(f, {
    parcel: async () => ({ ...v.pack }), ways: async () => [{ id: 'pickup/1/2', kind: 'pickup', place: 'Jl. Contoh', from: t.now, to: null }],
    arrange: async (_c: string, _b: unknown, way: string) => { if (v.fail === 'refuse') throw new Fail('VENDOR_REFUSED'); if (v.fail === 'already') { v.pack.state = 'arranged'; v.pack.tracking = 'TRK-1'; throw new Fail('VENDOR_REFUSED') } v.arranged++; v.asked.push(way); v.pack.state = 'arranged'; v.pack.tracking = v.late ? '' : 'TRK-1'; if (v.fail === 'after') throw new Timeout('x') },
    label: async () => { v.labels++; return { pdf: 'JVBERi0xLjQ=' } },
    offer: async () => ({ title: v.title, price: v.price, state: 'live', locked: v.locked, category: '9' }), publishPrice: async (_c: string, _i: string, _v: string, n: number) => { v.writes++; v.price = n }, publishTitle: async (_c: string, _i: string, s: string) => { v.writes++; v.title = s },
    returns: async () => ({ returns: v.returns, cursor: 'c2', more: false })
  }); return { c, v }
}
const row = (o: string, l = 1, rev = 1, st = 'new') => `shopee-id,alpha,${o},${l},I1,1,389000,IDR,,,,${rev},${st},`
async function packed(ext = 'P1', lines = 1) {
  await load('ID', 'shopee-id', Array.from({ length: lines }, (_, i) => row(ext, i + 1))); const o = (await t.db.one('SELECT order_id FROM ext_line WHERE ext_order=?', ext))!.order_id as string; await t.pick('ID', o)
  const holds = (await t.db.all('SELECT id FROM hold WHERE order_id=?', o)).map(h => h.id); return { o, holds, id: (await t.do('ID', 'warehouse', 'parcel.pack', { order: o, holds })).id as string }
}
const send = (parcel: string, o: Row = {}) => t.do('ID', 'warehouse', 'shipment.send', { parcel, step: 'arrange', way: 'pickup/1/2', ...o }), par = async (id: string) => (await t.db.one('SELECT * FROM parcel WHERE id=?', id))!, box = async (op: string) => (await t.db.all('SELECT * FROM outbox WHERE op=? ORDER BY at DESC', op))[0]

test('R069 nothing can be packed, labelled, priced or read back until its own right is approved', async () => {
  const { c, v } = await shop([]), p = await packed(); await refuses(send(p.id), 'OPERATION_NOT_GRANTED'); await refuses(t.do('ID', 'warehouse', 'shipment.label', { parcel: p.id }), 'OPERATION_NOT_GRANTED'); await refuses(t.do('ID', 'channels', 'offer.check', { connection: c, item: 'I1' }), 'OPERATION_NOT_GRANTED')
  const s = await t.view('ID', 'warehouse', 'shipment', { parcel: p.id }); assert.deepEqual([s.allowed, s.label, s.package], [false, false, null]); assert.equal(await returned(t.env, t.now), 0)
  const r = await t.dual('ID', 'channels', 'owner', 'offer.send', { connection: c, item: 'I1', what: 'price', price: 400000, ...why }); assert.equal(r.state, 'manual'); await dispatch(t.env, t.now); assert.deepEqual([v.writes, v.arranged], [0, 0])
})
test('R072 and R075 packing: the shop is read first, arranged once, and a late tracking number is picked up', async () => {
  const { v } = await shop(), p = await packed(); v.late = 'yes'; const s = await t.view('ID', 'warehouse', 'shipment', { parcel: p.id }); assert.equal(s.ways[0].id, 'pickup/1/2'); const from = meter.calls; await send(p.id); await dispatch(t.env, t.now); assert(meter.calls - from < 40, String(meter.calls - from)); await refuses(send(p.id), 'ALREADY_SENT')
  assert.deepEqual([(await par(p.id)).state, (await box('arrange')).state, (await box('arrange')).receipt], ['label_unknown', 'confirmed', 'NO_TRACKING_YET']); await refuses(send(p.id), 'ALREADY_SENT')
  v.pack.tracking = 'TRK-9'; await t.do('ID', 'warehouse', 'shipment.check', { parcel: p.id }); const x = await par(p.id); assert.deepEqual([x.state, x.tracking, x.ext_package, v.arranged], ['labelled', 'TRK-9', 'PK1', 1]); assert.equal(await t.qty(t.w.ID.lot.S01, 'sold'), 0)
})
test('R068 and R072 a lost answer is read back and never sent twice; a refusal waits for a person', async () => {
  const { v } = await shop(), p = await packed(); v.fail = 'after'; await send(p.id); await dispatch(t.env, t.now); assert.deepEqual([(await box('arrange')).state, (await par(p.id)).state], ['unknown', 'label_unknown'])
  v.fail = ''; t.now += 3600000; await dispatch(t.env, t.now); assert.deepEqual([(await box('arrange')).state, (await par(p.id)).state, v.arranged], ['confirmed', 'labelled', 1])
  const b = await shop(), q = await packed(); b.v.fail = 'refuse'; await send(q.id); await dispatch(t.env, t.now); assert.deepEqual([(await box('arrange')).state, (await box('arrange')).receipt, (await par(q.id)).state], ['blocked', 'VENDOR_REFUSED', 'packed'])
  b.v.fail = 'already'; await send(q.id, { way: 'pickup/1/3' }); await dispatch(t.env, t.now); assert.deepEqual([(await box('arrange')).state, (await par(q.id)).state, b.v.arranged], ['confirmed', 'labelled', 0])
})
test('R075 and R083 a cancelled order, a cancelled package and an unclear package are not arranged', async () => {
  const { v } = await shop(), p = await packed('P1', 2); await send(p.id); await t.db.batch([t.db.q("UPDATE ext_line SET state='cancelled' WHERE ext_line='1'")]); await dispatch(t.env, t.now); assert.deepEqual([(await box('arrange')).receipt, v.arranged], ['SOURCE_CANCELLED', 0]); await refuses(send(p.id), 'SOURCE_CANCELLED'); await refuses(t.do('ID', 'warehouse', 'shipment.label', { parcel: p.id }), 'SOURCE_CANCELLED')
  await t.db.batch([t.db.q("UPDATE ext_line SET state='accepted'")]); for (const [state, code] of [['cancelled', 'SOURCE_CANCELLED'], ['unknown', 'PACKAGE_REVIEW']] as const) { v.pack.state = state; await send(p.id); await dispatch(t.env, t.now); assert.equal((await box('arrange')).receipt, code); assert.equal(v.arranged, 0) }
  await t.do('ID', 'warehouse', 'parcel.update', { id: p.id, to: 'cancelled', evidence: 'Unpacked' }); await refuses(send(p.id), 'NOT_MARKETPLACE')
})
test('R068 a right taken away between the request and the send stops it', async () => {
  const { c, v } = await shop(), p = await packed(); await send(p.id); await t.do('ID', 'channels', 'connection.mode', { id: c, to: 'paused', ...why }); await dispatch(t.env, t.now); assert.deepEqual([(await box('arrange')).state, v.arranged], ['blocked', 0])
})
test('R072 two senders at once arrange one package', async () => {
  const { v } = await shop(), p = await packed(); await send(p.id); await Promise.all([dispatch(t.env, t.now), dispatch(t.env, t.now)]); assert.equal(v.arranged, 1); const q = await Promise.allSettled([send(p.id), send(p.id)]); assert(q.every(x => x.status === 'rejected'))
})
test('R075 the label reaches the packer once per request and is stored nowhere', async () => {
  const { v } = await shop(), p = await packed(); await send(p.id); await dispatch(t.env, t.now); const { createHash } = await import('node:crypto')
  const cookie = 'a'.repeat(64), who = t.w.ID.who.warehouse; await t.db.batch([t.db.q('INSERT INTO session(hash,staff,created,expires,step_up,revoked,seen) VALUES(?1,?2,?3,?4,0,0,?3)', createHash('sha256').update(cookie).digest('hex'), who.staff, t.now, t.now + 9e6)])
  const ask = (key: string) => handle(new Request('https://rona.test/api/v1/staff/do/shipment.label', { method: 'POST', body: JSON.stringify({ parcel: p.id }), headers: { 'content-type': 'application/json', 'x-rona': '1', origin: 'https://rona.test', cookie: '__Host-rona=' + cookie, 'idempotency-key': key } }), t.env, t.now)
  // The free plan allows 50 database calls in one request.
  const from = meter.calls, r = await (await ask('label-key-0001')).json() as Row; assert.equal(r.pdf, 'JVBERi0xLjQ='); assert(meter.calls - from < 30, String(meter.calls - from)); await refuses(ask('label-key-0001'), 'ASK_AGAIN'); assert.equal(v.labels, 1); await ask('label-key-0002'); assert.equal(v.labels, 2)
  assert(!JSON.stringify([await t.db.all('SELECT * FROM idem'), await t.db.all('SELECT * FROM audit'), await t.db.all('SELECT * FROM parcel')]).includes('JVBERi')); assert.equal((await t.db.one("SELECT count(*) n FROM audit WHERE op='shipment.label'"))!.n, 2)
})
test('R073 people outside the packing roles and the other country see and change nothing', async () => {
  await shop(); const p = await packed(); await refuses(t.do('ID', 'cashier', 'shipment.send', { parcel: p.id, step: 'arrange', way: 'x' }), 'FORBIDDEN'); await refuses(t.do('MY', 'warehouse', 'shipment.send', { parcel: p.id, step: 'arrange', way: 'x' }), 'PARCEL'); await refuses(t.view('MY', 'warehouse', 'shipment', { parcel: p.id }), 'PARCEL'); await refuses(t.view('ID', 'channels', 'shipment', { parcel: p.id }), 'FORBIDDEN')
})
test('R070 and R074 a price needs a second person, is read back, and stays away from a promotion', async () => {
  const { c, v } = await shop(), set = (o: Row) => t.dual('ID', 'channels', 'owner', 'offer.send', { connection: c, item: 'I1', ...why, ...o }), g = async () => (await t.db.one("SELECT * FROM listing WHERE connection=? AND item='I1'", c))!
  await set({ what: 'price', price: 410000 }); await dispatch(t.env, t.now); assert.deepEqual([v.price, (await g()).price, (await box('price')).state], [410000, 410000, 'confirmed'])
  v.locked = true; t.now += 1000; await set({ what: 'price', price: 420000 }); await dispatch(t.env, t.now); assert.deepEqual([v.price, (await box('price')).receipt], [410000, 'PRICE_LOCKED']); await t.do('ID', 'channels', 'offer.check', { connection: c, item: 'I1' }); assert.equal((await g()).locked, 1); await refuses(set({ what: 'price', price: 430000 }), 'PRICE_LOCKED')
  await refuses(set({ what: 'title', title: 'Pagi tahan 12 jam' }), 'CLAIM_REFUSED'); await set({ what: 'title', title: 'Rona Pagi 30 ml' }); await dispatch(t.env, t.now); assert.deepEqual([v.title, (await g()).title, (await box('title')).receipt], ['Rona Pagi 30 ml', 'Rona Pagi 30 ml', 'sent for review'])
})
test('R074 an older price or quantity never overwrites a newer one', async () => {
  const { c, v } = await shop(), f = transports.shopee!, price = (n: number) => t.dual('ID', 'channels', 'owner', 'offer.send', { connection: c, item: 'I1', what: 'price', price: n, ...why }), put = f.publishPrice!
  f.publishPrice = async () => { throw new Timeout('x') }; await price(400000); await dispatch(t.env, t.now); f.publishPrice = put; t.now += 1000; await price(405000); await dispatch(t.env, t.now); await t.do('ID', 'channels', 'connection.retry', { id: c, ...why }); t.now += 7200000; await dispatch(t.env, t.now); assert.equal(v.price, 405000)
  const pool = (await conn('ID', 'shopee-id')).pool, set = (n: number) => t.do('ID', 'channels', 'allocation.set', { sku: t.w.ID.sku.S01, location: t.w.ID.store, slice: pool, target: n, ...why }), write = f.publishAllocation; let shown = 0; f.readAllocation = async () => shown
  f.publishAllocation = async () => { throw new Timeout('x') }; await set(6); await dispatch(t.env, t.now); f.publishAllocation = async (...a) => { shown = a[3]; return { receipt: '' } }; t.now += 1000; await set(4); await dispatch(t.env, t.now); assert.equal(shown, 4); t.now += 7200000; await dispatch(t.env, t.now); assert.equal(shown, 4); void write
})
test('R068 and R072 returns: read once, no buyer details, opened by a person, and never twice', async () => {
  const { v } = await shop(), p = await packed(), r = (o: Partial<ExtReturn> = {}): ExtReturn => ({ ext: 'R1', order: 'P1', status: 'REQUESTED', ended: false, goods: true, at: t.now, lines: [{ line: '', item: 'I1', variation: '', units: 1 }], ...o }); v.returns = [r()]
  await sweep(t.env, t.now); assert.equal(await returned(t.env, t.now), 0); const list = async () => (await t.view('ID', 'channels', 'channels')).shopreturns as Row[], one = (await list())[0]; assert.equal(one.status, 'REQUESTED')
  await refuses(t.do('ID', 'care', 'shopreturn.open', { id: one.id, ...why }), 'RETURN_CEILING'); await t.do('ID', 'warehouse', 'parcel.update', { id: p.id, to: 'labelled', tracking: 'T1', evidence: 'x' }); await t.do('ID', 'warehouse', 'parcel.update', { id: p.id, to: 'accepted', evidence: 'x' })
  await t.do('ID', 'care', 'shopreturn.open', { id: one.id, ...why }); await refuses(t.do('ID', 'care', 'shopreturn.open', { id: one.id, ...why }), 'RETURN'); assert.equal((await t.db.one('SELECT count(*) n FROM rma'))!.n, 1); assert.equal((await list()).length, 0)
  t.now += 1800000; await returned(t.env, t.now); assert.equal((await list()).length, 0); v.returns = [r({ status: 'CANCELLED', ended: true }), r({ ext: 'R2', goods: false })]; t.now += 1800000; await returned(t.env, t.now); const now = await list(); assert.deepEqual(now.map(x => [x.ext, x.ended]).sort(), [['R1', true], ['R2', false]])
  await refuses(t.do('ID', 'care', 'shopreturn.open', { id: now.find(x => x.ext === 'R2')!.id, ...why }), 'NO_GOODS'); for (const x of now) await t.do('ID', 'care', 'shopreturn.close', { id: x.id, ...why }); assert.equal((await list()).length, 0); await t.balanced()
})
