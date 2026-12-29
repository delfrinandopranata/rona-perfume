// Units that left stock without a sale, and why.
import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { open, refuses } from './rig.ts'
import { staff } from '../tools/seed.ts'
import type { Rig } from './rig.ts'
import type { Row } from '../server/core.ts'
import { DAY } from '../server/core.ts'

let t: Rig
before(async () => { t = await open(); await t.db.all('UPDATE session SET expires=expires+?', 2000 * DAY) }); after(async () => { await t.close() })
for (const m of ['ID', 'MY'] as const) test(`${m}: each lost unit stands once, under its cause`, async () => {
  const w = t.w[m], start = t.now, see = (days = 30, who = 'finance') => t.view(m, who, 'losses', { days: String(days) }), units = (x: Row) => Object.fromEntries((x.causes as Row[]).map(c => [c.id, c.units])), lot = w.lot.S01, unit = (await t.db.one('SELECT unit_cost FROM lot WHERE id=?', lot))!.unit_cost
  const shift = (to: string, qty: number, from = 'available', reason = 'Dropped') => t.do(m, 'warehouse', 'stock.move', { lot, location: w.store, from, to, qty, reason })
  assert.deepEqual((await see()).causes, []); await shift('damaged', 3); assert.deepEqual((await see()).causes, [], 'set aside is not lost yet')
  await shift('disposed', 2, 'damaged'); await shift('disposed', 1, 'available', 'parcel lost'); assert.deepEqual(units(await see()), { damaged: 2, other: 1 }, 'a typed reason is no cause')
  // A count finds two units fewer. They are missing until somebody writes them off.
  const book = (await t.db.one("SELECT qty FROM stock WHERE lot=? AND location=? AND bucket='available'", lot, w.store))!.qty, k = await t.do(m, 'warehouse', 'count.submit', { location: w.store, lot, counted: book - 2 }); await t.do(m, 'manager', 'count.approve', { id: k.id, accept: true, reason: 'Counted twice' })
  let x = await see(); assert.deepEqual((x.missing as Row[]).map(r => [r.lot, r.qty, r.value]), [[lot, 2, 2 * unit]]); assert.deepEqual(units(x), { damaged: 2, other: 1 })
  await shift('disposed', 2, 'exception', 'Never found'); x = await see(); assert.deepEqual(x.missing, []); assert.deepEqual(units(x), { damaged: 2, missing: 2, other: 1 })
  const all = (l: Row[]) => l.reduce((a, r) => a + r.value, 0); assert.equal(all(x.causes), 5 * unit); assert.equal(all(x.places), 5 * unit); assert.equal(all(x.items), 5 * unit); assert.equal((x.items as Row[])[0].reason, 'Never found'); assert.equal((x.items as Row[])[0].ref, undefined)
  // A bottle that a customer brought back opened.
  const o = await t.sale(m, w.sku.S01!), line = (await t.db.one('SELECT id FROM order_line WHERE order_id=?', o.id))!.id, from = (await t.db.one('SELECT lot FROM hold WHERE order_id=?', o.id))!.lot, q = await t.do(m, 'cashier', 'rma.open', { order: o.id, line, qty: 1, reason: 'Broken cap', seal: 'opened' }); await t.do(m, 'warehouse', 'rma.receive', { id: q.id, lot: from, location: w.store, seal: 'opened' }); assert.equal(units(await see()).back, undefined, 'it waits for a decision')
  await t.do(m, 'manager', 'rma.close', { id: q.id, disposition: 'dispose', location: w.store, reason: 'Opened' }); x = await see(); assert.equal(units(x).back, 1); assert.equal((x.items as Row[]).find(r => r.cause === 'back')!.reason, '')
  // The warehouse sees units and no cost. A till person does not see the page.
  const plain = await see(30, 'warehouse'); assert.deepEqual(units(plain), units(x)); assert(!JSON.stringify(plain).includes('"value"') && !JSON.stringify(plain).includes('unit_cost')); await refuses(see(30, 'cashier'), 'FORBIDDEN')
  t.now = start + 40 * DAY; assert.deepEqual((await see(30)).causes, []); assert.deepEqual(units(await see(60)), units(x)); assert.equal((await see(400)).days, 30)
  // Past its date a unit counts as expired, wherever it stood.
  t.now = (await t.db.one('SELECT expiry FROM lot WHERE id=?', lot))!.expiry + DAY; if (t.now < start + 2000 * DAY) { await shift('disposed', 1, 'damaged'); assert.deepEqual(units(await see()), { expired: 1 }) }
  t.now = start
})
test('a receipt typed wrong is no loss, consigned goods carry no cost, and a manager sees only their own store', async () => {
  const w = t.w.ID, r = (await t.do('ID', 'warehouse', 'lot.receive', { location: w.store, sku: w.sku.P01, code: 'LS-1', ownership: 'consignment', supplier: w.doc['supplier.ember'], unit_cost: 700, expiry: '2028-12-31', good: 0, damaged: 2 })).id as string; const put = (lot: string, ref: string, from: string) => t.db.batch([t.db.q("INSERT INTO movement(entity,lot,qty,from_loc,from_bucket,to_loc,to_bucket,reason,ref,person,at) VALUES(?,?,1,?,?,?,'disposed','test',?,'test',?)", w.entity, lot, w.store, from, w.store, ref, t.now)])
  const before = (await t.view('ID', 'finance', 'losses')).items.length; await put(w.lot.S02!, 'miscount:' + w.lot.S02, 'available'); assert.equal((await t.view('ID', 'finance', 'losses')).items.length, before)
  await t.do('ID', 'warehouse', 'stock.move', { lot: r, location: w.store, from: 'damaged', to: 'disposed', qty: 2, reason: 'Broken' }); const x = (await t.view('ID', 'finance', 'losses')).items.find((i: Row) => i.lot === r); assert.deepEqual([x.ownership, x.qty, x.value], ['consignment', 2, 0])
  w.who.away = await staff(t.env, w.entity, 'id.away', [['manager', w.second!]], t.now); assert.deepEqual((await t.view('ID', 'away', 'losses')).items, []); assert((await t.view('ID', 'manager', 'losses')).items.length > 0)
})
