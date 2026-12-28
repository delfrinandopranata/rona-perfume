// Connections, imports, stock and supervision. Requirements R065 to R070.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { refuses } from './rig.ts'
import { conn, fresh, line, live, load, t, vendor } from './channel-rig.ts'
import { Timeout, transports } from '../server/adapters.ts'
import { dispatch, pull } from '../server/jobs.ts'
import type { Row } from '../server/core.ts'

test('R065 revoking one shop pauses only that shop, and another market or shop cannot authorise it', async () => {
  await t.do('ID', 'channels', 'connection.revoke', { id: t.w.ID.conn['shopee-id'], reason: 'Seller left' })
  assert.equal((await conn('ID', 'shopee-id')).mode, 'paused'); for (const r of ['lazada-id', 'tokopedia-id', 'tiktok-id', 'blibli-id']) assert.equal((await conn('ID', r)).mode, 'fixture'); assert.equal((await conn('MY', 'shopee-my')).mode, 'fixture')
  vendor('lazada', 'other', 'ID'); await refuses(t.do('ID', 'channels', 'connection.test', { id: t.w.ID.conn['lazada-id'] }), 'SHOP_MISMATCH')
  await refuses(t.do('MY', 'channels', 'connection.revoke', { id: t.w.ID.conn['lazada-id'], reason: 'x' }), 'CONNECTION'); await fresh()
})
test('R066 one bad row holds its whole order, and replaying a file moves nothing', async () => {
  const rows = ['shopee-id,alpha,A1,1,I1,1,389000,IDR,,,,1,new,', 'shopee-id,alpha,A1,2,I1,0,389000,IDR,,,,1,new,', 'shopee-id,alpha,A2,1,I1,1,389000,IDR,,,,1,new,'], r = await load('ID', 'shopee-id', rows)
  assert.equal(r.outcomes.accepted, 1); assert.equal(await t.qty(t.w.ID.lot.S01, 'reserved'), 1); const moves = (await t.db.one('SELECT count(*) n FROM movement'))!.n
  assert.equal((await load('ID', 'shopee-id', rows)).repeat, true); await load('ID', 'shopee-id', [rows[2]]); assert.equal((await t.db.one('SELECT count(*) n FROM movement'))!.n, moves); await t.balanced()
})
test('R067 a disconnected shop keeps its exposure and the last unit is never promised twice', async () => {
  await fresh(); const pool = (await conn('ID', 'shopee-id')).pool, set = (slice: string, target: number) => t.do('ID', 'channels', 'allocation.set', { sku: t.w.ID.sku.S01, location: t.w.ID.store, slice, target, reason: 'Test' })
  await set(pool, 10); const ob = (await t.db.one("SELECT id FROM outbox WHERE state='manual'"))!.id; await t.do('ID', 'channels', 'outbox.confirm', { id: ob, observed: 10, evidence: 'Seen in seller centre' })
  await t.do('ID', 'channels', 'connection.revoke', { id: t.w.ID.conn['shopee-id'], reason: 'Lost access' })
  const kept = (await t.db.one('SELECT exposure FROM allocation WHERE slice=?', pool))!.exposure; assert.equal(kept, 10); await refuses(set('web', 15), 'OVER_ALLOCATED'); await set('web', 14); await refuses(set(pool, 0), 'CONNECTION_PAUSED')
})
test('R067 many shares of one shop are saved together or not at all, and each product is written once', async () => {
  await fresh(); const w = t.w.ID, id = w.conn['shopee-id'], slice = (await conn('ID', 'shopee-id')).pool, load = (rows: Row[], who = 'channels') => t.do('ID', who as any, 'allocation.load', { location: w.store, slice, reason: 'Fair', rows }), view = async () => (await t.view('ID', 'channels', 'shares', { slice, at: w.store }))
  for (const k of ['S01', 'S02']) await t.do('ID', 'channels', 'listing.save', { connection: id, item: 'L-' + k, title: k, sku: w.sku[k], volume_ul: 30000 })
  const was = await view(), of = (v: Row, k: string) => v.items.find((x: Row) => x.sku === w.sku[k]), free = of(was, 'S01').free; assert(free > 5); assert.equal(of(was, 'S01').most, free); assert.equal(of(was, 'S01').target, 0)
  // One line too many refuses the whole list.
  await refuses(load([{ sku: w.sku.S02, target: 2 }, { sku: w.sku.S01, target: free + 1 }]), 'OVER_ALLOCATED'); assert.equal((await t.db.one('SELECT count(*) n FROM allocation WHERE slice=?', slice))!.n, 0); assert.equal((await t.db.one('SELECT count(*) n FROM outbox'))!.n, 0)
  await refuses(load([{ sku: w.sku.S01, target: 1 }, { sku: w.sku.S01, target: 2 }]), 'TWICE'); await refuses(load([{ sku: w.sku.P01, target: 1 }]), 'UNMAPPED'); await refuses(load([{ sku: t.w.MY.sku.S01, target: 1 }]), 'SKU'); await refuses(load([{ sku: w.sku.S01, target: 1 }], 'cashier'), 'FORBIDDEN')
  assert.deepEqual(await load([{ sku: w.sku.S01, target: 4 }, { sku: w.sku.S02, target: 2 }]), { set: 2, live: false }); t.now += 1000; await load([{ sku: w.sku.S01, target: 3 }])
  const out = await t.db.all("SELECT state,receipt,payload,connection FROM outbox WHERE op='publishAllocation' ORDER BY at,payload"), open = out.filter(x => x.state === 'manual').map(x => JSON.parse(x.payload)); assert.equal(out.length, 3); assert.equal(out.filter(x => x.receipt === 'superseded').length, 1); assert.deepEqual(open.map(x => x.qty).sort(), [2, 3]); assert(out.every(x => x.connection === id))
  // What another channel holds and the safety stock are no longer on offer here.
  await t.do('ID', 'channels', 'allocation.set', { sku: w.sku.S01, location: w.store, slice: 'web', target: 2, reason: 'Web' }); await t.do('ID', 'owner', 'setting.save', { key: 'safety_units', value: 1, reason: 'Test' }); const now = await view(); assert.equal(of(now, 'S01').most, free - 3); assert.equal(of(now, 'S01').target, 3)
  await refuses(load([{ sku: w.sku.S01, target: free - 2 }]), 'OVER_ALLOCATED'); await load([{ sku: w.sku.S01, target: free - 3 }]); assert.equal((await t.view('MY', 'channels', 'shares', { slice, at: w.store })).items.length, 0); await refuses(t.view('ID', 'cashier', 'shares', { slice, at: w.store }), 'FORBIDDEN')
  // A shop that lets RONA write gets a message for each product, and a paused one refuses the list.
  await t.do('ID', 'channels', 'connection.revoke', { id, reason: 'Lost access' }); await refuses(load([{ sku: w.sku.S01, target: 0 }]), 'CONNECTION_PAUSED'); await t.balanced(); await fresh()
})
test('R068 a timeout reads back before writing again; a stale event cannot reopen a cancelled line', async () => {
  await fresh(); const v = vendor('lazada', 'alpha', 'ID'), id = await live('ID', 'lazada-id'), pool = (await conn('ID', 'lazada-id')).pool
  v.fail = 'after'; await t.do('ID', 'channels', 'allocation.set', { sku: t.w.ID.sku.S01, location: t.w.ID.store, slice: pool, target: 5, reason: 'Test' }); await dispatch(t.env, t.now)
  assert.equal((await t.db.one('SELECT state FROM outbox'))!.state, 'unknown'); assert.equal((await t.db.one('SELECT confirmed FROM allocation WHERE slice=?', pool))!.confirmed, 0)
  v.fail = ''; t.now += 3600000; await dispatch(t.env, t.now); assert.equal((await t.db.one('SELECT state FROM outbox'))!.state, 'confirmed'); assert.equal(v.writes, 1)
  v.orders = [{ ext: 'L9', origin: 'lazada', currency: 'IDR', lines: [line('1', { item: 'I2', revision: 5 })] }]; await pull(t.env, t.now)
  v.orders[0].lines[0] = line('1', { item: 'I2', revision: 6, status: 'cancelled' }); t.now += 16 * 60000; await pull(t.env, t.now)
  v.orders[0].lines[0] = line('1', { item: 'I2', revision: 5 }); t.now += 16 * 60000; await pull(t.env, t.now)
  assert.equal((await t.db.one("SELECT state FROM ext_line WHERE ext_order='L9'"))!.state, 'cancelled'); assert.equal(await t.qty(t.w.ID.lot.S01, 'reserved'), 0)
  const x = (await t.view('ID', 'channels', 'channels')).connections.find((c: Row) => c.id === id); assert.equal(x.coverage, 'known'); assert.equal(x.held, 0); await t.balanced()
})
test('R068 a vendor that does not answer leaves the cursor and says so', async () => {
  const f = transports.lazada!; f.page = async () => { throw new Timeout('x') }; t.now += 16 * 60000; const was = (await conn('ID', 'lazada-id')); await pull(t.env, t.now); const x = await conn('ID', 'lazada-id'); assert.equal(x.cursor, was.cursor); assert.equal(x.last_ok, was.last_ok); assert.match(x.last_error, /unknown/)
})
test('R069 without app credentials live modes are refused by name, files still work, and expiry stops one shop', async () => {
  await fresh(); await assert.rejects(t.do('ID', 'channels', 'connection.authorise', { id: t.w.ID.conn['shopee-id'] }), (e: any) => e.code === 'TRANSPORT_UNAVAILABLE' && /SHOPEE_PARTNER_ID/.test(e.detail.missing))
  assert.equal((await load('ID', 'shopee-id', ['shopee-id,alpha,F1,1,I1,1,389000,IDR,,,,1,new,'])).outcomes.accepted, 1)
  await t.db.batch([t.db.q("UPDATE connection SET grant_state='verified',grant_expires=? WHERE id=?", t.now - 1, t.w.ID.conn['shopee-id'])]); const { sweep } = await import('../server/jobs.ts'); await sweep(t.env, t.now); assert.equal((await conn('ID', 'shopee-id')).mode, 'paused'); assert.equal((await conn('ID', 'lazada-id')).mode, 'fixture')
})
test('R070 a wrong size, a missing size and a locked price all wait for review', async () => {
  const save = (o: Row) => t.do('ID', 'channels', 'listing.save', { connection: t.w.ID.conn['lazada-id'], item: 'X1', title: 'Pagi', sku: t.w.ID.sku.S01, ...o })
  assert.deepEqual((await save({ volume_ul: 50000 })).why, ['VOLUME']); assert.deepEqual((await save({})).why, ['VOLUME_UNKNOWN']); assert.deepEqual((await save({ volume_ul: 30000, locked: true })).why, ['PRICE_LOCKED']); assert.equal((await save({ volume_ul: 30000 })).state, 'mapped')
})
