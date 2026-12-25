// A company with hundreds of records: nothing that still needs somebody may fall off a list, and a list that stops says so.
import * as pub from '../server/public.ts'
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
test('a range of 700 products is listed, priced and checked in full, and an old bank line still waits', async () => {
  const t = await open()
  try {
    const w = t.w.MY, e = w.entity, db = t.db, n = 700, one = (await db.one('SELECT * FROM sku WHERE id=?', w.sku.P01))!, old = (await t.view('MY', 'owner', 'prices')).items.length, ids = Array.from({ length: n }, (_, i) => 'sk_many' + i)
    // Four prices each, so the price rows run into the thousands as well.
    await db.batch(ids.map((id, i) => db.q("INSERT INTO sku(id,entity,scent,code,kind,volume_ul,state) VALUES(?,?,?,?,'partner',50000,'active')", id, e, one.scent, 'M-' + i)))
    await db.batch([db.q("INSERT INTO price(id,entity,sku,amount,currency,starts,state) SELECT 'pr_'||k.id||'_'||j.value,k.entity,k.id,10000+j.value,'MYR',?+j.value,'approved' FROM sku k JOIN json_each('[1,2,3,4]') j WHERE k.id LIKE 'sk_many%'", t.now - 1000)])
    await db.batch([db.q("INSERT INTO lot(id,entity,sku,code,ownership,unit_cost,received_at,state) SELECT 'lt_'||id,entity,id,'L'||code,'purchased',1,?,'released' FROM sku WHERE id LIKE 'sk_many%'", t.now)])
    const has = (items: Row[], key: string, what: string) => { const found = new Set(items.map(x => x[key])); assert.deepEqual(ids.filter(i => !found.has(i)), [], what) }
    has((await t.view('MY', 'cashier', 'catalogue')).items, 'id', 'catalogue'); const priced = (await t.view('MY', 'owner', 'prices')).items as Row[]; has(priced, 'id', 'prices'); assert.equal(priced.length, old + n); assert(priced.filter(x => ids.includes(x.id)).every(x => x.live), 'a priced product looks unpriced')
    has((await t.view('MY', 'owner', 'compliance')).items, 'id', 'compliance'); has((await t.view('MY', 'buyer', 'trade')).skus, 'id', 'trade')
    await db.batch(Array.from({ length: 90 }, (_, i) => db.q("INSERT INTO bank_entry(id,entity,account,reference,amount,currency,day,state) VALUES(?,?,'A',?,100,'MYR',?,?)", 'bk_many' + i, e, 'LL-' + i, i ? '2026-02-01' : '2026-01-01', i ? 'matched' : 'open')))
    await db.batch(ids.map(id => db.q("INSERT INTO stock(entity,lot,location,bucket,qty) VALUES(?,?,?,'available',1)", e, 'lt_' + id, w.store)))
    has((await t.view('MY', 'warehouse', 'sheet', { location: w.store })).items, 'sku', 'count sheet')
    // Two of these run short, one of them far down the list by name. What has enough stock is cut, never what has to be bought.
    const sold = await t.sale('MY', w.sku.P01), order = (await db.one('SELECT * FROM order_line WHERE order_id=?', sold.id))!, cols = Object.keys(order), short = ['sk_many3', 'sk_many699']
    await db.batch(short.map(sku => { const v: Row = { ...order, id: 'ol_' + sku, sku, qty: 90, fulfilled: 90, returned: 0, cancelled: 0, discount: 0 }; return db.q(`INSERT INTO order_line(${cols.join(',')}) VALUES(${cols.map(() => '?').join(',')})`, ...cols.map(k => v[k])) }))
    const buy = await t.view('MY', 'buyer', 'reorder'); assert.deepEqual(buy.items.filter((x: Row) => short.includes(x.sku) && x.suggest > 0).map((x: Row) => x.sku).sort(), short); assert(buy.enough > 300); assert(buy.items.length < 320)
    const shop = w.conn['shopee-my']
    await db.batch(Array.from({ length: 90 }, (_, i) => db.q("INSERT INTO statement(id,entity,connection,ext,rev,digest,currency,net,declared,day,state) VALUES(?,?,?,?,1,?,'MYR',?,?,?,'current')", 'sm_many' + i, e, shop, 'LS' + i, 'd' + i, i ? 0 : 500, i ? 0 : 500, i ? '2026-02-01' : '2026-01-01')))
    assert.equal((await t.view('MY', 'finance', 'settlements')).statements.filter((s: Row) => s.id === 'sm_many0').length, 1, 'an old payout that never reached the bank fell off the list')
    assert.equal((await t.view('MY', 'finance', 'settlements')).bank.filter((b: Row) => b.id === 'bk_many0').length, 1, 'an old bank line without a match fell off the list')
  } finally { await t.close() }
})
test('a busy store does not push another store off the list of free visit times', async () => {
  const t = await open()
  try {
    const w = t.w.ID, add = (id: string, location: string, days: number) => t.db.q("INSERT INTO slot(id,entity,location,service,starts,langs,operator,capacity) VALUES(?,?,?,'consultation',?,'id','',1)", id, w.entity, location, t.now + days * 86400000)
    await t.db.batch([...Array.from({ length: 90 }, (_, i) => add('sl_many' + i, w.store, 1 + i / 100)), add('sl_other', w.second!, 9)])
    const items = (await pub.slots(t.env, 'ID', t.now)).items as Row[]; assert(items.some(x => x.id === 'sl_other')); assert(items.length < 90)
    assert.deepEqual(items.map(x => x.starts), items.map(x => x.starts as number).sort((a, b) => a - b))
  } finally { await t.close() }
})
