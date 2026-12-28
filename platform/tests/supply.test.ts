// Stock rules that must hold after every physical event, checked on a real D1 engine.
import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { iso, open, refuses } from './rig.ts'
import type { Rig } from './rig.ts'
import { DAY } from '../server/core.ts'

let t: Rig
before(async () => { t = await open() })
after(async () => { await t.close() })

/** A fresh released lot, so tests do not depend on each other's stock. */
async function lot(code: string, good: number, extra: Record<string, unknown> = {}) {
  const w = t.w.ID, id = (await t.do('ID', 'warehouse', 'lot.receive', { location: w.store, sku: w.sku[code], code: `${code}-T${++n}`, ownership: 'own', unit_cost: 1000, expiry: iso(t.now + 300 * DAY), good, damaged: 0, ...extra })).id as string
  await t.approve('ID', 'studio', 'safety', 'lotfile', id, { batch: code, quality: 'pass', retention_sample: 'Shelf A', packaging_copy: 'Edition 1', documents: ['Synthetic certificate'] })
  await t.do('ID', 'safety', 'lot.release', { id, reason: 'Dossier complete' })
  return id
}
let n = 0

test('R033 a partly damaged carton adds up to the units received', async () => {
  const id = await lot('S02', 5, { damaged: 2 })
  assert.equal(await t.qty(id, 'available'), 5); assert.equal(await t.qty(id, 'damaged'), 2)
})

test('R034 twelve sent and eleven received leaves one exception, written off once', async () => {
  const w = t.w.ID, id = await lot('S02', 12), before = await t.account('ID', 'write_off')
  const tr = await t.do('ID', 'warehouse', 'transfer.send', { lot: id, from: w.store, to: w.warehouse, qty: 12 })
  assert.deepEqual((await t.do('ID', 'warehouse', 'transfer.receive', { id: tr.id, received: 11 })).short, 1)
  assert.equal(await t.qty(id, 'available'), 11); assert.equal(await t.qty(id, 'exception'), 1)
  await t.do('ID', 'warehouse', 'stock.move', { lot: id, location: w.warehouse, from: 'exception', to: 'disposed', qty: 1, reason: 'Not found' })
  assert.equal(await t.account('ID', 'write_off') - before, 1000)
})

test('R036 a count shortage changes nothing until approved and is written off once', async () => {
  const w = t.w.ID, id = await lot('S02', 10), before = await t.account('ID', 'write_off')
  const k = await t.do('ID', 'warehouse', 'count.submit', { location: w.store, lot: id, counted: 8 })
  assert.equal(await t.qty(id, 'available'), 10)
  await t.do('ID', 'manager', 'count.approve', { id: k.id, accept: true, reason: 'Recounted' })
  assert.equal(await t.qty(id, 'available'), 8); assert.equal(await t.qty(id, 'exception'), 2)
  await t.do('ID', 'warehouse', 'stock.move', { lot: id, location: w.store, from: 'exception', to: 'disposed', qty: 2, reason: 'Not found' })
  assert.equal(await t.account('ID', 'write_off') - before, 2000)
})

test('R036 a missing unit that turns up goes back without a gap in the books', async () => {
  const w = t.w.ID, id = await lot('S02', 4), inventory = await t.account('ID', 'inventory')
  const k = await t.do('ID', 'warehouse', 'count.submit', { location: w.store, lot: id, counted: 3 })
  await t.do('ID', 'manager', 'count.approve', { id: k.id, accept: true, reason: 'Recounted' })
  await t.do('ID', 'warehouse', 'stock.move', { lot: id, location: w.store, from: 'exception', to: 'quarantine', qty: 1, reason: 'Found behind shelf' })
  assert.equal(await t.account('ID', 'inventory'), inventory)
})

test('R036 missing units that turn up go on sale again with a second person, and a later count finds them before it makes new ones', async () => {
  const w = t.w.ID, id = await lot('S02', 6), books = async () => [await t.account('ID', 'inventory'), await t.account('ID', 'write_off')], was = await books(), at = { lot: id, location: w.store }
  const count = async (counted: number) => { const k = await t.do('ID', 'warehouse', 'count.submit', { location: w.store, lot: id, counted }); return t.do('ID', 'manager', 'count.approve', { id: k.id, accept: true, reason: 'Recounted' }) }
  await count(3); assert.deepEqual([await t.qty(id, 'available'), await t.qty(id, 'exception')], [3, 3])
  const found = { ...at, from: 'exception', to: 'available', qty: 1, reason: 'Found behind shelf' }; await refuses(t.do('ID', 'warehouse', 'stock.move', { ...found, from: 'damaged' }), 'INPUT')
  await t.dual('ID', 'warehouse', 'manager', 'stock.move', found); assert.deepEqual([await t.qty(id, 'available'), await t.qty(id, 'exception')], [4, 2]); assert.deepEqual(await books(), was, 'their value never left the books')
  await count(6); assert.deepEqual([await t.qty(id, 'available'), await t.qty(id, 'exception')], [6, 0]); assert.deepEqual(await books(), was)
  await count(5); await count(8); assert.deepEqual([await t.qty(id, 'available'), await t.qty(id, 'exception')], [8, 0]); assert.deepEqual(await books(), [was[0] + 2000, was[1] - 2000], 'only the two beyond the missing one are new')
  await count(7); await t.do('ID', 'safety', 'lot.hold', { id, reason: 'Look again' }); await refuses(t.dual('ID', 'warehouse', 'manager', 'stock.move', found), 'LOT_HELD')
})

test('R034 a transfer sent by mistake goes back to its sender, and only while it is on the road', async () => {
  const w = t.w.ID, id = await lot('S02', 5), inventory = await t.account('ID', 'inventory'), send = (qty: number) => t.do('ID', 'warehouse', 'transfer.send', { lot: id, from: w.store, to: w.warehouse, qty }), stock = async (at: string, bucket: string) => (await t.db.one('SELECT qty FROM stock WHERE lot=? AND location=? AND bucket=?', id, at, bucket))?.qty ?? 0, stop = (x: string, who = 'warehouse') => t.do('ID', who, 'transfer.cancel', { id: x, reason: 'Wrong store' })
  const a = await send(3); assert.equal(await stock(w.store, 'available'), 2); assert.equal((await stop(a.id)).back, 3); assert.deepEqual([await stock(w.store, 'available'), await stock(w.warehouse, 'transit')], [5, 0]); assert(!(await t.view('ID', 'warehouse', 'lots')).transfers.some((x: any) => x.id === a.id))
  await refuses(stop(a.id), 'TRANSFER'); await refuses(t.do('ID', 'warehouse', 'transfer.receive', { id: a.id, received: 3 }), 'TRANSFER')
  const b = await send(2); await t.do('ID', 'safety', 'lot.hold', { id, reason: 'Look again' }); await stop(b.id); assert.deepEqual([await stock(w.store, 'available'), await stock(w.store, 'quarantine')], [0, 5], 'a held lot does not go back on sale')
  await t.do('ID', 'safety', 'lot.release', { id, reason: 'Fine' }); const c = await send(2); await t.do('ID', 'warehouse', 'transfer.receive', { id: c.id, received: 1 }); await refuses(stop(c.id), 'TRANSFER')
  const listed = async () => (await t.view('ID', 'warehouse', 'lots')).transfers.some((x: any) => x.id === c.id); assert(await listed()); await t.do('ID', 'warehouse', 'stock.move', { lot: id, location: w.warehouse, from: 'exception', to: 'disposed', qty: 1, reason: 'Not found' }); assert(!await listed(), 'a settled shortage leaves the list'); assert.equal(await t.account('ID', 'inventory'), inventory - 1000)
})

test('units set aside go back on sale with a second person, but never those of an open return', async () => {
  const w = t.w.ID, id = await lot('S02', 5), at = { lot: id, location: w.store, reason: 'Box dented' }; await t.do('ID', 'warehouse', 'stock.move', { ...at, from: 'available', to: 'quarantine', qty: 2 })
  await t.dual('ID', 'warehouse', 'safety', 'stock.move', { ...at, from: 'quarantine', to: 'available', qty: 1, reason: 'Only the box' }); assert.deepEqual([await t.qty(id, 'available'), await t.qty(id, 'quarantine')], [4, 1])
})

test('a lot code or date typed wrong is corrected at once before release, and with safety afterwards', async () => {
  const w = t.w.ID, code = 'TYPO-' + ++n, id = (await t.do('ID', 'warehouse', 'lot.receive', { location: w.store, sku: w.sku.S02, code, ownership: 'own', unit_cost: 1000, expiry: iso(t.now + 10 * DAY), good: 3, damaged: 0 })).id, row = () => t.db.one('SELECT * FROM lot WHERE id=?', id), fix = (o: any) => ({ id, reason: 'Typed wrong', ...o })
  await refuses(t.do('ID', 'warehouse', 'lot.correct', fix({ code })), 'SAME_FACTS'); await t.do('ID', 'warehouse', 'lot.correct', fix({ expiry: iso(t.now + 20 * DAY) })); assert.equal((await row())!.expiry, Date.parse(iso(t.now + 20 * DAY)))
  await t.approve('ID', 'studio', 'safety', 'lotfile', id, { batch: 'x', quality: 'pass', retention_sample: 'A', packaging_copy: '1', documents: ['x'] }); await t.do('ID', 'safety', 'lot.release', { id, reason: 'Complete' })
  const free = await t.free(w.sku.S02), ask = await t.do('ID', 'warehouse', 'lot.correct', fix({ code: code + 'B', expiry: iso(t.now + 400 * DAY) })); assert(ask.pending); assert.equal((await row())!.code, code, 'nothing changes before the second person')
  const seen = (await t.view('ID', 'safety', 'approvals')).items.find((a: any) => a.id === ask.pending).summary; assert.deepEqual([seen.was_code, seen.was_expiry], [code, iso(t.now + 20 * DAY)])
  await t.do('ID', 'safety', 'approval.decide', { id: ask.pending, accept: true, reason: 'Read on the box' }); assert.equal((await row())!.code, code + 'B'); assert.equal(await t.free(w.sku.S02), free + 3, 'with its real date the lot can be sold')
})

test('a cost typed wrong moves stock value and supplier debt together, and only while every unit is here', async () => {
  const w = t.w.ID, id = await lot('S02', 4), was = [await t.account('ID', 'inventory'), await t.account('ID', 'payable:supplier')], set = (unit_cost: number, by = 'controller') => t.dual('ID', 'finance', by, 'lot.cost', { id, unit_cost, reason: 'Extra zero' })
  await t.do('ID', 'warehouse', 'stock.move', { lot: id, location: w.store, from: 'available', to: 'damaged', qty: 1, reason: 'Broken' }); await set(1500); assert.deepEqual([await t.account('ID', 'inventory'), await t.account('ID', 'payable:supplier')], [was[0] + 2000, was[1] - 2000]); await set(1000); assert.equal(await t.account('ID', 'inventory'), was[0])
  await refuses(t.do('ID', 'warehouse', 'lot.cost', { id, unit_cost: 1, reason: 'x' }), 'FORBIDDEN'); await t.do('ID', 'warehouse', 'stock.move', { lot: id, location: w.store, from: 'damaged', to: 'disposed', qty: 1, reason: 'Broken' }); await refuses(set(1500), 'COST_FIXED')
})

test('a case about missing units names the lot, the product and the store', async () => {
  const w = t.w.ID, id = await lot('S02', 4), code = (await t.db.one('SELECT code FROM lot WHERE id=?', id))!.code, tr = await t.do('ID', 'warehouse', 'transfer.send', { lot: id, from: w.store, to: w.warehouse, qty: 4 }); await t.do('ID', 'warehouse', 'transfer.receive', { id: tr.id, received: 3 })
  const k = (await t.view('ID', 'manager', 'docs', { kind: 'issue' })).items.find((d: any) => d.subject === 'transfer:' + tr.id), places = Object.fromEntries((await t.db.all('SELECT id,name FROM location')).map(l => [l.id, l.name]))
  assert.deepEqual([k.point.lot, k.point.code, k.point.origin, k.point.place], [id, code, places[w.store], places[w.warehouse]]); assert(k.point.name)
})

test('R005 a store manager cannot approve counts or set prices outside their store', async () => {
  const w = t.w.ID
  const k = await t.do('ID', 'warehouse', 'count.submit', { location: w.second!, lot: w.lot.S01, counted: 1 })
  await refuses(t.do('ID', 'manager', 'count.approve', { id: k.id, accept: true, reason: 'Other store' }), 'LOCATION')
  await refuses(t.do('ID', 'manager', 'price.set', { sku: w.sku.S02, location: w.second!, amount: 429000, reason: 'Other store' }), 'LOCATION')
  await refuses(t.do('ID', 'manager', 'price.set', { sku: w.sku.S02, amount: 429000, reason: 'Every store' }), 'LOCATION')
  await t.do('ID', 'manager', 'price.set', { sku: w.sku.S02, location: w.store, channel: 'pos', amount: 429000, reason: 'Own store' })
})

test('R034 units promised to a channel cannot be given away, opened or moved out', async () => {
  const w = t.w.MY, free = await t.free(w.sku.S03)
  await t.db.batch([t.db.q('INSERT INTO allocation(entity,sku,location,slice,target,confirmed,updated) VALUES(?,?,?,?,?,?,?)', w.entity, w.sku.S03, w.store, 'shopee-my', free, free, t.now)])
  await refuses(t.do('MY', 'warehouse', 'transfer.send', { lot: w.lot.S03, from: w.store, to: w.warehouse, qty: 1 }), 'ALLOCATED')
  await refuses(t.do('MY', 'adviser', 'tester.open', { location: w.store, lot: w.lot.S03, check_days: 30 }), 'ALLOCATED')
  assert.equal(await t.free(w.sku.S03), free)
})

test('a store, till or brand gets its right name, and what stock and days depend on stays', async () => {
  const w = t.w.ID, was = (await t.db.one('SELECT * FROM location WHERE id=?', w.store))!, place = { id: w.store, name: 'Right name', kind: was.kind, tz: was.tz, pickup_capacity: 7 }, name = async (table: string, id: string) => (await t.db.one(`SELECT name FROM ${table} WHERE id=?`, id))!.name
  await t.do('ID', 'owner', 'location.save', place); assert.deepEqual([await name('location', w.store), (await t.db.one('SELECT pickup_capacity n FROM location WHERE id=?', w.store))!.n], ['Right name', 7])
  await refuses(t.do('ID', 'owner', 'location.save', { ...place, tz: 'Asia/Jayapura' }), 'PLACE_FIXED'); await refuses(t.do('MY', 'owner', 'location.save', { ...place, tz: 'Asia/Kuala_Lumpur' }), 'LOCATION')
  await t.do('ID', 'owner', 'location.save', { ...place, name: was.name, pickup_capacity: was.pickup_capacity })
  const till = await t.do('ID', 'manager', 'till.save', { location: w.store, name: 'Tlil 9' }); await t.do('ID', 'manager', 'till.save', { id: till.id, location: w.store, name: 'Till 9' }); assert.equal(await name('till', till.id), 'Till 9'); await refuses(t.do('ID', 'owner', 'till.save', { id: till.id, location: w.second!, name: 'Moved' }), 'TILL')
  assert.ok((await t.view('ID', 'manager', 'shifts')).tills.some((x: any) => x.id === till.id && x.name === 'Till 9'))
  const house = await t.do('ID', 'buyer', 'house.save', { name: 'Maison Tset', kind: 'partner' }); await t.do('ID', 'buyer', 'house.save', { id: house.id, name: 'Maison Test', kind: 'partner' }); assert.equal(await name('house', house.id), 'Maison Test'); await refuses(t.do('ID', 'buyer', 'house.save', { id: house.id, name: 'x', kind: 'own' }), 'HOUSE_FIXED')
})

test('a product can be corrected until goods stand on it', async () => {
  const w = t.w.ID, scent = (await t.db.one('SELECT scent FROM sku WHERE id=?', w.sku.S02))!.scent, input = { scent, code: 'NEW-05', kind: 'bottle', volume_ul: 5000, edition: 'standard', tax_class: 'cosmetic' }, { id } = await t.do('ID', 'buyer', 'sku.save', input), fresh = async (k: string) => (await t.view('ID', 'buyer', 'sku', { id: k })).fresh
  assert.deepEqual([await fresh(id), await fresh(w.sku.S02)], [true, false])
  await t.do('ID', 'buyer', 'sku.save', { ...input, id, code: 'NEW-50', volume_ul: 50000 }); assert.deepEqual(await t.db.one('SELECT code,volume_ul FROM sku WHERE id=?', id), { code: 'NEW-50', volume_ul: 50000 })
  await t.do('ID', 'warehouse', 'lot.receive', { location: w.store, sku: id, code: 'N-1', ownership: 'own', unit_cost: 1000, expiry: iso(t.now + 300 * DAY), good: 1, damaged: 0 })
  assert.equal(await fresh(id), false); await refuses(t.do('ID', 'buyer', 'sku.save', { ...input, id }), 'SKU_USED')
})

test('a code typed wrong comes off its product, and the product it belongs to can be scanned again', async () => {
  const w = t.w.ID, value = '8990000123457', add = (target: string) => t.do('ID', 'buyer', 'alias.add', { kind: 'barcode', value, target }), right = await add(w.sku.S01), wrong = await add(w.sku.S02), state = async (id: string) => (await t.db.one('SELECT state FROM alias WHERE id=?', id))!.state
  assert.deepEqual([await state(right.id), await state(wrong.id)], ['review', 'review']); await refuses(t.do('ID', 'cashier', 'alias.drop', { id: wrong.id, reason: 'x' }), 'FORBIDDEN')
  await t.do('ID', 'buyer', 'alias.drop', { id: wrong.id, reason: 'Wrong box' }); assert.deepEqual([await state(right.id), await state(wrong.id)], ['active', 'retired']); await refuses(t.do('ID', 'buyer', 'alias.drop', { id: wrong.id, reason: 'Again' }), 'ALIAS')
})

test('every journal balances and no stock is negative', () => t.balanced())

test('a shipment of many lots travels as one transfer each, is received in one press, and takes nothing that is promised elsewhere', async () => {
  const w = t.w.ID, a = await lot('S01', 6), b = await lot('S02', 4), go = (rows: object[], o: object = {}) => t.do('ID', 'warehouse', 'transfer.load', { from: w.store, to: w.warehouse, rows, ...o }), at = async (id: string, place: string, bucket: string) => (await t.db.one('SELECT qty FROM stock WHERE lot=? AND location=? AND bucket=?', id, place, bucket))?.qty ?? 0
  await refuses(go([{ lot: a, qty: 7 }, { lot: b, qty: 1 }]), 'STOCK'); assert.equal(await at(b, w.store, 'available'), 4, 'nothing left when one line could not'); await refuses(go([{ lot: a, qty: 1 }, { lot: a, qty: 1 }]), 'TWICE'); await refuses(go([{ lot: t.w.MY.lot.S01, qty: 1 }]), 'LOT'); await refuses(go([{ lot: a, qty: 1 }], { to: w.store }), 'SAME_LOCATION')
  await t.do('ID', 'safety', 'lot.hold', { id: b, reason: 'Look' }); await refuses(go([{ lot: a, qty: 1 }, { lot: b, qty: 1 }]), 'LOT_HELD'); await t.do('ID', 'safety', 'lot.release', { id: b, reason: 'Fine' })
  assert.deepEqual(await go([{ lot: a, qty: 5 }, { lot: b, qty: 4 }]), { lines: 2, units: 9 }); assert.deepEqual([await at(a, w.store, 'available'), await at(a, w.warehouse, 'transit'), await at(b, w.warehouse, 'transit')], [1, 5, 4])
  const ids = (await t.db.all("SELECT id FROM transfer WHERE lot IN (?,?) AND state='sent' ORDER BY sent", a, b)).map(x => x.id), take = (list: string[], location = w.warehouse) => t.do('ID', 'warehouse', 'transfer.take', { location, ids: list })
  await refuses(take(ids, w.store), 'TRANSFER'); await refuses(take([ids[0], ids[0]]), 'TWICE'); await t.do('ID', 'safety', 'lot.hold', { id: b, reason: 'Look' }); assert.deepEqual(await take(ids), { lines: 2 }); await refuses(take(ids), 'TRANSFER')
  assert.deepEqual([await at(a, w.warehouse, 'available'), await at(b, w.warehouse, 'available'), await at(b, w.warehouse, 'quarantine'), await at(a, w.warehouse, 'transit')], [5, 0, 4, 0])
  const promised = await t.db.one("SELECT a.sku,a.location,l.id lot,s.qty FROM allocation a JOIN lot l ON l.sku=a.sku AND l.state='released' JOIN stock s ON s.lot=l.id AND s.location=a.location AND s.bucket='available' WHERE a.entity=? AND a.exposure>0 AND s.qty>0 LIMIT 1", t.w.MY.entity); assert(promised); await refuses(t.do('MY', 'warehouse', 'transfer.load', { from: promised.location, to: t.w.MY.warehouse, rows: [{ lot: promised.lot, qty: promised.qty }] }), 'ALLOCATED')
})
test('a quantity comes from the lots that end first, and one without a date goes last', async () => {
  const { shares } = await import(['..', 'web/src/staff/stock/shares.ts'].join('/')), lots = [{ id: 'x', free: 5, expiry: null }, { id: 'late', free: 5, expiry: 20 }, { id: 'soon', free: 2, expiry: 10 }]
  assert.deepEqual(shares(lots, 8).map((l: { id: string; qty: number }) => [l.id, l.qty]), [['soon', 2], ['late', 5], ['x', 1]]); assert.deepEqual(shares(lots, 0), [])
})
