// A company with hundreds of records: nothing that still needs somebody may fall off a list, and a list that stops says so.
import { staff } from '../tools/seed.ts'
import * as pub from '../server/public.ts'
import assert from 'node:assert/strict'
import test from 'node:test'
import type { Row } from '../server/core.ts'
import { registry } from '../server/bus.ts'
import { auditAreas } from '../server/office.ts'
import { iso, open, refuses } from './rig.ts'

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
    const bought = (await t.view('ID', 'buyer', 'purchasing')).orders as Row[], first = bought.find(o => o.id === 'po_old'); assert.equal(first?.lines.length, 1); const allPo = await t.view('ID', 'buyer', 'purchasing', { n: '300' }); assert.equal((await t.view('ID', 'buyer', 'purchasing')).more, true); assert(!('more' in allPo)); assert(allPo.orders.length > 120); assert(allPo.orders.every((o: Row) => o.lines.length > 0)); assert(bought.every(o => o.lines.length > 0)); assert((await t.view('ID', 'buyer', 'lots')).pos.some((p: Row) => p.id === 'po_old'))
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
    // What is done and old is found by a part of its number or by the amount, and comes along on request.
    const past = (q: Record<string, string>) => t.view('MY', 'finance', 'payouts_past', q), ids2 = async (q: Record<string, string>) => (await past(q)).items.map((x: Row) => x.id); assert.deepEqual((await t.view('MY', 'finance', 'settlements')).past, { bank: true, statement: true })
    await db.batch([db.q("INSERT INTO bank_entry(id,entity,account,reference,amount,currency,day,state) VALUES('bk_fee',?,'A',?,-4321,'MYR','2025-01-01','matched'),('bk_else',?,'A','LL-7x',4321,'IDR','2025-01-01','matched')", e, 'FEE\u001f77', t.w.ID.entity)])
    assert.deepEqual(await ids2({ kind: 'bank', q: '43.21', amount: '4321' }), ['bk_fee']); assert.deepEqual(await ids2({ kind: 'bank', q: '77' }), ['bk_many77']); assert.equal((await past({ kind: 'bank', q: 'fee' })).items[0].reference, 'FEE'); assert.deepEqual(await ids2({ kind: 'bank', q: 'LL-0' }), ['bk_many0']); assert.deepEqual(await ids2({ kind: 'bank', q: 'LL-0', done: '1' }), [])
    assert.deepEqual(await ids2({ kind: 'statement', q: 'LS0' }), ['sm_many0']); const some = await past({ kind: 'statement', n: '400' }); assert.equal(some.more, false); assert.equal(some.items.filter((x: Row) => x.id.startsWith('sm_many')).length, 90)
    await assert.rejects(t.view('MY', 'cashier', 'payouts_past', { kind: 'bank' }), /FORBIDDEN/)
  } finally { await t.close() }
})
test('a busy store does not push another store off the list of free visit times', async () => {
  const t = await open()
  try {
    const w = t.w.ID, both = (await staff(t.env, w.entity, 'id.both', [['adviser', w.store], ['adviser', w.second!]], t.now)).staff, add = (id: string, location: string, days: number) => t.db.q("INSERT INTO slot(id,entity,location,service,starts,langs,operator,capacity) VALUES(?,?,?,'consultation',?,'id',?,1)", id, w.entity, location, t.now + days * 86400000, both)
    await t.db.batch([...Array.from({ length: 90 }, (_, i) => add('sl_many' + i, w.store, 1 + i / 100)), add('sl_other', w.second!, 9)])
    const items = (await pub.slots(t.env, 'ID', t.now)).items as Row[]; assert(items.some(x => x.id === 'sl_other')); assert(items.length < 90)
    assert.deepEqual(items.map(x => x.starts), items.map(x => x.starts as number).sort((a, b) => a - b))
  } finally { await t.close() }
})
test('marketplace orders, messages, returns, cash and supplier bills that wait are never pushed off by newer ones', async () => {
  const t = await open()
  try {
    const w = t.w.ID, e = w.entity, db = t.db, n = 150, day = 86400000, many = <T>(f: (i: number) => T) => Array.from({ length: n }, (_, i) => f(i)), copy = (table: string, from: Row, to: Row) => { const v = { ...from, ...to }, k = Object.keys(v); return db.q(`INSERT INTO ${table}(${k.join(',')}) VALUES(${k.map(() => '?').join(',')})`, ...k.map(x => v[x])) }
    const s = await t.sale('ID', w.sku.S01), sold = (await db.one('SELECT id FROM order_line WHERE order_id=?', s.id))!.id
    const conn = w.conn['shopee-id'], other = w.conn['lazada-id'], order = (id: string, state: string, at: number) => db.q("INSERT INTO orders(id,entity,number,channel,origin,location,fulfil,day,currency,total,state,pay,person,at) VALUES(?,?,?,'shopee-id','shopee',?,'marketplace','2026-12-09','IDR',5,?,'external','test',?)", id, e, 'N-' + id, w.store, state, at)
    const line = (id: string, deadline: number, c = conn) => db.q("INSERT INTO ext_line(entity,namespace,shop,ext_order,ext_line,connection,origin,order_id,line,fingerprint,revision,state,attribution,deadline) VALUES(?,'shopee','alpha',?,'1',?,'shopee',?,?,'f',1,'accepted','unknown',?)", e, 'X-' + id, c, id, sold, deadline)
    // Two old orders wait, one of them for another shop. 150 newer ones are gone already.
    await db.batch([order('or_wait', 'held', t.now - 9 * day), line('or_wait', t.now - day), order('or_soon', 'held', t.now - 8 * day), line('or_soon', t.now - 2 * day), order('or_else', 'held', t.now - 8 * day), line('or_else', t.now - 3 * day, other), ...many(i => [order('or_x' + i, 'done', t.now + i), line('or_x' + i, t.now + i)]).flat()])
    const shop = await t.view('ID', 'channels', 'shoporders', { connection: conn }); assert.deepEqual(shop.items.slice(0, 3).map((x: Row) => [x.id, x.waiting]), [['or_soon', 1], ['or_wait', 1], ['or_x149', 0]]); assert.equal(shop.items.length, 102); assert.equal(shop.more, false)
    assert.equal((await t.view('ID', 'channels', 'shoporders')).items[0].id, 'or_else', 'every shop together')
    const out = (id: string, state: string, at: number) => db.q("INSERT INTO outbox(id,entity,connection,op,ref,payload,state,next_at,at) VALUES(?,?,?,'publishAllocation',?,'{}',?,?,?)", id, e, conn, id, state, at, at)
    await db.batch([out('ob_old', 'manual', t.now - 9 * day), ...many(i => out('ob_x' + i, 'queued', t.now + i))]); assert.equal((await t.view('ID', 'channels', 'channels')).outbox[0].id, 'ob_old')
    // Returns: an old one waits. Of those that are done, the newest are shown.
    const back = (id: string, state: string, due: number) => db.q("INSERT INTO rma(id,entity,order_id,line,qty,reason,seal,state,value,due,at) VALUES(?,?,?,?,1,'x','sealed',?,1,?,?)", id, e, s.id, sold, state, due, due)
    await db.batch([back('rm_wait', 'requested', t.now + 999), ...many(i => back('rm_x' + i, 'refused', t.now - 9 * day + i))]); const returns = await t.view('ID', 'manager', 'returns'); assert.deepEqual(returns.items.slice(0, 2).map((x: Row) => x.id), ['rm_wait', 'rm_x149']); assert.equal(returns.items.length, 101); assert.equal(returns.more, false)
    // Cash: a difference that nobody has explained stands on top of 150 later shifts.
    const shift = (await db.one('SELECT * FROM shift WHERE entity=? LIMIT 1', e))!, till = (id: string, state: string, opened: number) => copy('shift', shift, { id, state, opened, closed: opened, expected: 5, counted: 1 })
    await db.batch([till('sf_old', 'variance', t.now - 9 * day), ...many(i => till('sf_x' + i, 'sealed', t.now + i))]); assert.equal((await t.view('ID', 'finance', 'shifts')).items[0].id, 'sf_old')
    // The sealed ones beyond the first 60 are reached by asking for more, by day and by store.
    const past = (q: Record<string, string> = {}, who: 'finance' | 'manager' = 'finance') => t.view('ID', who, 'shifts', q), first = await past(); assert.equal(first.more, true); assert.equal(first.items.filter((x: Row) => x.id.startsWith('sf_x')).length, 60)
    const whole = await past({ n: '500' }); assert.equal(whole.more, false); assert.equal(whole.items.filter((x: Row) => x.id.startsWith('sf_x')).length, 150)
    const before = new Date(t.now - 8 * day).toISOString().slice(0, 10); assert.deepEqual((await past({ until: before })).items.map((x: Row) => x.id), ['sf_old']); assert.equal((await past({ until: 'x' })).items.length, first.items.length)
    assert.equal((await past({ at: shift.location })).items.length, first.items.length); assert.equal((await past({ at: 'nowhere' })).items.length, 0)
    // Bills: the total covers all of them, and an order shows its own bill however old it is.
    const supplier = (await db.one("SELECT id FROM doc WHERE entity=? AND kind='supplier' LIMIT 1", e))!.id, bill = (id: string, amount: number, at: number, paid = false) => db.q('INSERT INTO supplier_invoice(id,entity,supplier,number,po,amount,due,at,paid) VALUES(?,?,?,?,?,?,?,?,?)', id, e, supplier, id, id === 'si_old' ? 'po_old' : 'po_new', amount, '2020-01-01', at, paid ? at : null)
    await db.batch([...['po_old', 'po_new'].map(id => db.q("INSERT INTO po(id,entity,supplier,number,state,currency) VALUES(?,?,?,?,'open','IDR')", id, e, supplier, id)), bill('si_old', 7, t.now - 99 * day, true), ...many(i => [bill('si_a' + i, 10, t.now + i), bill('si_b' + i, 10, t.now + i)]).flat(), bill('si_last', 10, t.now + 999)])
    const buy = await t.view('ID', 'buyer', 'purchasing'); assert.deepEqual(buy.unpaid, { n: 301, amount: 3010, late: 3010 }); assert.equal(buy.bills.length, 300); assert.equal(buy.orders.find((o: Row) => o.id === 'po_old').invoices.length, 1)
  } finally { await t.close() }
})

test('orders are found by store, payment and days, and lots by how soon they expire', async () => {
  const t = await open()
  try {
    const w = t.w.ID, H = 86400000, old = await t.sale('ID', w.sku.S01), late = await t.sale('ID', w.sku.S01), day = (await t.db.one('SELECT day FROM orders WHERE id=?', late.id))!.day as string, before = new Date(Date.parse(day) - 9 * H).toISOString().slice(0, 10); await t.db.batch([t.db.q("UPDATE orders SET day=?,pay='unpaid' WHERE id=?", before, old.id)])
    const list = async (p: Record<string, string>, who = 'manager') => (await t.view('ID', who, 'orders', p)).items.map((o: Row) => o.id)
    assert.deepEqual(await list({ from: before, to: before }), [old.id]); assert.deepEqual(await list({ from: day }), [late.id]); assert.deepEqual(await list({ to: before }), [old.id]); assert.deepEqual(await list({ pay: 'unpaid' }), [old.id]); assert.deepEqual(await list({ pay: 'due' }), [old.id]); assert.deepEqual(await list({ at: w.store, pay: 'paid', from: before, to: day }), [late.id]); assert.equal((await list({ from: 'yesterday' })).length, 2); assert.deepEqual(await list({ at: w.second! }, 'owner'), []); await refuses(t.view('ID', 'cashier', 'orders', { at: w.second! }), 'LOCATION')
    const lots = await t.db.all('SELECT id FROM lot WHERE entity=? AND id IN (SELECT lot FROM stock WHERE location=? AND qty>0) ORDER BY id LIMIT 3', w.entity, w.store), [a, b, c] = lots.map(l => l.id as string); await t.db.batch([t.db.q('UPDATE lot SET expiry=? WHERE entity=?', t.now + 400 * H, w.entity), t.db.q('UPDATE lot SET expiry=? WHERE id=?', t.now + 20 * H, a), t.db.q('UPDATE lot SET expiry=? WHERE id=?', t.now - H, b), t.db.q("UPDATE lot SET expiry=?,state='rejected' WHERE id=?", t.now + H, c)])
    const soon = async (p = {}) => (await t.view('ID', 'manager', 'lots', { state: 'soon', ...p })).items.map((l: Row) => l.id); assert.deepEqual(await soon(), [b, a], 'the soonest first'); assert.deepEqual(await soon({ at: w.store }), [b, a]); assert.equal((await t.view('ID', 'manager', 'lotsums')).soon, 2); assert.equal((await t.view('ID', 'manager', 'lotsums', { at: w.store })).soon, 2); assert.equal((await t.view('MY', 'manager', 'lotsums')).soon, (await t.view('MY', 'manager', 'lots', { state: 'soon' })).items.length)
  } finally { await t.close() }
})
test('an account and the sales behind a figure go on past their first rows, without a gap or a repeat', async () => {
  const t = await open()
  try {
    const w = t.w.ID, e = w.entity, db = t.db, ym = iso(t.now).slice(0, 7), n = 620, put = (sql: string, ...a: unknown[]) => db.batch([db.q(`WITH RECURSIVE i(x) AS (SELECT 1 UNION ALL SELECT x+1 FROM i WHERE x<${n}) ` + sql, ...a)])
    await put("INSERT INTO journal(id,entity,day,ref,memo,at) SELECT printf('jx%04d',x),?1,?2,'test:'||x,'Test',CAST(?3 AS INTEGER) FROM i", e, iso(t.now), t.now)
    await put("INSERT INTO journal_line(journal,n,account,amount,currency) SELECT printf('jx%04d',x),1,'test_long',x,'IDR' FROM i")
    const sale = await t.sale('ID', w.sku.S01), line = (await db.one('SELECT id FROM order_line WHERE order_id=?', sale.id))!.id, cols = (await db.all("SELECT name FROM pragma_table_info('order_line')")).map(x => x.name as string)
    await put(`INSERT INTO order_line(${cols.join(',')}) SELECT ${cols.map(c => c === 'id' ? "printf('lx%04d',x)" : 'l.' + c).join(',')} FROM order_line l CROSS JOIN i WHERE l.id=?1`, line)
    for (const [view, q, first, total] of [['ledger', { account: 'test_long', ym }, 300, n], ['report.lines', { channel: 'pos' }, 200, n + 1]] as const) {
      const page = await t.view('ID', 'finance', view, q); assert.equal(page.items.length, first); assert.equal(page.more, true); const full = await t.view('ID', 'finance', view, { ...q, n: '1000' }); assert.equal(full.items.length, total); assert(!('more' in full))
      const parts: string[] = []; for (let more = true; more;) { const x = await t.view('ID', 'finance', view, { ...q, n: '500', skip: String(parts.length) }); parts.push(...x.items.map((r: Row) => r.id)); more = !!x.more } assert.deepEqual(parts, full.items.map((r: Row) => r.id)); assert.equal(new Set(parts).size, total)
    }
  } finally { await t.close() }
})
test('payments to check, the orders of one customer and codes to settle say when there are more', async () => {
  const t = await open()
  try {
    const w = t.w.ID, e = w.entity, db = t.db, clone = async (table: string, id: string, n: number, set: Record<string, string> = {}) => { const cols = (await db.all(`SELECT name FROM pragma_table_info('${table}')`)).map(x => x.name as string); await db.batch([db.q(`WITH RECURSIVE i(x) AS (SELECT 1 UNION ALL SELECT x+1 FROM i WHERE x<${n}) INSERT INTO ${table}(${cols.join(',')}) SELECT ${cols.map(c => c === 'id' ? "'cl_'||x" : set[c] ?? 'o.' + c).join(',')} FROM ${table} o CROSS JOIN i WHERE o.id=?1`, id)]) }
    const sale = await t.sale('ID', w.sku.S01); await db.batch([db.q("INSERT INTO customer(id,entity,name,at) VALUES('cu_many',?,'Many',1)", e)])
    await clone('orders', sale.id, 90, { number: "'C-'||x", customer: "'cu_many'", lookup_hash: 'NULL', at: 'o.at+x' })
    await clone('tender', (await db.one('SELECT id FROM tender WHERE order_id=?', sale.id))!.id, 90, { state: "'review'", reference: "'CL-'||x", order_id: 'NULL', note: "'unverified'", at: 'o.at+x' })
    const alias = (await db.one('SELECT id FROM alias WHERE entity=? LIMIT 1', e))!.id; await clone('alias', alias, 130, { state: "'review'", value: "'dup'||x" })
    for (const [who, view, q, list, first, total] of [['finance', 'tenders', {}, 'review', 60, 90], ['care', 'customer', { id: 'cu_many' }, 'orders', 40, 90], ['owner', 'aliases', {}, 'items', 100, 130]] as const) {
      const x = await t.view('ID', who, view, q), full = await t.view('ID', who, view, { ...q, n: '200' }); assert.equal(x[list].length, first, view); assert.equal(x.more, true, view); assert.equal(full[list].length, total, view); assert(!('more' in full), view); assert.deepEqual(full[list].slice(0, first).map((r: Row) => r.id), x[list].map((r: Row) => r.id))
    }
  } finally { await t.close() }
})
test('the audit trail is narrowed by person, work and day, and says how far back it looked', async () => {
  const t = await open()
  try {
    const w = t.w.ID, db = t.db, who = w.who.warehouse.person, H = 3600000
    for (const op of [...Object.keys(registry), 'staff.grants', 'session.start', 'data.export', 'approval.request']) assert.equal(Object.values(auditAreas).filter(a => a.includes(op.split('.')[0])).length, 1, op)
    // One entry long ago, then 12,000 of the other market, then today's.
    const old = t.now - 20 * 24 * H, put = (n: number, from: number, entity: string, person: string, op: string, at: number, step: number) => db.batch([db.q(`WITH RECURSIVE i(x) AS (SELECT 0 UNION ALL SELECT x+1 FROM i WHERE x<${n - 1}) INSERT INTO audit(id,at,entity,person,op,object) SELECT 'az_'||(${from}+x),CAST(?1 AS INTEGER)+x*${step},?2,?3,?4,'thing' FROM i`, at, entity, person, op)])
    const first = (await db.one('SELECT min(at) at FROM audit'))!.at as number; assert(first > old, 'the seed is newer')
    const base = t.now + 24 * H; await put(1, 0, w.entity, 'pr_rare', 'price.set', base, 1); await put(12000, 1, t.w.MY.entity, 'pr_busy', 'order.create', base + 20 * H, 1000); await put(70, 13000, w.entity, who, 'lot.hold', base + 40 * H, 1000); t.now = base + 50 * H
    const see = (p: Record<string, string>) => t.view('ID', 'owner', 'audit', p), top = await see({ person: who, area: 'stock' }); assert.equal(top.items.length, 60); assert(top.items.every((x: Row) => x.person === who && x.op === 'lot.hold')); assert(top.people.some((x: Row) => x.id === who && x.name))
    const rest = await see({ person: who, area: 'stock', before: String(top.next) }); assert.equal(rest.items.filter((x: Row) => x.object === 'thing').length, 10)
    // A rare person takes several steps, each of them bounded and honest about where it stopped.
    let steps = 0, x = await see({ person: 'pr_rare' }); assert.equal(x.items.length, 0); assert(x.looked && x.next); while (!x.items.length && x.next) { x = await see({ person: 'pr_rare', before: String(x.next) }); assert(++steps < 5) } assert.equal(x.items[0].op, 'price.set'); assert.equal(steps, 2)
    const day = iso(base + 7 * H), upto = await see({ until: day }); assert.equal(upto.items[0].person, 'pr_rare', 'the last entry of that day, not of a later one'); assert(upto.items.every((y: Row) => y.at < Date.parse(day) + 17 * H)); assert.equal((await see({ until: '2020-01-01' })).items.length, 0); assert((await see({ until: 'soon' })).items.length > 0)
    assert.equal((await see({ object: 'thing', person: 'pr_rare' })).items.length, 1); assert.equal((await see({ object: 'thing', area: 'finance' })).items.length, 0); assert.equal((await see({ person: 'pr_busy' })).items.length, 0, 'the other market stays out')
  } finally { await t.close() }
})
test('an account shows when it was last used, also after its session is gone', async () => {
  const t = await open()
  try {
    const w = t.w.ID, db = t.db, who = w.who.warehouse.staff, used = async (m: 'ID' | 'MY' = 'ID') => (await t.view(m, 'owner', 'staff')).items.find((s: Row) => s.id === who)?.used
    await db.batch([db.q('DELETE FROM session WHERE staff=?', who), db.q("INSERT INTO audit(id,at,entity,person,op,object) VALUES('a_in',?,?,?,'session.start',?),('a_later',?,?,'x','staff.grants',?)", t.now - 9000, w.entity, w.who.warehouse.person, who, t.now, w.entity, who)]); assert.equal(await used(), t.now - 9000)
    await db.batch([db.q("INSERT INTO session(hash,staff,created,expires,seen) VALUES('h_x',?,1,?,?)", who, t.now + 9000, t.now - 50)]); assert.equal(await used(), t.now - 50); assert.equal(await used('MY'), undefined)
  } finally { await t.close() }
})
test('a lot sold to many people shows every order and movement on request', async () => {
  const t = await open()
  try {
    const w = t.w.ID, e = w.entity, db = t.db, lot = w.lot.S01, s = await t.sale('ID', w.sku.S01), line = (await db.one('SELECT id FROM order_line WHERE order_id=?', s.id))!.id
    await db.batch(Array.from({ length: 150 }, (_, i) => [db.q("INSERT INTO orders(id,entity,number,channel,origin,location,fulfil,day,currency,total,state,pay,person,at) VALUES(?,?,?,'web','web',?,'pickup','2026-12-09','IDR',5,'done','paid','test',?)", 'or_l' + i, e, 'L-' + i, w.store, t.now + 1000 + i), ...['a', 'b'].map(k => db.q("INSERT INTO hold(id,entity,order_id,line,lot,location,qty,state) VALUES(?,?,?,?,?,?,1,'done')", 'hl_' + i + k, e, 'or_l' + i, line, lot, w.store)), db.q("INSERT INTO movement(entity,lot,qty,to_loc,to_bucket,reason,ref,person,at) VALUES(?,?,1,?,'available','test',?,'test',?)", e, lot, w.store, 'mv' + i, t.now + i)]).flat())
    for (const [view, key] of [['lot', 'id'], ['trace', 'lot']] as const) {
      const short = await t.view('ID', 'safety', view, { [key]: lot }), all = await t.view('ID', 'safety', view, { [key]: lot, n: '900' })
      assert.deepEqual([short.orders.length, short.more, short.movements.length, short.moved, short.orders[0].id, short.orders[0].qty], [100, true, 100, true, 'or_l149', 2]); assert.deepEqual([all.more, all.moved], [false, false])
      assert.equal(all.orders.filter((o: Row) => o.id.startsWith('or_l')).length, 150); assert.equal(all.movements.filter((m: Row) => m.reason === 'test').length, 150)
    }
  } finally { await t.close() }
})
test('visits of any day open, a full schedule never hides guests, and old visits cost no reads', async () => {
  const t = await open()
  try {
    const w = t.w.ID, day = 86400000, H = 3600000, { seal } = await import('../server/core.ts'), { meter } = await import('../server/core.ts'), name = await seal(t.env, 'contact', 'Example guest'), see = (q: Record<string, string> = {}) => t.view('ID', 'manager', 'visits', q)
    const add = (id: string, starts: number, guests: number, store = w.store) => [t.db.q("INSERT INTO slot(id,entity,location,service,starts,langs,operator,capacity) VALUES(?,?,?,'consultation',?,'0','',50)", id, w.entity, store, starts), ...Array.from({ length: guests }, (_, i) => t.db.q("INSERT INTO booking(id,entity,slot,token_hash,name,state,at) VALUES(?,?,?,?,?,'confirmed',?)", id + '_' + i, w.entity, id, id + '_' + i, name, i))]
    const cost = async () => { const was = meter.read; await see(); return meter.read - was }, young = await cost(); for (let k = 0; k < 6; k++) await t.db.batch(Array.from({ length: 300 }, (_, i) => add(`sl_o${k}_${i}`, t.now - (8 + k) * day - i * 60000, 1)).flat()); assert.ok(await cost() <= young + 50, 'old visits are read again')
    // The hour before midnight belongs to that day by the clock of the store.
    const past = await see({ day: new Date(t.now - 9 * day).toISOString().slice(0, 10) }); assert.ok(past.slots.length > 0); assert.equal(past.bookings.length, past.slots.length); assert.equal(past.cut, false); assert.equal(past.bookings[0].name, 'Example guest')
    for (let i = 0; i < 10; i++) await t.db.batch(add('sl_n' + i, t.now + day + i * H, 50)); const full = await see(), got = full.slots.filter((s: Row) => s.id.startsWith('sl_n')); assert.equal(full.cut, true); assert.ok(got.length > 5 && got.length < 9)
    for (const s of got) assert.equal(full.bookings.filter((b: Row) => b.slot === s.id).length, 50); assert.equal((await see({ at: w.second! })).bookings.length, 0)
  } finally { await t.close() }
})
