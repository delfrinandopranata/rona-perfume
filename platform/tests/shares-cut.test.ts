// A marketplace is never offered bottles that were held, recalled, broken, lost or sold elsewhere.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { disagree } from './days.ts'
import { conn, fresh, live, load, t, vendor } from './channel-rig.ts'
import { dispatch, sweep } from '../server/jobs.ts'
import type { Row } from '../server/core.ts'

const w = () => t.w.ID, free = async () => (await t.db.one('SELECT qty FROM free_stock WHERE sku=? AND location=?', w().sku.S01, w().store))?.qty ?? 0
const share = async (slice: string) => (await t.db.one('SELECT target,confirmed FROM allocation WHERE sku=? AND slice=?', w().sku.S01, slice))!
const give = (slice: string, target: number) => t.do('ID', 'channels', 'allocation.set', { sku: w().sku.S01, location: w().store, slice, target, reason: 'Test' })
const waits = () => t.db.all("SELECT * FROM outbox WHERE op='publishAllocation' AND receipt<>'superseded' ORDER BY id")
const lose = (qty: number) => t.do('ID', 'warehouse', 'stock.move', { lot: w().lot.S01, location: w().store, from: 'available', to: 'damaged', qty, reason: 'Shelf fell' })
/** Two shops share what is there: six tenths and three tenths of it. */
async function two() { await fresh(); const a = (await conn('ID', 'shopee-id')).pool, b = (await conn('ID', 'lazada-id')).pool, n = await free(); assert(n >= 10, String(n)); if (n > 10) await lose(n - 10); await give(a, 6); await give(b, 3); return { a, b } }

test('broken bottles lower what the shops offer, each by its part, and somebody is asked to type it in', async () => {
  const { a, b } = await two(); await lose(1); assert.deepEqual([(await share(a)).target, (await share(b)).target], [6, 3], 'there is still enough'); assert.equal((await waits()).length, 2)
  await lose(4); assert.equal(await free(), 5); assert.deepEqual([(await share(a)).target, (await share(b)).target], [3, 1])
  const now = await waits(); assert.deepEqual(now.map(x => [x.state, JSON.parse(x.payload).qty]).sort(), [['manual', 1], ['manual', 3]]); for (const x of now) assert.equal(x.connection, w().conn[JSON.parse(x.payload).slice === a ? 'shopee-id' : 'lazada-id'])
  const task = now.find(x => JSON.parse(x.payload).slice === a)!; await t.do('ID', 'channels', 'outbox.confirm', { id: task.id, observed: 3, evidence: 'Seller centre' }); assert.deepEqual({ ...await share(a) }, { target: 3, confirmed: 3 })
  const said = await t.view('ID', 'channels', 'channeltrail', { id: w().sku.S01 + '/' + a }); const cut = said.items.find((x: Row) => x.op === 'allocation.cut'); assert.deepEqual(JSON.parse(cut.detail), { location: w().store, was: 6, now: 3 })
})
test('a hold and a recall leave nothing to offer, and units kept for a store stay kept', async () => {
  for (const op of ['hold', 'recall']) {
    const { a, b } = await two(); await give('pos', 1)
    await (op === 'hold' ? t.do('ID', 'safety', 'lot.hold', { id: w().lot.S01, reason: 'Smells off' }) : t.do('ID', 'safety', 'recall.open', { lot: w().lot.S01, reason: 'Smells off' })); assert.equal(await free(), 0)
    assert.deepEqual([(await share(a)).target, (await share(b)).target, (await share('pos')).target], [0, 0, 1], op); assert.deepEqual((await waits()).map(x => JSON.parse(x.payload).qty), [0, 0]); assert.deepEqual(await disagree(t, 'ID'), [])
  }
})
test('a count that finds less does the same', async () => {
  const { a, b } = await two(), k = await t.do('ID', 'warehouse', 'count.submit', { location: w().store, lot: w().lot.S01, counted: 3 }); assert.equal((await share(a)).target, 6)
  await t.do('ID', 'manager', 'count.approve', { id: k.id, accept: true, reason: 'Counted twice' }); assert.deepEqual([(await share(a)).target, (await share(b)).target], [2, 1])
})
test('what one shop sells beyond its share is not offered by the other', async () => {
  const { a, b } = await two(); await load('ID', 'lazada-id', ['lazada-id,alpha,BIG,1,I2,8,389000,IDR,,,,1,new,']); assert.equal(await free(), 2); assert.deepEqual([(await share(a)).target, (await share(b)).target], [2, 0])
})
test('a connected shop hears of it by itself, and a stopped one only after its comparison', async () => {
  await fresh(); const v = vendor('lazada', 'alpha', 'ID'); await live('ID', 'lazada-id'); const pool = (await conn('ID', 'lazada-id')).pool; await give(pool, 5); await dispatch(t.env, t.now); assert.equal(v.stock, 5)
  t.now += 1000; await lose(await free() - 2); await dispatch(t.env, t.now); assert.equal(v.stock, 2); assert.deepEqual({ ...await share(pool) }, { target: 2, confirmed: 2 })
  await load('ID', 'lazada-id', ['lazada-id,alpha,Z,1,I2,1,389000,IDR,,,,1,new,']); await load('ID', 'lazada-id', ['lazada-id,alpha,Z,1,I2,2,389000,IDR,,,,2,new,']); t.now += 1000
  await lose(1); await dispatch(t.env, t.now); assert.equal(v.stock, 2); assert.equal((await share(pool)).target, 0); assert((await waits()).some(x => x.state === 'blocked' && x.receipt === 'conflict' && JSON.parse(x.payload).qty === 0))
})
test('goods that reach their last 30 days leave the offer with the next timed run, once', async () => {
  const { a, b } = await two(), run = () => sweep(t.env, t.now, 'NORMAL'); await run(); assert.equal((await share(a)).target, 6)
  await t.db.batch([t.db.q('UPDATE lot SET expiry=? WHERE id=?', Date.now() + 30 * 86400000 - 60000, w().lot.S01)]); assert.equal(await free(), 0); await run(); assert.deepEqual([(await share(a)).target, (await share(b)).target], [0, 0])
  const n = (await waits()).length; await run(); assert.equal((await waits()).length, n)
})
