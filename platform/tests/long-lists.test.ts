// A company with hundreds of records: nothing that still needs somebody may fall off a list, and a list that stops says so.
import assert from 'node:assert/strict'
import test from 'node:test'
import type { Row } from '../server/core.ts'
import { open, refuses } from './rig.ts'

const ids = (x: Row) => new Set((x.items as Row[]).map(r => r.id as string))
test('old work and old stock stay on the lists, and longer lists grow on request', async () => {
  const t = await open()
  try {
    const w = t.w.ID, e = w.entity, db = t.db, many = <T>(n: number, f: (i: number) => T) => Array.from({ length: n }, (_, i) => f(i)), old = t.now - 300 * 86400000, lot = w.lot.S01
    // Records: one case left open for months, under 150 newer ones that are closed.
    const doc = (id: string, state: string, updated: number) => db.q("INSERT INTO doc(id,entity,kind,subject,state,rev,data,editor,updated) SELECT ?,entity,'tax','',?,1,data,editor,? FROM doc WHERE entity=? AND kind='tax' LIMIT 1", id, state, updated, e)
    await db.batch([doc('dc_old', 'review', old), ...many(150, i => doc('dc_new' + i, 'retired', t.now + i))])
    const tax = await t.view('ID', 'finance', 'docs', { kind: 'tax' }); assert.equal(tax.items.length, 100); assert.equal(tax.more, true); assert(ids(tax).has('dc_old'))
    const all = await t.view('ID', 'finance', 'docs', { kind: 'tax', n: '200' }); assert(all.items.length > 150); assert(!('more' in all)); assert.equal((await t.view('ID', 'finance', 'docs', { kind: 'tax', n: '-5' })).items.length, 100)
    // Lots: the first one still has stock when 150 later ones are used up.
    await db.batch([db.q('UPDATE lot SET received_at=? WHERE id=?', old, lot), ...many(150, i => db.q("INSERT INTO lot(id,entity,sku,code,ownership,unit_cost,received_at,state) VALUES(?,?,?,?,'own',1,?,'released')", 'lt_new' + i, e, w.sku.S01, 'NEW-' + i, t.now + i))])
    await db.batch(many(150, i => db.q("INSERT INTO stock(entity,location,lot,bucket,qty) VALUES(?,?,?,'sold',5)", e, w.store, 'lt_new' + i)))
    const lots = await t.view('ID', 'warehouse', 'lots'); assert.equal(lots.more, true); assert(!ids(lots).has(lot)); assert(ids(await t.view('ID', 'warehouse', 'lots', { at: w.store })).has(lot), 'the lots of a store'); assert(!ids(await t.view('ID', 'warehouse', 'lots', { at: w.store })).has('lt_new0'), 'sold out')
    await db.batch([db.q("UPDATE lot SET state='quarantine' WHERE id=?", lot)]); assert.equal((await t.view('ID', 'warehouse', 'lots')).items[0].id, lot, 'waiting comes first'); assert(ids(await t.view('ID', 'warehouse', 'lots', { state: 'quarantine' })).has(lot)); await db.batch([db.q("UPDATE lot SET state='released' WHERE id=?", lot)])
    const sums = await t.view('ID', 'warehouse', 'lotsums'), real = (await db.one("SELECT sum(qty) n FROM stock s JOIN lot l ON l.id=s.lot WHERE s.entity=? AND l.state='released' AND s.bucket='available'", e))!.n; assert.equal(sums.stock.find((x: Row) => x.released && x.bucket === 'available').qty, real); assert(!sums.stock.some((x: Row) => x.bucket === 'sold')); assert(sums.states.find((x: Row) => x.state === 'released').n > 150)
    const store = await t.view('ID', 'warehouse', 'lotsums', { at: w.store }); assert.equal(store.stock.find((x: Row) => x.released && x.bucket === 'available').qty, (await db.one("SELECT sum(qty) n FROM stock s JOIN lot l ON l.id=s.lot WHERE s.location=? AND l.state='released' AND s.bucket='available'", w.store))!.n); await refuses(t.view('ID', 'cashier', 'lots', { at: 'lc_none' }), 'LOCATION')
    assert.equal((await t.view('ID', 'warehouse', 'lots', { q: 'NEW-149' })).items.length, 1); assert.equal((await t.view('ID', 'warehouse', 'lots', { q: 'NEW-' })).more, true)
    // Goods on their way, purchase orders and requests that wait.
    await db.batch(many(60, i => db.q("INSERT INTO transfer(id,entity,lot,from_loc,to_loc,sent,state) VALUES(?,?,?,?,?,1,'sent')", 'tf_' + i, e, lot, w.warehouse, w.store)))
    assert((await t.view('ID', 'warehouse', 'lots')).transfers.length >= 60)
    const supplier = (await db.one("SELECT id FROM doc WHERE entity=? AND kind='supplier' LIMIT 1", e))!.id, po = (id: string, number: string, state: string) => [db.q("INSERT INTO po(id,entity,supplier,number,state,currency) VALUES(?,?,?,?,?,'IDR')", id, e, supplier, number, state), db.q('INSERT INTO po_line(po,sku,ordered,unit_cost) VALUES(?,?,5,1)', id, w.sku.S01)]
    await db.batch([...po('po_old', 'A-1', 'open'), ...many(120, i => po('po_new' + i, 'Z-' + (1000 + i), 'closed')).flat()])
    const bought = (await t.view('ID', 'buyer', 'purchasing')).orders as Row[], first = bought.find(o => o.id === 'po_old'); assert.equal(first?.lines.length, 1); assert(bought.every(o => o.lines.length > 0)); assert((await t.view('ID', 'buyer', 'lots')).pos.some((p: Row) => p.id === 'po_old'))
    const ask = (id: string, state: string, created: number) => db.q("INSERT INTO approval(id,entity,op,object,digest,input,summary,requester,requester_staff,state,created,expires) VALUES(?,?,'price.set','x','x','{}','{\"input\":{},\"approvers\":[\"finance\"]}','other','other',?,?,?)", id, e, state, created, t.now + 86400000)
    await db.batch([ask('ap_old', 'pending', t.now - 86400000), ...many(80, i => ask('ap_new' + i, 'used', t.now + i))]); assert(ids(await t.view('ID', 'owner', 'approvals')).has('ap_old'))
    // Orders.
    await db.batch(many(120, i => db.q("INSERT INTO orders(id,entity,number,channel,origin,location,fulfil,day,currency,total,state,pay,person,at) VALUES(?,?,?,'pos','pos',?,'counter','2026-12-09','IDR',0,'done','paid','test',?)", 'or_l' + i, e, 'T-' + i, w.store, t.now + i)))
    const some = await t.view('ID', 'manager', 'orders'); assert.equal(some.items.length, 80); assert.equal(some.more, true); assert((await t.view('ID', 'manager', 'orders', { n: '180' })).items.length >= 120)
  } finally { await t.close() }
})
