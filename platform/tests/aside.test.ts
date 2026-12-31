// Every unit that is not for sale stands on one list, with the reason and the day it got there.
import test, { afterEach, beforeEach } from 'node:test'
import assert from 'node:assert/strict'
import { open, refuses } from './rig.ts'
import { staff } from '../tools/seed.ts'
import type { Rig } from './rig.ts'
import { DAY } from '../server/core.ts'

let t: Rig; beforeEach(async () => { t = await open() }); afterEach(async () => { await t.close() })
type M = 'ID' | 'MY'
const see = (m: M, who = 'owner') => t.view(m, who, 'aside'), blocked = async (m: M, who = 'owner') => (await t.view(m, who, 'console')).stock.blocked ?? 0
const row = async (m: M, lot: string, bucket: string, who = 'owner') => (await see(m, who)).items.find((r: any) => r.lot === lot && r.bucket === bucket && r.location === t.w[m].store)

for (const m of ['ID', 'MY'] as const) test(`R036 R089 ${m}: each unit on hold is listed with what it waits for, and the list adds up to the number on the start page`, async () => {
  const w = t.w[m], lot = w.lot.S01!, start = t.now, same = async () => { const x = await see(m); assert.equal(x.units, await blocked(m)); assert.equal(x.items.reduce((a: number, r: any) => a + r.qty, 0), x.units); assert.equal(x.groups.reduce((a: number, r: any) => a + r.units, 0), x.units) }
  await same(); assert.equal(await row(m, lot, 'damaged'), undefined)
  await t.do(m, 'warehouse', 'stock.move', { lot, location: w.store, from: 'available', to: 'damaged', qty: 2, reason: 'Dropped' }); t.now += 5000
  const unit = (await t.db.one('SELECT unit_cost FROM lot WHERE id=?', lot))!.unit_cost, d = await row(m, lot, 'damaged'); assert.deepEqual([d.qty, d.next, d.since, d.value], [2, 'away', start, 2 * unit])
  // A count finds one unit fewer: it is missing until somebody finds it or writes it off.
  const book = (await t.db.one("SELECT qty FROM stock WHERE lot=? AND location=? AND bucket='available'", lot, w.store))!.qty, k = await t.do(m, 'warehouse', 'count.submit', { location: w.store, lot, counted: book - 1 }); await t.do(m, 'manager', 'count.approve', { id: k.id, accept: true, reason: 'Counted twice' }); assert.equal((await row(m, lot, 'exception')).next, 'find')
  const s = await t.sale(m, w.sku.S02!), line = (await t.db.one('SELECT id FROM order_line WHERE order_id=?', s.id))!.id, from = (await t.db.one('SELECT lot FROM hold WHERE order_id=?', s.id))!.lot, q = await t.do(m, 'cashier', 'rma.open', { order: s.id, line, qty: 1, reason: 'Broken cap', seal: 'opened' }); await t.do(m, 'warehouse', 'rma.receive', { id: q.id, lot: from, location: w.store, seal: 'opened' }); assert.equal((await row(m, from, 'quarantine')).next, 'return')
  await same()
  await t.do(m, 'safety', 'lot.hold', { id: lot, reason: 'Label' }); const x = (await see(m)).items.filter((r: any) => r.lot === lot && r.location === w.store); assert.ok(x.some((r: any) => r.next === 'held')); await same()
  await t.do(m, 'safety', 'recall.open', { lot: from, reason: 'Leak' }); assert.equal((await row(m, from, 'recall')).next, 'recall'); await same()
  await t.db.batch([t.db.q('UPDATE lot SET expiry=? WHERE id=?', t.now + 9 * DAY, w.lot.P01!)]); if ((await t.db.one("SELECT sum(qty) n FROM stock WHERE lot=? AND bucket='available'", w.lot.P01!))!.n) assert.ok((await see(m)).items.some((r: any) => r.lot === w.lot.P01 && r.next === 'late')); await same()
})
test('R006 the warehouse reads no cost, a till does not open the list, and a manager sees only the own store', async () => {
  const w = t.w.ID; await t.do('ID', 'warehouse', 'stock.move', { lot: w.lot.S01!, location: w.store, from: 'available', to: 'damaged', qty: 1, reason: 'Dropped' })
  const plain = await see('ID', 'warehouse'); assert.ok(plain.items.length); assert.ok(!/"value"|unit_cost/.test(JSON.stringify(plain))); await refuses(see('ID', 'cashier'), 'FORBIDDEN')
  w.who.away = await staff(t.env, w.entity, 'id.away', [['manager', w.second!]], t.now); assert.ok((await see('ID', 'away')).items.every((r: any) => r.location === w.second)); assert.ok((await see('ID', 'manager')).items.some((r: any) => r.location === w.store))
})
test('R036 what has waited longest comes first', async () => {
  const w = t.w.ID, move = (code: string) => t.do('ID', 'warehouse', 'stock.move', { lot: w.lot[code]!, location: w.store, from: 'available', to: 'damaged', qty: 1, reason: 'Dropped' }); await move('S02'); t.now += 60000; await move('S01')
  const dated = (await see('ID')).items.filter((r: any) => r.since).map((r: any) => r.since); assert.deepEqual(dated, [...dated].sort((a, b) => a - b)); assert.ok(dated.length > 1)
})
