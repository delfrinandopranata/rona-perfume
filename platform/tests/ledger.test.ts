// A lot's movements say in the reader's own words why units moved, and lead to the order they belong to.
import test, { afterEach, beforeEach } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import { open } from './rig.ts'
import type { Rig } from './rig.ts'
import type { Row } from '../server/core.ts'
import { CAUSES, WHY } from '../server/ledger.ts'

let t: Rig; beforeEach(async () => { t = await open() }); afterEach(async () => { await t.close() })
const both = ['ID', 'MY'] as const, lot = async (m: 'ID' | 'MY', who: string, id: string) => (await t.view(m, who, 'lot', { id })) as Row

for (const m of both) test(`R041 ${m}: every movement of a lot has a cause, and a sale and its return name the order`, async () => {
  const w = t.w[m], id = w.lot.S01!, s = await t.sale(m, w.sku.S01!, 1), line = (await t.db.one('SELECT id FROM order_line WHERE order_id=?', s.id))!.id, number = (await t.db.one('SELECT number FROM orders WHERE id=?', s.id))!.number
  const r = await t.do(m, 'cashier', 'rma.open', { order: s.id, line, qty: 1, reason: 'Unwanted', seal: 'sealed' }); await t.do(m, 'cashier', 'rma.receive', { id: r.id, lot: id, location: w.store, seal: 'sealed' })
  await t.do(m, 'warehouse', 'stock.move', { lot: id, location: w.store, qty: 1, from: 'available', to: 'damaged', reason: 'Dropped on the floor' })
  const got = (await lot(m, 'manager', id)).movements as Row[]; assert.deepEqual(got.filter(x => !WHY.includes(x.why)), [])
  const by = (why: string) => got.find(x => x.why === why)
  assert.deepEqual([by('fulfil')!.order, by('return')!.order], [{ id: s.id, number }, { id: s.id, number }]); assert.deepEqual([by('moved')!.note, by('moved')!.order], ['Dropped on the floor', undefined]); assert.equal(by('receive')!.order, undefined); assert.equal(by('fulfil')!.note, undefined)
})
test('R041 what a person typed is never read as a cause', async () => {
  const w = t.w.ID, id = w.lot.S01!; await t.do('ID', 'warehouse', 'stock.move', { lot: id, location: w.store, qty: 1, from: 'available', to: 'damaged', reason: 'recall' })
  const top = (await lot('ID', 'manager', id)).movements[0]; assert.deepEqual([top.why, top.note], ['moved', 'recall'])
})
test('R041 an order of a store the reader does not work in is not named', async () => {
  const w = t.w.ID, id = w.lot.S01!, s = await t.sale('ID', w.sku.S01!, 1); await t.db.batch([t.db.q('UPDATE orders SET location=? WHERE id=?', w.second, s.id)])
  const f = ((await lot('ID', 'manager', id)).movements as Row[]).find(x => x.why === 'fulfil')!; assert.equal(f.order, undefined); assert.equal(((await lot('ID', 'safety', id)).movements as Row[]).find(x => x.why === 'fulfil')!.order.id, s.id)
})
test('R041 every cause the server writes has a word in three languages', () => {
  const words = readFileSync(new URL('../web/src/staff/stock/lang.ts', import.meta.url).pathname, 'utf8'); for (const y of WHY) assert.match(words, new RegExp(`'mv\\.${y}': \\['[^']+', '[^']+', '[^']+'\\]`), y)
  // A new command that moves stock with a cause of its own has to be added to the list.
  const dir = new URL('../server/', import.meta.url).pathname, files = readdirSync(dir, { recursive: true }).map(String).filter(f => f.endsWith('.ts')).map(f => readFileSync(dir + f, 'utf8')).join('\n'), wrote = [...files.matchAll(/\bmove\(c, .*?\], '([a-z ]+)'(?=[,)])/g)].map(x => x[1]!)
  assert(wrote.length > 20); assert.deepEqual([...new Set(wrote)].filter(x => CAUSES[x] === undefined), [])
})
