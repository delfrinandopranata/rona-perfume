// Order lines, storefronts, shared pools and payouts. Requirements R072 to R088.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { T0, iso, refuses } from './rig.ts'
import { conn, csv, fresh, line, live, load, real, t, vendor } from './channel-rig.ts'
import { transports } from '../server/adapters.ts'
import { dispatch, hear, pull } from '../server/jobs.ts'
import { Fail, meter } from '../server/core.ts'
import { applyImport } from '../server/commands/channels.ts'
import type { Row } from '../server/core.ts'

test('R072 and R086 platform subsidy is not counted twice, one rupiah stays visible, unknown lines are not revenue', async () => {
  await fresh(); await load('ID', 'shopee-id', ['shopee-id,alpha,E1,1,I1,1,389000,IDR,,,,1,new,']); const c = t.w.ID.conn['shopee-id'], rev = await t.account('ID', 'revenue')
  const r = await t.do('ID', 'finance', 'statement.import', { connection: c, ext: 'W1', day: iso(t.now), declared: 380001, lines: [{ order: 'E1', kind: 'item_gross', amount: 389000 }, { order: 'E1', kind: 'platform_reimbursement', amount: 5000 }, { order: 'E1', kind: 'commission', amount: -14000 }, { order: 'E1', kind: 'shopee:new', amount: -1 }] })
  assert.equal(r.difference, 2); assert.equal(await t.account('ID', 'revenue'), rev); assert.equal(await t.account('ID', 'suspense'), -4999); const s = await t.view('ID', 'finance', 'settlements'); const paid = (await t.view('ID', 'finance', 'payoutorders')).items[0]; assert.equal(paid.settled - paid.due, 5000); assert(s.variances.some((v: Row) => v.kind === 'statement_net' && v.amount === 2)); await t.balanced()
})
test('R074 only the unconfirmed item is sent again', async () => {
  await fresh(); vendor('lazada', 'alpha', 'ID'); await live('ID', 'lazada-id'); const pool = (await conn('ID', 'lazada-id')).pool; await t.do('ID', 'channels', 'listing.save', { connection: t.w.ID.conn['lazada-id'], item: 'I9', title: 'Sela', sku: t.w.ID.sku.S02, volume_ul: 30000 })
  const sent: string[] = [], got: Record<string, number> = {}, f = transports.lazada!; let block = true; f.publishAllocation = async (_c, i, _v, q) => { sent.push(i); if (i === 'I9' && block) throw new Fail('VENDOR_REFUSED'); got[i] = q; return { receipt: '' } }; f.readAllocation = async (_c, i) => got[i] ?? 0
  for (const k of ['S01', 'S02']) await t.do('ID', 'channels', 'allocation.set', { sku: t.w.ID.sku[k], location: t.w.ID.store, slice: pool, target: 3, reason: 'Test' }); await dispatch(t.env, t.now); block = false; t.now += 3600000; await dispatch(t.env, t.now); assert.deepEqual(sent.sort(), ['I2', 'I9', 'I9']); assert.deepEqual(got, { I2: 3, I9: 3 })
})
test('R075 cancelling one of two items keeps the other reserved', async () => {
  await fresh(); await load('ID', 'lazada-id', ['lazada-id,alpha,Q1,1,I2,1,389000,IDR,,,,1,new,', 'lazada-id,alpha,Q1,2,I2,1,389000,IDR,,,,1,new,']); await load('ID', 'lazada-id', ['lazada-id,alpha,Q1,1,I2,1,389000,IDR,,,,2,cancelled,']); assert.equal(await t.qty(t.w.ID.lot.S01, 'reserved'), 1); assert.equal((await t.db.one("SELECT o.state FROM orders o JOIN ext_line e ON e.order_id=o.id WHERE e.ext_order='Q1' LIMIT 1"))!.state, 'open')
})
test('R076, R084 and R085 late charges, split payment and restatement', async () => {
  const c = t.w.ID.conn['lazada-id'], imp = (ext: string, day: string, declared: number, lines: Row[]) => t.do('ID', 'finance', 'statement.import', { connection: c, ext, day, declared, lines }), order = async () => (await t.view('ID', 'finance', 'payoutorders')).items[0], d = iso(t.now)
  const a = [{ order: 'Q1', line: '2', kind: 'item_gross', amount: 200000 }]; await imp('Z1', d, 200000, a); assert.equal((await order()).closed, false); await imp('Z2', d, 189000, [{ order: 'Q1', line: '2', kind: 'item_gross', amount: 189000 }]); assert.equal((await order()).closed, true)
  await imp('Z3', '2026-12-20', -7000, [{ order: 'Q1', line: '2', kind: 'carrier_fee', amount: -7000 }]); const late = (await t.db.one("SELECT l.*,s.day FROM statement_line l JOIN statement s ON s.id=l.statement WHERE s.ext='Z3'"))!; assert.deepEqual([late.note, late.day, !!late.order_id], ['late adjustment', '2026-12-20', true])
  const cash = await t.account('ID', 'clearing:marketplace'), z = await imp('Z1', d, 199000, [{ ...a[0], amount: 199000 }]); assert.equal(z.rev, 2); assert.equal(await t.account('ID', 'clearing:marketplace'), cash - 1000); assert.equal((await imp('Z1', d, 200000, a)).repeat, true); assert.equal((await imp('Z1', d, 199000, [{ ...a[0], amount: 199000 }])).repeat, true); assert.equal(await t.account('ID', 'clearing:marketplace'), cash - 1000); await t.balanced()
})
test('R077 and R079 an unnamed storefront is held; the two storefronts stay separate', async () => {
  await fresh(); const v = vendor('tiktok', 'alpha', 'ID'); await live('ID', 'tokopedia-id', 'limited', 'tiktok'); v.orders = [{ ext: '57', origin: '', currency: 'IDR', lines: [line('1', { item: 'I3' })] }]; await pull(t.env, t.now); assert.equal((await t.db.one('SELECT state FROM inbox'))!.state, 'review'); assert.equal(await t.qty(t.w.ID.lot.S01, 'reserved'), 0)
  await load('ID', 'tiktok-id', ['tiktok-id,alpha,T1,1,I4,1,389000,IDR,,,,1,new,']); await load('ID', 'tokopedia-id', ['tokopedia-id,alpha,T2,1,I3,1,389000,IDR,,,creator_a,1,new,']); const o = (await t.view('ID', 'channels', 'shoporders')).items; assert.deepEqual(o.map((x: Row) => [x.origin, x.attribution]).sort(), [['tiktok', 'unknown'], ['tokopedia', 'creator_a']])
  await refuses(t.do('MY', 'channels', 'connection.create', { route: 'tiktok-id', shop: 'alpha', location: t.w.MY.store, owner: 'x' }), 'MARKET')
})
test('R078 a proven old order number reserves once; an unproven one waits', async () => {
  await fresh(); const c = t.w.ID.conn['tokopedia-id'], alias = (a: string, verified: boolean) => t.do('ID', 'channels', 'alias.order', { connection: c, alias: a, canonical: 'NEW' + a, verified, evidence: 'Seller record' }), row = (o: string) => `tokopedia-id,alpha,${o},1,I3,1,389000,IDR,,,,1,new,`
  await alias('8', true); await load('ID', 'tokopedia-id', [row('8')]); await load('ID', 'tokopedia-id', [row('NEW8')]); assert.equal(await t.qty(t.w.ID.lot.S01, 'reserved'), 1); await alias('9', false); assert.deepEqual((await load('ID', 'tokopedia-id', [row('9')])).outcomes, { 'held:ALIAS_REVIEW': 1 })
})
test('R080 mirrored storefronts share one slice, and a disagreement stops both until it is closed', async () => {
  await fresh(); const pool = (await conn('ID', 'tokopedia-id')).pool; assert.equal((await conn('ID', 'tiktok-id')).pool, pool); const set = (n: number) => t.do('ID', 'channels', 'allocation.set', { sku: t.w.ID.sku.S01, location: t.w.ID.store, slice: pool, target: n, reason: 'Test' })
  await set(6); assert.equal((await t.db.one("SELECT count(*) n FROM outbox"))!.n, 1); await load('ID', 'tokopedia-id', ['tokopedia-id,alpha,Z,1,I3,1,389000,IDR,,,,1,new,']); await load('ID', 'tokopedia-id', ['tokopedia-id,alpha,Z,1,I3,2,389000,IDR,,,,2,new,'])
  assert.equal((await t.db.one('SELECT state FROM outbox'))!.state, 'blocked'); await refuses(set(4), 'POOL_CONFLICT'); await refuses(t.do('ID', 'channels', 'connection.retry', { id: t.w.ID.conn['tiktok-id'], reason: 'x' }), 'POOL_CONFLICT')
  const shops = (await t.view('ID', 'channels', 'channels')).connections, stop = shops.find((x: Row) => x.route === 'tiktok-id').stopped; assert(stop); assert.equal(shops.find((x: Row) => x.route === 'shopee-id').stopped, null)
  const d = (await t.db.one('SELECT * FROM doc WHERE id=?', stop))!; await t.do('ID', 'channels', 'doc.save', { id: stop, rev: d.rev, kind: 'issue', subject: d.subject, data: { ...JSON.parse(d.data), outcome: 'Compared in seller centre' } }); const rev = (await t.db.one('SELECT rev FROM doc WHERE id=?', stop))!.rev; await t.do('ID', 'channels', 'doc.move', { id: stop, rev, to: 'closed', reason: 'Compared' }); await set(4)
})
test('R081 and R082 Blibli: no Malaysia, no API without registration, no guessed pickup point', async () => {
  await fresh(); await refuses(t.do('MY', 'channels', 'connection.create', { route: 'blibli-id', shop: 'b', location: t.w.MY.store, owner: 'x' }), 'MARKET'); await refuses(t.do('ID', 'channels', 'connection.test', { id: t.w.ID.conn['blibli-id'] }), 'TRANSPORT_UNAVAILABLE'); assert.deepEqual(real.blibli!.missing!({ env: t.env, now: 0 }, 'MY'), ['ID'])
  assert.deepEqual((await load('ID', 'blibli-id', ['blibli-id,alpha,B1,1,I5,1,389000,IDR,,PP-9,,1,new,'])).outcomes, { 'held:PICKUP_POINT': 1 }); assert.equal(await t.qty(t.w.ID.lot.S01, 'reserved'), 0)
})
test('R083 a repeated page in another order adds no picks, and a cancelled line cannot be picked', async () => {
  await fresh(); const r = (l: number, rev = 1, st = 'new') => `blibli-id,alpha,B2,${l},I5,1,389000,IDR,,PP-1,,${rev},${st},`; await load('ID', 'blibli-id', [r(1), r(2)]); await load('ID', 'blibli-id', [r(2), r(1)]); assert.equal(await t.qty(t.w.ID.lot.S01, 'reserved'), 2)
  const o = (await t.db.one("SELECT order_id FROM ext_line WHERE ext_order='B2' LIMIT 1"))!.order_id, h = await t.db.all("SELECT h.id FROM hold h WHERE order_id=?", o); const gone = await load('ID', 'blibli-id', [r(1, 2, 'cancelled'), r(2, 2, 'cancelled')]); assert.deepEqual(gone.outcomes, { cancelled: 2 }); assert.equal((await t.db.one('SELECT state FROM orders WHERE id=?', o))!.state, 'cancelled'); assert.equal(await t.qty(t.w.ID.lot.S01, 'reserved'), 0); const bar = (await t.db.one("SELECT value FROM alias WHERE target=? AND kind='barcode'", t.w.ID.sku.S01))!.value, code = (await t.db.one('SELECT code FROM lot WHERE id=?', t.w.ID.lot.S01))!.code
  await assert.rejects(t.do('ID', 'warehouse', 'pick.confirm', { order: o, items: h.map(x => ({ hold: x.id, lot_code: code, barcode: bar, seal_ok: true, leak_ok: true })) })); assert.equal(await t.qty(t.w.ID.lot.S01, 'picked'), 0)
})
test('R087 a cleared order can still wait for cash', async () => {
  await fresh(); await load('MY', 'shopee-my', ['shopee-my,beta,C1,1,M1,1,11900,MYR,,,,1,new,']); const s = await t.do('MY', 'finance', 'statement.import', { connection: t.w.MY.conn['shopee-my'], ext: 'P1', day: iso(t.now), declared: 11900, lines: [{ order: 'C1', kind: 'item_gross', amount: 11900 }] }); let v = await t.view('MY', 'finance', 'settlements'); assert.equal((await t.view('MY', 'finance', 'payoutorders')).items[0].closed, true); assert.equal((await t.view('MY', 'finance', 'payoutorders', { open: '1' })).items.length, 0); assert.equal(v.statements[0].banked, 0)
  await t.do('MY', 'finance', 'bank.import', { account: 'MAIN', rows: [{ reference: 'D1', amount: 5000, day: iso(t.now) }, { reference: 'D2', amount: 6900, day: iso(t.now) }] }); v = await t.view('MY', 'finance', 'settlements'); for (const b of v.bank) await t.do('MY', 'finance', 'bank.match', { bank: b.id, targets: [{ kind: 'statement', id: s.id, amount: b.amount }] }); v = await t.view('MY', 'finance', 'settlements'); assert.equal(v.statements[0].banked, 11900); assert.equal(await t.account('MY', 'clearing:marketplace'), 0)
})
test('R088 margin by store, house, cohort and SKU; a return changes the cohort, not the sale', async () => {
  await fresh(); const s = await t.sale('ID', t.w.ID.sku.S01, 2); await t.sale('MY', t.w.MY.sku.S01); const before = await t.view('ID', 'finance', 'margin'), my = await t.view('MY', 'finance', 'margin'); assert.equal(before.currency, 'IDR'); assert.equal(my.currency, 'MYR'); assert.equal(before.sku[0].units, 2); assert.equal(before.sku[0].cost, 240000)
  for (const k of ['store', 'house', 'cohort', 'sku']) assert.equal(before[k].reduce((a: number, g: Row) => a + g.margin, 0), before.sku[0].margin, k)
  const o = (await t.db.one("SELECT l.*,o.id oid FROM order_line l JOIN orders o ON o.id=l.order_id WHERE o.entity=?", t.w.ID.entity))!, snap = JSON.stringify([o.net, o.tax, o.snapshot]); void s
  const r = await t.do('ID', 'manager', 'rma.open', { order: o.oid, line: o.id, qty: 1, reason: 'Changed mind', seal: 'sealed' }); await t.do('ID', 'manager', 'rma.receive', { id: r.id, lot: t.w.ID.lot.S01, location: t.w.ID.store, seal: 'sealed' }); await t.do('ID', 'manager', 'rma.close', { id: r.id, disposition: 'restock', location: t.w.ID.store, reason: 'Sealed' })
  const now = await t.view('ID', 'finance', 'margin'); assert.equal(now.cohort[0].returned, 1); assert.equal(now.cohort[0].cost, 120000); assert(Math.abs(now.cohort[0].margin * 2 - before.cohort[0].margin) <= 1, 'half, give or take one rupiah of tax rounding'); const l = (await t.db.one('SELECT * FROM order_line WHERE id=?', o.id))!; assert.equal(JSON.stringify([l.net, l.tax, l.snapshot]), snap); await refuses(t.view('ID', 'channels', 'margin'), 'FORBIDDEN')
})
test('payout previews book nothing and need the statement right', async () => {
  await fresh(); vendor('lazada', 'alpha', 'ID'); const id = await live('ID', 'lazada-id'); transports.lazada!.statements = async () => ({ statements: [{ ext: 'lzd.1', day: iso(T0), declared: 5, lines: [{ order: 'none', line: '', kind: 'unclassified', amount: 5 }] }], cursor: '', more: false }); const p = { connection: id, from: '2026-12-01', to: '2026-12-07' }
  const r = await t.view('ID', 'finance', 'payouts', p); assert.equal(r.statements[0].imported, false); assert.equal((await t.db.one('SELECT count(*) n FROM statement'))!.n, 0); await t.do('ID', 'channels', 'connection.mode', { id, to: 'read', ops: ['order_read'], reason: 'Back to reading' }); await refuses(t.view('ID', 'finance', 'payouts', p), 'OPERATION_NOT_GRANTED'); await refuses(t.view('MY', 'finance', 'payouts', p), 'CONNECTION')
})
test('R071 R082 a cancellation of another quantity and a Blibli line without its pickup point wait for a person', async () => {
  await fresh(); const row = (units: number, rev: number, status: string) => `shopee-id,alpha,Q1,1,I1,${units},389000,IDR,,,,${rev},${status},`; await load('ID', 'shopee-id', [row(3, 1, 'new')])
  const held = async () => (await t.db.one("SELECT COALESCE(sum(qty),0) n FROM hold WHERE state='held'"))!.n
  assert.deepEqual((await load('ID', 'shopee-id', [row(1, 2, 'cancelled')])).outcomes, { 'held:PARTIAL_CANCEL': 1 }); assert.equal(await held(), 3); assert.deepEqual((await load('ID', 'shopee-id', [row(3, 3, 'cancelled')])).outcomes, { cancelled: 1 }); assert.equal(await held(), 0)
  assert.deepEqual((await load('ID', 'blibli-id', ['blibli-id,alpha,Q2,1,I5,1,389000,IDR,,,,1,new,'])).outcomes, { 'held:PICKUP_POINT': 1 }); assert.equal(await held(), 0)
})
test('X09 a 40-line order is taken in and cancelled inside the free call limit', async () => {
  await fresh(); const rows = (rev: number, status: string) => Array.from({ length: 40 }, (_, i) => `shopee-id,alpha,BIG,${i + 1},I1,1,389000,IDR,,,,${rev},${status},`)
  for (const [rev, status, outcome] of [[1, 'new', 'accepted:oversell'], [2, 'cancelled', 'cancelled']] as const) { const b = await t.do('ID', 'channels', 'import.stage', { connection: t.w.ID.conn['shopee-id'], csv: csv(rows(rev, status)) }), from = meter.calls; assert.deepEqual((await applyImport(t.env, t.w.ID.who.channels, b.id, t.now)).outcomes.map((o: Row) => o.outcome), [outcome]); assert(meter.calls - from <= 25, String(meter.calls - from)) }
})
test('R065 R084 a shop shows its own history and a statement its own lines', async () => {
  await fresh(); const id = t.w.ID.conn['shopee-id']; await t.do('ID', 'channels', 'connection.mode', { id, to: 'paused', ops: [], reason: 'Festival' }); const h = await t.view('ID', 'channels', 'channeltrail', { id }); assert.equal(h.items[0].op, 'connection.mode'); assert.equal(h.items[0].reason, 'Festival'); assert.equal((await t.view('MY', 'channels', 'channeltrail', { id })).items.length, 0)
  const s = await t.do('ID', 'finance', 'statement.import', { connection: id, ext: 'P9', day: iso(t.now), declared: 5, lines: [{ order: 'none', kind: 'service_fee', amount: 5 }] }), v = await t.view('ID', 'finance', 'statement', { id: s.id }); assert.equal(v.lines.length, 1); assert.equal(v.lines[0].amount, 5); await refuses(t.view('MY', 'finance', 'statement', { id: s.id }), 'STATEMENT')
})
test('R065 R066 a file order on hold stays visible until the same file succeeds', async () => {
  await fresh(); const rows = ['shopee-id,alpha,V1,1,NEW,1,389000,IDR,,,,1,new,', 'shopee-id,alpha,V2,1,I1,1,389000,IDR,,,,1,new,'], id = t.w.ID.conn['shopee-id'], held = async () => (await t.view('ID', 'channels', 'channels')).connections.find((x: Row) => x.id === id).held
  assert.deepEqual((await load('ID', 'shopee-id', rows)).outcomes, { 'held:UNMAPPED': 1, accepted: 1 }); assert.equal(await held(), 1); await t.do('ID', 'channels', 'connection.retry', { id, reason: 'x' }); assert.equal(await held(), 1, 'a file shop has nothing to read again')
  await t.do('ID', 'channels', 'listing.save', { connection: id, item: 'NEW', title: 'Pagi', sku: t.w.ID.sku.S01, volume_ul: 30000 }); assert.deepEqual((await load('ID', 'shopee-id', rows)).outcomes, { accepted: 1, duplicate: 1 }); assert.equal(await held(), 0); assert.equal((await load('ID', 'shopee-id', rows)).repeat, true)
})
test('R084 and R085 a corrected payout keeps the money that came in, and its explained lines are judged afresh', async () => {
  await fresh(); await load('ID', 'shopee-id', ['shopee-id,alpha,V1,1,I1,1,389000,IDR,,,,1,new,']); const c = t.w.ID.conn['shopee-id'], gross = { order: 'V1', kind: 'item_gross', amount: 389000 }
  const imp = (lines: Row[]) => t.do('ID', 'finance', 'statement.import', { connection: c, ext: 'V:1', day: iso(t.now), declared: lines.reduce((a, l) => a + l.amount, 0), lines }), at = (a: string) => t.account('ID', a)
  const open = async () => (await t.view('ID', 'finance', 'settlements')).variances as Row[], explain = async (n: number, account: string) => t.do('ID', 'finance', 'variance.explain', { id: (await open()).find(v => v.ref.endsWith(':' + n))!.id, note: 'Seen in the dispute', account })
  const base = Object.fromEntries(await Promise.all(['suspense', 'fees:service', 'fees:commission', 'write_off', 'clearing:marketplace'].map(async a => [a, await at(a)]))), moved = async (a: string) => await at(a) - base[a]
  const s = await imp([gross, { order: 'V1', kind: 'odd', amount: -700 }, { order: 'V1', kind: 'odder', amount: -300 }, { order: 'gone', kind: 'commission', amount: -500 }]); assert.equal((await open()).length, 3); assert.equal(await moved('suspense'), 1000)
  // A line without a known order is booked by its kind already, so it leaves that account and not suspense.
  await explain(4, 'write_off'); assert.equal(await moved('suspense'), 1000); assert.equal(await moved('fees:commission'), 0); assert.equal(await moved('write_off'), 500)
  await explain(2, 'fees:service'); assert.equal(await moved('suspense'), 300); assert.equal(await moved('fees:service'), 700)
  await t.do('ID', 'finance', 'bank.import', { account: 'main', rows: [{ reference: 'V1', amount: s.net, day: iso(t.now) }] }); const bank = (await t.db.one("SELECT id FROM bank_entry WHERE reference='V1'"))!.id; await t.do('ID', 'finance', 'bank.match', { bank, targets: [{ kind: 'statement', id: s.id, amount: s.net }] }); assert.equal(await moved('clearing:marketplace'), 0)
  // The marketplace corrects one line and drops the others.
  const z = await imp([gross, { order: 'V1', kind: 'odd', amount: -900 }]), now = (await t.view('ID', 'finance', 'settlements')).statements.find((x: Row) => x.id === z.id); assert.equal(now.banked, s.net); assert.equal(await moved('clearing:marketplace'), z.net - s.net)
  assert.deepEqual((await open()).map(v => v.amount), [-900]); assert.equal(await moved('suspense'), 900); for (const a of ['fees:service', 'fees:commission', 'write_off']) assert.equal(await moved(a), 0, a)
  await explain(2, 'fees:service'); assert.equal(await moved('suspense'), 0); assert.equal(await moved('fees:service'), 900); assert.equal((await open()).length, 0)
  await imp([gross]); for (const a of ['suspense', 'fees:service']) assert.equal(await moved(a), 0, a); assert.equal((await open()).length, 0); await t.balanced()
  await refuses(t.do('ID', 'finance', 'bank.match', { bank, targets: [{ kind: 'statement', id: s.id, amount: 1 }] }), 'BANK')
})
test('R084 the payout screen leaves out what trade customers owe, and a reviewed unknown fee counts in the margin once', async () => {
  await fresh(); const w = t.w.ID, c = w.conn['shopee-id'], gross = { order: 'F1', kind: 'item_gross', amount: 389000 }
  await load('ID', 'shopee-id', ['shopee-id,alpha,F1,1,I1,1,389000,IDR,,,,1,new,']); const o = (await t.db.one("SELECT order_id id FROM ext_line WHERE ext_order='F1'"))!.id; await t.pick('ID', o)
  const lane = await t.approve('ID', 'warehouse', 'safety', 'lane', '', { carrier: 'Example', service: 'Road', direction: 'outward', mode: 'road', from: 'A', to: 'B', max_ml: 100, max_units: 10, fee: 0, classification: 'Example', contract: 'Example', accepted: true, promise_days: 3, expires: '2027-06-01' })
  const p = await t.do('ID', 'warehouse', 'parcel.pack', { order: o, holds: (await t.db.all('SELECT id FROM hold WHERE order_id=?', o)).map(h => h.id), lane, documents: 'Synthetic' }); for (const to of ['labelled', 'accepted']) await t.do('ID', 'warehouse', 'parcel.update', { id: p.id, to, tracking: 'TRACK-1', evidence: 'Handed over' })
  // A trade customer who has not paid yet stands under receivables too.
  await t.db.batch([t.db.q("INSERT INTO running(entity,kind,key,period,amount,n) VALUES(?,'ledger','receivable:trade:hotel','2026-12',70000,1)", w.entity)])
  const owed = async () => (await t.view('ID', 'finance', 'settlements')).owed, fees = async () => (await t.view('ID', 'finance', 'margin')).store.find((x: Row) => x.key.startsWith('shopee'))!.fees
  assert.equal(await owed(), 389000)
  const imp = (odd: number) => t.do('ID', 'finance', 'statement.import', { connection: c, ext: 'F-1', day: iso(t.now), declared: 389000 - 14000 + odd, lines: [gross, { order: 'F1', kind: 'commission', amount: -14000 }, { order: 'F1', kind: 'new_fee', amount: odd }] })
  const explain = async (account?: string) => t.do('ID', 'finance', 'variance.explain', { id: (await t.view('ID', 'finance', 'settlements')).variances[0].id, note: 'Seen in the seller centre', ...(account ? { account } : {}) })
  await imp(-700); assert.equal(await owed(), 0); assert.equal(await fees(), -14000, 'nobody has said what the line is'); await explain('fees:service'); assert.equal(await fees(), -14700)
  // The marketplace corrects its paper. The earlier answer no longer counts.
  t.now += 1000; await imp(-900); assert.equal(await fees(), -14000); await explain(); assert.equal(await fees(), -14000, 'explained, but not as a fee')
  t.now += 1000; await imp(-950); await explain('fees:service'); assert.equal(await fees(), -14950); assert.equal(await t.account('ID', 'fees:service') + await t.account('ID', 'fees:commission'), 14950)
  // Opened again it counts no more, also once somebody says that it stays where it is.
  const v = (await t.db.one("SELECT id FROM variance WHERE kind='statement_line' AND state='explained' AND amount=-950"))!.id; t.now += 1000; await t.do('ID', 'finance', 'variance.reopen', { id: v, reason: 'Not a fee' }); assert.equal(await fees(), -14000); await explain(); assert.equal(await fees(), -14000)
})
test('R065 a shop paused while it answers takes in no order, and the same order comes in once it runs again', async () => {
  await fresh(); const v = vendor('shopee', 'alpha', 'ID'), id = await live('ID', 'shopee-id'), f = transports.shopee!, page = f.page, get = f.getOrder; v.orders = [{ ext: 'PAUSE-1', origin: 'shopee', currency: 'IDR', lines: [line('1')] }]
  let pauses = 0; const orders = async () => (await t.db.one("SELECT count(*) n FROM ext_line WHERE ext_order LIKE 'PAUSE-%'"))!.n, pause = async () => { await t.do('ID', 'channels', 'connection.mode', { id, to: 'paused', ops: [], reason: 'Festival' }).catch(e => { throw Error('not paused: ' + e.code) }); pauses++ }, inbox = async (state: string) => (await t.db.one('SELECT count(*) n FROM inbox WHERE connection=? AND state=?', id, state))!.n
  await t.db.batch([t.db.q("INSERT INTO inbox(connection,event,kind,ref,revision,state,at) VALUES(?,'e1','order','PAUSE-1',0,'new',?)", id, t.now)])
  const again = async () => { await t.db.batch([t.db.q("UPDATE connection SET mode='limited',ops='[\"order_read\"]',last_try=0 WHERE id=?", id)]); f.page = page; f.getOrder = get }, before = (await conn('ID', 'shopee-id')).cursor
  f.getOrder = async (...a) => { const o = await get(...a); await pause(); return o }; assert.equal(await hear(t.env, t.now), 0); assert.equal(await orders(), 0); assert.equal(await inbox('new'), 1, 'the notification waits'); await again()
  f.page = async (...a) => { const p = await page(...a); await pause(); return p }; assert.equal(await pull(t.env, t.now), 0); assert.equal(await orders(), 0); assert.equal(await inbox('review'), 0); assert.equal((await conn('ID', 'shopee-id')).cursor, before, 'the page is read again'); await again()
  assert.equal(pauses, 2); assert.equal(await pull(t.env, t.now), 1); assert.equal(await orders(), 1); await hear(t.env, t.now); assert.equal(await inbox('done'), 1); assert.equal(await orders(), 1)
})
test('R085 and R087 a payout paper below zero is taken off the next payout, and one lowered after its money came in as well', async () => {
  await fresh(); const c = t.w.ID.conn['lazada-id'], d = iso(t.now), paper = (ext: string, amount: number) => t.do('ID', 'finance', 'statement.import', { connection: c, ext, day: d, declared: amount, lines: [{ order: 'none', kind: 'commission', amount }] }) as Promise<Row>
  const bank = async (reference: string, amount: number) => { await t.do('ID', 'finance', 'bank.import', { account: 'MAIN', rows: [{ reference, amount, day: d }] }); return (await t.db.one('SELECT id FROM bank_entry WHERE reference=?', reference))!.id as string }, match = (b: string, targets: [Row, number][]) => t.do('ID', 'finance', 'bank.match', { bank: b, targets: targets.map(([x, amount]) => ({ kind: 'statement', id: x.id, amount })) })
  const waits = async () => ((await t.view('ID', 'finance', 'settlements')).statements as Row[]).filter(s => s.state === 'current' && s.net !== s.banked).map(s => [s.ext, s.net - s.banked]).sort()
  const low = await paper('LOW', -30000), high = await paper('HIGH', 100000); assert.deepEqual(await waits(), [['HIGH', 100000], ['LOW', -30000]]); const one = await bank('B-1', 70000)
  await refuses(match(one, [[high, 100001], [low, -30001]]), 'OVER_MATCHED'); await match(one, [[high, 100000], [low, -30000]]); assert.deepEqual(await waits(), []); assert.equal(await t.account('ID', 'clearing:marketplace'), 0); assert.deepEqual((await t.view('ID', 'finance', 'statement', { id: low.id })).bank.map((b: Row) => b.amount), [-30000])
  const lowered = await paper('HIGH', 90000); assert.deepEqual(await waits(), [['HIGH', -10000]]); assert.equal(await t.account('ID', 'clearing:marketplace'), -10000)
  await match(await bank('B-2', -10000), [[lowered, -10000]]); assert.deepEqual(await waits(), []); assert.equal(await t.account('ID', 'clearing:marketplace'), 0); await t.balanced()
  // The money a paper took off follows its correction.
  await paper('LOW', -35000); assert.deepEqual(await waits(), [['LOW', -5000]]); await refuses(match(await bank('B-3', 5), [[lowered, 5]]), 'OVER_MATCHED')
})
test('R085 a correction of a payout paper from a closed month is booked today and names that month', async () => {
  await fresh(); const c = t.w.ID.conn['lazada-id'], paper = (amount: number) => t.do('ID', 'finance', 'statement.import', { connection: c, ext: 'OLD', day: '2026-11-28', declared: amount, lines: [{ order: 'none', kind: 'commission', amount }] }) as Promise<Row>
  await paper(-5000); for (const v of await t.db.all("SELECT id FROM variance WHERE state='open'")) await t.do('ID', 'finance', 'variance.explain', { id: v.id, note: 'Seen' })
  await t.dual('ID', 'finance', 'controller', 'period.close', { ym: '2026-11', stock_checked: true, tax_checked: true, supplier_checked: true, note: 'Checked' })
  const r = await paper(-6000), j = (await t.db.one('SELECT day,original_ym FROM journal WHERE ref=?', 'statement:' + r.id))!; assert.deepEqual([r.rev, j.day, j.original_ym], [2, iso(t.now), '2026-11']); assert.equal(await t.account('ID', 'fees:commission'), 6000); await t.balanced()
  assert.deepEqual((await t.view('ID', 'finance', 'month', { ym: '2026-11' })).steps.find((s: Row) => s.id === 'payouts').state, 'done', 'the closed month stays done')
})
