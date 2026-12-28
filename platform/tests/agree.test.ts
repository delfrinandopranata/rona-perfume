// Stock, payments and books have to give the same answer however a day goes. Longer runs: node platform/tests/days.ts
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { disagree, days } from './days.ts'
import { open, refuses } from './rig.ts'

for (const [seed, m] of [[4, 'ID'], [11, 'MY']] as const) test(`R034 R060 R112 stock, payments and books agree through a random day in ${m}`, async () => {
  const r = await days(seed, 160, m); assert.deepEqual(r.found, [], r.log.slice(-8).join('\n')); assert(Object.values(r.did).reduce((a, x) => a + x[0], 0) > 70, 'too little happened')
})
test('R055 goods can come back when the buyer earned points that do not divide evenly', async () => {
  const t = await open(), w = t.w.ID
  try {
    const { o, q } = await t.web('ID', [{ sku: w.sku.S01, qty: 3 }], {}, { contact: 'points@example.test', contact_kind: 'email', name: 'Buyer' }); await t.pay('ID', o.id, q.total); await t.pick('ID', o.id); await t.do('ID', 'manager', 'order.collect', { order: o.id, exception: 'Known' })
    const line = (await t.db.one('SELECT id FROM order_line WHERE order_id=?', o.id))!.id, points = async () => (await t.db.one('SELECT sum(delta) n FROM points WHERE entity=?', w.entity))!.n, earned = await points(); assert(earned % 3, 'the share has to be uneven')
    for (let i = 0; i < 3; i++) { const r = await t.do('ID', 'manager', 'rma.open', { order: o.id, line, qty: 1, reason: 'Unwanted', seal: 'sealed' }); await t.do('ID', 'warehouse', 'rma.receive', { id: r.id, lot: w.lot.S01, location: w.store, seal: 'sealed' }) }
    assert.equal(await points(), 0); assert.deepEqual(await disagree(t, 'ID'), [])
  } finally { await t.close() }
})
test('R037 two merges allowed at the same moment leave one profile that holds the points once', async () => {
  const t = await open(), w = t.w.MY, make = async (n: number) => { const { o, q } = await t.web('MY', [{ sku: w.sku.S01, qty: 1 }], {}, { contact: `twin${n}@example.test`, contact_kind: 'email', name: 'Buyer' }); await t.pay('MY', o.id, q.total); await t.pick('MY', o.id); await t.do('MY', 'manager', 'order.collect', { order: o.id, exception: 'Known' }); const id = (await t.db.one('SELECT customer FROM orders WHERE id=?', o.id))!.customer as string; await t.do('MY', 'manager', 'customer.verify', { id, evidence: 'Seen' }); return id }
  try {
    const a = await make(1), b = await make(2), points = (await t.db.one('SELECT sum(delta) n FROM points WHERE entity=?', w.entity))!.n; assert(points > 0)
    const asks = [[a, b], [b, a]].map(([from, into]) => t.do('MY', 'care', 'customer.merge', { from, into, evidence: 'Same person' })), done = await Promise.allSettled((await Promise.all(asks)).map(x => t.do('MY', 'manager', 'approval.decide', { id: x.pending, accept: true, reason: 'Checked' })))
    assert.deepEqual(done.map(x => x.status).sort(), ['fulfilled', 'rejected']); assert.equal((done.find(x => x.status === 'rejected') as PromiseRejectedResult).reason.code, 'CUSTOMER')
    const left = await t.db.all("SELECT id FROM customer WHERE entity=? AND state='active'", w.entity); assert.equal(left.length, 1); assert.equal((await t.db.one('SELECT sum(delta) n FROM points WHERE customer=?', left[0].id))!.n, points); assert.deepEqual(await disagree(t, 'MY'), [])
  } finally { await t.close() }
})
test('goods beyond what a purchase order waits for are refused in words, also when two people receive at once', async () => {
  const t = await open(), w = t.w.ID, po = (await t.do('ID', 'buyer', 'po.save', { supplier: w.doc['supplier.ember'], lines: [{ sku: w.sku.P01, ordered: 10, unit_cost: 500 }] })).id
  const get = (code: string, good: number) => t.do('ID', 'warehouse', 'lot.receive', { location: w.warehouse, sku: w.sku.P01, code, po, ownership: 'purchased', expiry: '2028-06-01', good, damaged: 0 })
  try {
    await refuses(get('A', 11), 'OVER_ORDER'); const two = await Promise.allSettled([get('B', 6), get('C', 6)]); assert.deepEqual(two.map(x => x.status === 'fulfilled' ? 'in' : x.reason.code).sort(), ['OVER_ORDER', 'in']); await get('D', 4); assert.deepEqual(await disagree(t, 'ID'), [])
  } finally { await t.close() }
})
test('R112 the stock check leaves out open testers and waiting returns, and a month keeps its own value', async () => {
  const t = await open(), w = t.w.ID, gap = async (ym: string) => { const b = await t.view('ID', 'finance', 'books', { ym }); return [b.at_report.stock_at_cost, b.at_report.stock_at_cost - b.ledger_stock] }
  try {
    await t.do('ID', 'manager', 'tester.open', { location: w.store, lot: w.lot.S01, check_days: 30 }); const s = await t.sale('ID', w.sku.S02), line = (await t.db.one('SELECT id FROM order_line WHERE order_id=?', s.id))!.id
    const r = await t.do('ID', 'manager', 'rma.open', { order: s.id, line, qty: 1, reason: 'Unwanted', seal: 'opened' }); await t.do('ID', 'warehouse', 'rma.receive', { id: r.id, lot: w.lot.S02, location: w.store, seal: 'opened' })
    const [december, off] = await gap('2026-12'); assert.equal(off, 0); await t.do('ID', 'safety', 'recall.open', { lot: w.lot.S01, reason: 'Loose cap' }); assert.equal((await gap('2026-12'))[1], 0, 'a recalled tester was already an expense')
    t.now = Date.parse('2027-01-05T04:00:00Z'); await t.sale('ID', w.sku.S02); assert.deepEqual(await gap('2026-12'), [december, 0], 'a sale in January changed December'); assert.deepEqual((await gap('2027-01'))[1], 0)
    await t.db.batch([t.db.q("UPDATE stock SET qty=qty-1 WHERE lot=? AND bucket='available'", w.lot.S02)]); assert.notEqual((await gap('2027-01'))[1], 0, 'a real difference still shows')
  } finally { await t.close() }
})
test('R112 a download holds the whole month, page after page, and nothing of another month', async () => {
  const t = await open(), w = t.w.ID, take = async (table: string, month: string) => { const rows: any[] = []; let after = '', n = 0; do { const r = await t.view('ID', 'finance', 'export', { table, month, after }); rows.push(...r.rows); after = r.next ?? ''; n++ } while (after); return { rows, n } }
  try {
    const many = JSON.stringify(Array.from({ length: 1100 }, (_, i) => i)); await t.db.batch([t.db.q("INSERT INTO journal(id,entity,day,ref,memo,at) SELECT 'j_many'||value,?,'2026-10-'||printf('%02d',1+value%28),'many:'||value,'Made up',1 FROM json_each(?)", w.entity, many), t.db.q("INSERT INTO journal_line(journal,n,account,amount,currency) SELECT 'j_many'||j.value,s.value,CASE s.value WHEN 1 THEN 'cash' ELSE 'safe' END,CASE s.value WHEN 1 THEN 5 ELSE -5 END,'IDR' FROM json_each(?) j,json_each('[1,2]') s", many)])
    const x = await take('journal', '2026-10'); assert.equal(x.rows.length, 2200); assert.equal(new Set(x.rows.map(r => r.ref + r.account)).size, 2200); assert(x.n > 2)
    await t.sale('ID', w.sku.S01); assert.equal((await take('orders', '2026-12')).rows.length, 1); assert.equal((await take('orders', '2026-10')).rows.length, 0); assert((await take('journal', '2026-12')).rows.every(r => r.day.startsWith('2026-12')))
    for (const p of [{ month: '2026-13', after: '' }, { month: '2026-10', after: 'here:2026-09-01|' }]) await assert.rejects(t.view('ID', 'finance', 'export', { table: 'journal', ...p }), (e: any) => e.code === 'INPUT')
  } finally { await t.close() }
})
