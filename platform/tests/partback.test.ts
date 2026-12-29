// A return that comes back in parts: fewer units than were asked for, or units of two lots.
import test, { afterEach, beforeEach } from 'node:test'
import assert from 'node:assert/strict'
import { iso, open, refuses } from './rig.ts'
import type { Rig } from './rig.ts'
import { DAY } from '../server/core.ts'
import type { Row } from '../server/core.ts'

let t: Rig; beforeEach(async () => { t = await open() }); afterEach(async () => { await t.balanced(); await t.close() })
type M = 'ID' | 'MY'; const both = ['ID', 'MY'] as const
/** A sale of three with one unit moved onto a second lot, as the till does when the first lot runs out. */
async function sold(m: M) {
  const w = t.w[m], near = await t.do(m, 'warehouse', 'lot.receive', { location: w.store, sku: w.sku.S01, code: 'NEAR-' + m, ownership: 'own', unit_cost: 1000, expiry: iso(t.now + 60 * DAY), good: 1, damaged: 0 })
  await t.approve(m, 'studio', 'safety', 'lotfile', near.id, { batch: 'S01', quality: 'pass', retention_sample: 'Shelf A', packaging_copy: 'Edition 1', documents: ['Synthetic certificate'] }); await t.do(m, 'safety', 'lot.release', { id: near.id, reason: 'Checked' })
  const s = await t.sale(m, w.sku.S01!, 3), line = (await t.db.one('SELECT id,net FROM order_line WHERE order_id=?', s.id))!, holds = await t.db.all('SELECT lot,qty FROM hold WHERE line=? ORDER BY qty', line.id); assert.deepEqual(holds.map(h => h.qty), [1, 2])
  const ask = (qty: number) => t.do(m, 'cashier', 'rma.open', { order: s.id, line: line.id, qty, reason: 'Unwanted', seal: 'sealed' }), take = (id: string, lot: string, more: Row = {}) => t.do(m, 'cashier', 'rma.receive', { id, lot, location: w.store, seal: 'sealed', ...more })
  return { id: s.id as string, line, one: holds[0]!.lot as string, two: holds[1]!.lot as string, ask, take, all: () => t.db.all('SELECT id,qty,value,state,lot FROM rma WHERE line=? ORDER BY state,qty', line.id) }
}

for (const m of both) test(`R055 ${m}: units of two lots asked back together come in lot by lot`, async () => {
  const s = await sold(m), r = await s.ask(3); await refuses(s.take(r.id, s.two), 'LOT_NOT_SOLD'); await refuses(s.take(r.id, s.two, { qty: 4 }), 'QUANTITY')
  const a = await s.take(r.id, s.two, { qty: 2 }); assert.equal(a.waiting, 1); assert(a.rest && a.rest !== r.id)
  const mid = await s.all(); assert.deepEqual(mid.map(x => [x.qty, x.state]), [[2, 'received'], [1, 'requested']]); assert.equal(mid.reduce((n, x) => n + x.value, 0), r.value); assert.equal(mid[0]!.id, r.id)
  assert.equal((await t.db.one('SELECT returned FROM order_line WHERE id=?', s.line.id))!.returned, 2); await refuses(s.ask(1), 'RETURN_CEILING')
  await refuses(s.take(a.rest, s.two), 'LOT_NOT_SOLD'); await s.take(a.rest, s.one); assert.deepEqual((await s.all()).map(x => [x.qty, x.state, x.lot]), [[1, 'received', s.one], [2, 'received', s.two]])
  assert.equal((await t.db.one('SELECT returned FROM order_line WHERE id=?', s.line.id))!.returned, 3); assert.equal((await s.all()).reduce((n, x) => n + x.value, 0), s.line.net)
})
test('R055 a customer who brings one of two keeps the request for the other, and a manager can refuse it', async () => {
  const s = await sold('ID'), r = await s.ask(2), a = await s.take(r.id, s.two, { qty: 1 }), left = (await t.view('ID', 'manager', 'returns')).items as Row[]
  assert.deepEqual([r.id, a.rest].map(id => left.find(x => x.id === id)!.state), ['received', 'requested']); await t.do('ID', 'manager', 'rma.refuse', { id: a.rest, reason: 'Never came' })
  // The refused unit can be asked for again, and it is worth its own share.
  const again = await s.ask(1); assert.equal(again.value, Math.floor(s.line.net * 2 / 3) - (await s.all()).find(x => x.id === r.id)!.value)
  // The same number of units as were asked for leaves nothing over.
  assert.equal((await s.take(again.id, s.two, { qty: 1 })).rest, undefined)
})
test('R055 a return that already pays for an exchange comes in whole', async () => {
  const s = await sold('ID'), r = await s.ask(2); await t.db.batch([t.db.q('UPDATE orders SET exchange_of=? WHERE id=?', r.id, (await t.sale('ID', t.w.ID.sku.S02!)).id)])
  await refuses(s.take(r.id, s.two, { qty: 1 }), 'EXCHANGED'); await s.take(r.id, s.two)
})
