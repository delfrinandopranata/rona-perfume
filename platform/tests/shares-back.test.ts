// A marketplace that had to offer fewer bottles gets them back once they are for sale again, and somebody is told.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { disagree } from './days.ts'
import { conn, fresh, load, t } from './channel-rig.ts'
import type { Row } from '../server/core.ts'

const w = () => t.w.ID, free = async () => (await t.db.one('SELECT qty FROM free_stock WHERE sku=? AND location=?', w().sku.S01, w().store))?.qty ?? 0
const give = (slice: string, target: number) => t.do('ID', 'channels', 'allocation.set', { sku: w().sku.S01, location: w().store, slice, target, reason: 'Test' })
const load1 = (slice: string, target: number) => t.do('ID', 'channels', 'allocation.load', { location: w().store, slice, reason: 'Back', rows: [{ sku: w().sku.S01, target }] })
const move = (from: string, to: string, qty: number) => ({ lot: w().lot.S01, location: w().store, from, to, qty, reason: 'Looked again' })
const aside = (qty: number) => t.do('ID', 'manager', 'stock.move', move('available', 'quarantine', qty)), back = (qty: number) => t.dual('ID', 'manager', 'safety', 'stock.move', move('quarantine', 'available', qty))
const told = async (who = 'channels') => ((await t.view('ID', who, 'work')).work as Row[]).find(x => x.id === 'sharesback')?.n ?? 0
/** What the page shows of one share: what it is, what it was and whether more can be offered now. */
const see = async (slice: string) => { const a = ((await t.view('ID', 'channels', 'channels')).allocations as Row[]).find(x => x.slice === slice && x.sku === w().sku.S01)!; return [a.target, a.was, a.back] }
async function two() { await fresh(); const a = (await conn('ID', 'shopee-id')).pool, b = (await conn('ID', 'lazada-id')).pool, n = await free(); assert(n >= 10, String(n)); if (n > 10) await t.do('ID', 'manager', 'stock.move', move('available', 'damaged', n - 10)); await give(a, 6); await give(b, 3); return { a, b } }

test('a lot that was on hold comes back, and the shops can have their old shares again', async () => {
  const { a, b } = await two(); assert.equal(await told(), 0); assert.deepEqual(await see(a), [6, null, 0])
  await t.do('ID', 'safety', 'lot.hold', { id: w().lot.S01, reason: 'Smells off' }); assert.deepEqual([await see(a), await see(b)], [[0, 6, 0], [0, 3, 0]]); assert.equal(await told(), 0, 'there is nothing to give yet')
  await t.do('ID', 'safety', 'lot.release', { id: w().lot.S01, reason: 'Tested, fine' }); assert.equal(await free(), 10); assert.equal(await told(), 2); assert.equal(await told('manager'), 2); assert.deepEqual([await see(a), await see(b)], [[0, 6, 1], [0, 3, 1]])
  const rows = (await t.view('ID', 'channels', 'shares', { slice: a, at: w().store })).items.find((r: Row) => r.sku === w().sku.S01); assert.deepEqual([rows.was, rows.most, rows.target], [6, 10, 0])
  await load1(a, 6); assert.equal(await told(), 1); await load1(b, 3); assert.equal(await told(), 0); assert.deepEqual([await see(a), await see(b)], [[6, null, 0], [3, null, 0]]); assert.deepEqual(await disagree(t, 'ID'), [])
})
test('when only some come back the rest is asked for later, and a lower number chosen by a person stays', async () => {
  const { a, b } = await two(); await aside(8); assert.deepEqual([await see(a), await see(b)], [[1, 6, 0], [1, 3, 0]], 'the unit that rounding leaves over is offered too')
  await aside(1); assert.deepEqual([await see(a), await see(b)], [[1, 6, 0], [0, 3, 0]], 'the first number counts, also after a second loss')
  await back(3); assert.equal(await free(), 4); await load1(a, 4); assert.deepEqual(await see(a), [4, 6, 0]); assert.equal(await told(), 0, 'nothing is left to give')
  await back(4); assert.equal(await told(), 2); await load1(b, 1); assert.deepEqual(await see(b), [1, null, 0], 'more was possible, so this is what they want'); assert.equal(await told(), 1); await give(a, 4); assert.equal(await told(), 0)
})
test('what the shop sold meanwhile is not asked for again, and a paused shop waits', async () => {
  const { a } = await two(); await aside(6); assert.deepEqual(await see(a), [3, 6, 0]); await load('ID', 'shopee-id', ['shopee-id,alpha,S-1,1,I1,1,389000,IDR,,,,1,new,']); assert.deepEqual((await see(a)).slice(0, 2), [2, 5])
  await back(6); assert.equal(await told(), 2); const x = await conn('ID', 'shopee-id'); await t.do('ID', 'channels', 'connection.mode', { id: x.id, to: 'paused', reason: 'Holiday' }); assert.equal(await told(), 1); assert.deepEqual(await see(a), [2, 5, 0])
})
test('a share that a person sets to nothing is not asked for', async () => {
  const { a } = await two(); await aside(6); assert.deepEqual(await see(a), [3, 6, 0]); await give(a, 0); assert.deepEqual(await see(a), [0, null, 0]); await back(6); assert.equal(await told(), 1, 'only the other shop')
})
