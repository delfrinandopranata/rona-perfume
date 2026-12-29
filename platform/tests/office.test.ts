// Trade, books, filings, reports and launch: acceptance criteria of M27, M28 and M30 plus the reads their screens use.
import { bars, change } from '../web/src/staff/finance/trend.ts'
import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { DAY } from '../server/core.ts'
import type { Row } from '../server/core.ts'
import { sweep } from '../server/jobs.ts'
import { T0, iso, open, refuses } from './rig.ts'
import type { Rig } from './rig.ts'
import { readFileSync, readdirSync } from 'node:fs'
import { registry } from '../server/bus.ts'
import { staff } from '../tools/seed.ts'

const markets = ['ID', 'MY'] as const, street = 'Jalan Contoh 1, Kota Contoh'
let t: Rig
before(async () => { t = await open() }); after(() => t.close())
async function account(r: Rig, m: 'ID' | 'MY', o: Row = {}) { return r.approve(m, 'buyer', 'finance', 'trade_account', '', { legal_name: 'Example Hotel', territories: [m], rights: 'Resale to hotel guests', credit_limit: 900000000, contact: 'Fictional', expires: iso(r.now + 200 * DAY), ...o }) }
async function quote(r: Rig, m: 'ID' | 'MY', acc: string, o: Row = {}, accept = true) {
  const id = await r.approve(m, 'buyer', 'finance', 'trade_quote', '', { account: acc, location: r.w[m].store, lines: [`${r.w[m].sku.S01}|6|${m === 'ID' ? 300000 : 9000}`], min_units: 5, deposit: 0, lead_days: 7, sample_allowance: 2, artwork: 'edition-1', partial: true, expires: iso(r.now + 20 * DAY), ...o })
  if (accept) await r.do(m, 'buyer', 'trade.accept', { quote: id, rev: 1, artwork: o.artwork ?? 'edition-1', evidence: 'Signed proof' })
  return id
}
const send = (r: Rig, m: 'ID' | 'MY', q: string, qtys: number[], address = street) => r.do(m, 'warehouse', 'trade.reserve', { quote: q, keep_days: 30, recipients: qtys.map(qty => ({ address, sku: r.w[m].sku.S01, qty })) })

for (const m of markets) test(`${m}: trade order from deposit to dispatch keeps the ledger and stock in step`, async () => {
  const r = await open(); try {
    const unit = m === 'ID' ? 300000 : 9000, acc = await account(r, m), q = await quote(r, m, acc, { deposit: unit * 2 })
    await refuses(send(r, m, q, [2]), 'DEPOSIT_DUE')
    await r.do(m, 'finance', 'trade.payment', { quote: q, kind: 'transfer', amount: unit * 2, reference: 'TRADE-1' })
    assert.equal(await r.account(m, 'deposits:trade:' + acc), -unit * 2)
    await refuses(r.do(m, 'finance', 'trade.payment', { quote: q, kind: 'transfer', amount: unit, reference: 'TRADE-1' }), 'DUPLICATE')
    const free = await r.free(r.w[m].sku.S01), before = await r.account(m, 'inventory')
    assert.deepEqual(await send(r, m, q, [1, 2]), { held: 0, reserved: 2 }); assert.equal(await r.free(r.w[m].sku.S01), free - 3)
    const parcels = (await r.view(m, 'warehouse', 'trade')).parcels as Row[], big = parcels.find(p => p.qty === 2)!, small = parcels.find(p => p.qty === 1)!
    assert(parcels.every(p => ['fresh', 'floral', 'woody', 'amber', 'mixed'].includes(p.field)), 'an own scent is known by its family colour')
    assert.deepEqual(await r.do(m, 'warehouse', 'trade.dispatch', { parcel: small.id, evidence: 'Signed' }), { id: small.id, invoiced: unit, deposit_used: unit })
    await r.do(m, 'warehouse', 'trade.dispatch', { parcel: big.id, evidence: 'Signed' })
    assert.equal(await r.account(m, 'deposits:trade:' + acc), 0); assert.equal(await r.account(m, 'receivable:trade:' + acc), unit)
    const paid = await r.do(m, 'finance', 'trade.payment', { quote: q, kind: 'transfer', amount: unit + 50, reference: 'TRADE-2' })
    assert.deepEqual([paid.cleared, paid.deposit], [unit, 50]); assert.ok(await r.account(m, 'inventory') < before)
    const rep = (await r.view(m, 'finance', 'report')), line = rep.lines.find((l: Row) => l.channel === 'trade'); assert.equal(line.sales, unit * 3); assert.equal(line.units, 3)
    const rows = (await r.view(m, 'finance', 'report.lines', { channel: 'trade', house: line.house })).items; assert.equal(rows.reduce((a: number, x: Row) => a + x.sales, 0), line.sales)
    await r.balanced()
  } finally { await r.close() }
})
test('R105 an expired authorisation blocks a new order and keeps existing obligations', async () => {
  const r = await open(); try {
    const acc = await account(r, 'ID', { expires: iso(r.now + 5 * DAY) }), q = await quote(r, 'ID', acc); await send(r, 'ID', q, [1])
    r.now = T0 + 7 * DAY; await refuses(send(r, 'ID', q, [1]), 'TRADE_ACCOUNT')
    const p = (await r.view('ID', 'warehouse', 'trade')).parcels[0]; assert.equal((await r.do('ID', 'warehouse', 'trade.dispatch', { parcel: p.id, evidence: 'Signed' })).invoiced, 300000)
  } finally { await r.close() }
})
test('R105 reserved parcels count against the credit limit', async () => {
  const acc = await account(t, 'ID', { credit_limit: 700000 }), q = await quote(t, 'ID', acc); await send(t, 'ID', q, [2])
  await refuses(send(t, 'ID', q, [1]), 'CREDIT_LIMIT'); const a = (await t.view('ID', 'finance', 'trade')).accounts.find((x: Row) => x.id === acc); assert.equal(a.room, 100000); assert.equal(a.reserved, 600000)
})
for (const m of markets) test(`${m}: a quote comes to what its parcels cost, and can still be paid after it is closed`, async () => {
  const r = await open(); try {
    const [unit, off] = m === 'ID' ? [300000, 250000] : [9000, 7000], acc = await account(r, m), q = await quote(r, m, acc, { tiers: [`${r.w[m].sku.S01}|4|${off}`] }), see = async () => (await r.view(m, 'finance', 'trade')).quotes.find((x: Row) => x.id === q)
    const go = async (n: number) => { await send(r, m, q, [n]); const p = (await r.view(m, 'warehouse', 'trade')).parcels.find((x: Row) => x.state === 'reserved'); await r.do(m, 'warehouse', 'trade.dispatch', { parcel: p.id, evidence: 'Signed' }) }
    assert.equal((await see()).total, off * 6); await go(2); assert.equal((await see()).total, unit * 2 + off * 4, 'two units went out before the lower price')
    await go(3); await r.do(m, 'buyer', 'doc.move', { id: q, rev: (await see()).rev, to: 'closed', reason: 'The buyer wants no more' })
    const owed = await r.account(m, 'receivable:trade:' + acc), shut = await see(); assert.equal(owed, unit * 2 + off * 3); assert.equal(shut.total, owed, 'a closed quote comes to what was taken'); assert.equal(shut.tax, owed - Math.round(owed * 10000 / (10000 + shut.lines[0].tax_bp)))
    await refuses(send(r, m, q, [1]), 'QUOTE'); assert.deepEqual(await r.do(m, 'finance', 'trade.payment', { quote: q, kind: 'transfer', amount: owed, reference: 'LATE-1' }).then(x => [x.cleared, x.deposit]), [owed, 0]); assert.equal(await r.account(m, 'receivable:trade:' + acc), 0); assert.equal((await see()).paid, owed); await r.balanced()
  } finally { await r.close() }
})
test('a quote that ran out comes to what was taken', async () => {
  const r = await open(); try {
    const q = await quote(r, 'ID', await account(r, 'ID')), total = async () => (await r.view('ID', 'finance', 'trade')).quotes.find((x: Row) => x.id === q).total
    await send(r, 'ID', q, [2]); assert.equal(await total(), 1800000); r.now = T0 + 21 * DAY; assert.equal(await total(), 600000)
  } finally { await r.close() }
})
test('R106 an expired quote needs repricing and old artwork approval does not carry over', async () => {
  const r = await open(); try {
    const acc = await account(r, 'MY'), q = await quote(r, 'MY', acc, { artwork: 'edition-2', artwork_ok: 'edition-1' }, false), same = await quote(r, 'MY', acc, { artwork_ok: 'edition-1' }, false)
    await refuses(r.do('MY', 'buyer', 'trade.accept', { quote: q, rev: 1, artwork: 'edition-1', evidence: 'Old proof' }), 'ARTWORK_APPROVAL')
    await refuses(r.do('MY', 'buyer', 'doc.move', { id: q, rev: 1, to: 'accepted', reason: 'Old proof' }), 'ARTWORK_APPROVAL')
    r.now = T0 + 25 * DAY; await refuses(r.do('MY', 'buyer', 'trade.accept', { quote: q, rev: 1, artwork: 'edition-2', evidence: 'Proof' }), 'QUOTE_EXPIRED')
    await refuses(r.do('MY', 'buyer', 'doc.move', { id: same, rev: 1, to: 'accepted', reason: 'Late' }), 'EXPIRED')
  } finally { await r.close() }
})
test('R106 accepted terms cannot be edited after goods are reserved', async () => {
  const q = await quote(t, 'MY', await account(t, 'MY')), d = await t.view('MY', 'buyer', 'doc', { id: q })
  await refuses(t.do('MY', 'buyer', 'doc.save', { id: q, kind: 'trade_quote', rev: d.rev, data: { ...d.data, lines: [`${t.w.MY.sku.S01}|6|1`] } }), 'CLOSED')
})
test('R107 a late approval must move the promise and unlicensed imagery is refused', async () => {
  const plan = { event: 'Hari Raya', event_day: iso(T0 + 60 * DAY), cutoff: iso(T0 - DAY), pack_capacity: 200, promise: iso(T0 - DAY), promise_note_id: 'Sesuai rencana', promise_note_ms: 'Seperti dirancang', promise_note_en: 'As planned', imagery: t.w.ID.doc.media, fallback: 'Collect at Senopati' }
  const go = async (data: Row) => { const d = await t.do('ID', 'marketing', 'doc.save', { kind: 'season', data }); await t.do('ID', 'marketing', 'doc.move', { id: d.id, rev: 1, to: 'review', reason: 'Ready' }); return t.do('ID', 'owner', 'doc.move', { id: d.id, rev: 1, to: 'approved', reason: 'Checked' }) }
  await refuses(go(plan), 'PROMISE_NOT_UPDATED'); await refuses(go({ ...plan, cutoff: iso(T0 + DAY), promise: iso(T0 + 9 * DAY), imagery: 'unlicensed' }), 'IMAGERY')
  // At 06:30 in Jakarta it is still yesterday in UTC. A cutoff of yesterday has passed all the same.
  const was = t.now; t.now = Math.floor(T0 / DAY) * DAY + DAY - 30 * 60000; try { await refuses(go({ ...plan, cutoff: iso(t.now), promise: iso(t.now) }), 'PROMISE_NOT_UPDATED') } finally { t.now = was }
  assert.equal((await go({ ...plan, promise: iso(T0 + 9 * DAY), promise_note_id: 'Digeser karena terlambat', promise_note_ms: 'Dianjak kerana lewat', promise_note_en: 'Moved after late approval' })).state, 'approved')
})
test('R108 one bad address holds only its own parcel, and expired manifests lose their addresses', async () => {
  const r = await open(); try {
    const acc = await account(r, 'ID'), q = await quote(r, 'ID', acc), sku = r.w.ID.sku.S01, strict = await quote(r, 'ID', acc, { partial: false })
    const mixed = (quote: string) => r.do('ID', 'warehouse', 'trade.reserve', { quote, keep_days: 10, recipients: [{ address: street, sku, qty: 1 }, { address: '', sku, qty: 2 }] })
    await refuses(mixed(strict), 'ADDRESS'); assert.deepEqual(await mixed(q), { held: 1, reserved: 1 })
    const held = (await r.view('ID', 'warehouse', 'trade')).parcels.find((p: Row) => p.state === 'held'), free = await r.free(sku)
    await r.do('ID', 'warehouse', 'trade.readdress', { parcel: held.id, address: street + ' B', keep_days: 10 }); assert.equal(await r.free(sku), free - 2)
    r.now = T0 + 11 * DAY; await sweep(r.env, r.now)
    assert.equal((await r.db.one('SELECT count(*) n FROM trade_parcel WHERE recipient_enc IS NOT NULL'))!.n, 0)
    await refuses(r.do('ID', 'warehouse', 'trade.dispatch', { parcel: held.id, evidence: 'Signed' }), 'ADDRESS_EXPIRED')
    await r.do('ID', 'warehouse', 'trade.release', { parcel: held.id, reason: 'Order reduced' }); assert.equal(await r.free(sku), free)
    assert.equal((await r.view('ID', 'warehouse', 'trade')).quotes.find((x: Row) => x.id === q).lines[0].reserved, 1); await r.balanced()
  } finally { await r.close() }
})
test('trade addresses stay inside the outlet that ships them', async () => {
  const q = await quote(t, 'ID', await account(t, 'ID')); await send(t, 'ID', q, [1])
  const p = (await t.view('ID', 'warehouse', 'trade')).parcels.find((x: Row) => x.quote === q)
  await refuses(t.do('MY', 'warehouse', 'trade.address', { parcel: p.id }), 'PARCEL'); await refuses(t.do('ID', 'finance', 'trade.address', { parcel: p.id }), 'FORBIDDEN')
  assert.equal(JSON.stringify(await t.view('ID', 'warehouse', 'trade')).includes(street), false)
})

test('R109 a settlement clears the receivable without a second sale', async () => {
  const revenue = await t.account('ID', 'revenue'); const s = await t.do('ID', 'finance', 'statement.import', { connection: t.w.ID.conn['shopee-id'], ext: 'PAY-1', day: iso(T0), declared: 90000, lines: [{ order: 'X-1', kind: 'item_gross', amount: 100000 }, { order: 'X-1', kind: 'commission', amount: -10000 }] })
  assert.equal(s.net, 90000); assert.equal(await t.account('ID', 'revenue'), revenue); await t.balanced()
})
test('R110 a rejected filing keeps its reference and is corrected by a new record', async () => {
  for (const m of markets) {
    const sale = await t.sale(m, t.w[m].sku.S02), data = { template: m === 'ID' ? 'coretax' : 'myinvois', template_version: '2026-12', applicability: 'Synthetic', order: sale.id, party_fields: 'Example buyer' }
    await refuses(t.do(m, 'finance', 'doc.save', { kind: 'filing', data: { ...data, template: m === 'ID' ? 'myinvois' : 'coretax' } }), 'MARKET')
    const d = await t.do(m, 'finance', 'doc.save', { kind: 'filing', data }); await t.do(m, 'controller', 'doc.move', { id: d.id, rev: 1, to: 'approved', reason: 'Checked' }); await t.do(m, 'finance', 'doc.move', { id: d.id, rev: 1, to: 'pending', reason: 'Sent by hand' })
    assert.equal((await t.view(m, 'finance', 'filing', { id: d.id })).state, 'pending')
    const row = (await t.view(m, 'finance', 'docs', { kind: 'filing' })).items.find((r: Row) => r.id === d.id); assert.equal(row.named?.order, row.data.order ? (await t.db.one('SELECT number FROM orders WHERE id=?', row.data.order))!.number : undefined)
    await refuses(t.do(m, 'finance', 'doc.save', { id: d.id, rev: 1, kind: 'filing', data }), 'CLOSED'); await refuses(t.do(m, 'finance', 'filing.result', { id: d.id, rev: 1, outcome: 'rejected', reference: 'REF-9' }), 'REASON')
    await t.do(m, 'finance', 'filing.result', { id: d.id, rev: 1, outcome: 'rejected', reference: 'REF-9', reason: 'Buyer number missing' })
    const fix = await t.do(m, 'finance', 'doc.save', { kind: 'filing', data: { ...data, corrects: d.id } }), v = await t.view(m, 'finance', 'filing', { id: fix.id })
    assert.deepEqual(v.chain.map((x: Row) => [x.id, x.reference]), [[d.id, 'REF-9'], [fix.id, '']]); assert.equal(v.packet.original, d.id); assert.equal(v.packet.lines.length, 1)
    await refuses(t.do(m, 'finance', 'doc.save', { kind: 'filing', data: { ...data, corrects: d.id } }), 'ALREADY_CORRECTED')
  }
})
test('R111 every report figure drills to its lines, hides cost by role and never divides by zero', async () => {
  const r = await open(); try {
    const empty = await r.view('MY', 'finance', 'report'); assert.equal(empty.conversion.rate, null); assert.equal(empty.currency, 'MYR')
    await r.sale('ID', r.w.ID.sku.S01, 2); await r.sale('ID', r.w.ID.sku.P01)
    const rep = await r.view('ID', 'finance', 'report'); assert.equal(rep.lines.length, 2)
    for (const l of rep.lines) { const rows = (await r.view('ID', 'finance', 'report.lines', { channel: l.channel, house: l.house })).items; for (const k of ['units', 'sales', 'tax', 'cost']) assert.equal(rows.reduce((a: number, x: Row) => a + x[k], 0), l[k], k) }
    const shop = await r.view('ID', 'manager', 'report'); assert.equal(shop.scope, 'outlets'); assert.equal('cost' in shop.lines[0], false); assert.equal(shop.samplingCost, null); assert.equal('cost' in (await r.view('ID', 'manager', 'report.lines')).items[0], false)
    assert.equal(rep.coverage.find((x: Row) => x.channel === 'blibli').last, null); assert.equal((await r.view('MY', 'finance', 'report')).lines.length, 0)
    await refuses(r.view('ID', 'finance', 'report', { from: '2026-12-10', to: '2026-12-01' }), 'INPUT')
  } finally { await r.close() }
})
test('a manager sees only their outlet in reports', async () => {
  const r = await open(); try {
    await r.sale('ID', r.w.ID.sku.S01); await r.db.batch([r.db.q('UPDATE orders SET location=? WHERE entity=?', r.w.ID.second!, r.w.ID.entity)])
    assert.equal((await r.view('ID', 'manager', 'report')).lines.length, 0); assert.equal((await r.view('ID', 'manager', 'report.lines')).items.length, 0); assert.equal((await r.view('ID', 'finance', 'report')).lines.length, 1)
  } finally { await r.close() }
})
test('R112 close, seal and correct a month', async () => {
  const r = await open(); for (const a of Object.values(r.w.ID.who)) a.stepUp = T0 + 60 * DAY; try {
    const close = { ym: '2026-12', stock_checked: true, tax_checked: true, supplier_checked: true, note: 'Checked' }
    await refuses(r.do('ID', 'finance', 'period.close', close), 'MONTH_RUNNING'); const s = await r.sale('ID', r.w.ID.sku.S01); r.now = Date.parse('2027-01-03T03:00:00Z')
    await refuses(r.do('ID', 'finance', 'period.close', close), 'SHIFT_OPEN'); assert.deepEqual((await r.view('ID', 'finance', 'books', { ym: '2026-12' })).blockers.map((b: Row) => b.code), ['SHIFT_OPEN'])
    r.now = T0 + 3600000; await r.do('ID', 'cashier', 'shift.close', { shift: s.shift, counted: 389000 }); r.now = Date.parse('2027-01-03T03:00:00Z')
    await refuses(r.do('ID', 'finance', 'period.close', { ...close, stock_checked: false }), 'CLOSE_CHECKS')
    const ask = await r.do('ID', 'finance', 'period.close', close); await refuses(r.do('ID', 'finance', 'approval.decide', { id: ask.pending, accept: true, reason: 'Me' }), 'SELF_APPROVAL'); await r.do('ID', 'owner', 'approval.decide', { id: ask.pending, accept: true, reason: 'Checked' })
    const sealed = await r.view('ID', 'finance', 'books', { ym: '2026-12' }); assert.ok(sealed.closed.digest); assert.equal(sealed.accounts.find((a: Row) => a.account === 'inventory').balance, sealed.at_report.stock_at_cost)
    await refuses(r.do('ID', 'finance', 'period.close', close), 'PERIOD_CLOSED')
    const adj = { day: '2026-12-20', lines: [{ account: 'write_off', amount: 5000 }, { account: 'inventory', amount: -5000 }], evidence: 'Count sheet', reason: 'Late count', original_ym: '2026-12' }
    await refuses(r.do('ID', 'finance', 'journal.adjust', adj), 'PERIOD_CLOSED'); await refuses(r.do('ID', 'finance', 'journal.adjust', { ...adj, day: '2027-01-02', lines: [{ account: 'write_off', amount: 5000 }, { account: 'inventory', amount: -4000 }] }), 'UNBALANCED')
    await refuses(r.do('ID', 'finance', 'journal.adjust', { ...adj, day: '2027-01-02', lines: [{ account: 'writeoff', amount: 5000 }, { account: 'inventory', amount: -5000 }] }), 'ACCOUNT')
    await r.dual('ID', 'finance', 'controller', 'journal.adjust', { ...adj, day: '2027-01-02' }); await r.db.batch([r.db.q('UPDATE lot SET unit_cost=unit_cost+1 WHERE entity=?', r.w.ID.entity)])
    const again = await r.view('ID', 'finance', 'books', { ym: '2026-12' }); assert.deepEqual(again.accounts, sealed.accounts); assert.deepEqual(again.at_report, sealed.at_report); assert.equal(again.adjustments.length, 1)
    const led = await r.view('ID', 'finance', 'ledger', { account: 'write_off', ym: '2027-01' }); assert.equal(led.items[0].amount, 5000); assert.equal(led.items[0].original_ym, '2026-12'); await r.balanced()
  } finally { await r.close() }
})

test('R117 every source row gets one verdict and a repeat has no effect', async () => {
  const rows = [{ key: '001', sku: 'S01', lot: '0007', qty: 5, unit_cost: 1000 }, { key: '002', sku: 'NOPE', lot: 'A', qty: 1, unit_cost: 1 }, { key: '003', sku: 'S01', lot: 'B', qty: 0, unit_cost: 1 }, { key: '003', sku: 'S01', lot: 'B', qty: 3, unit_cost: 1 }, { key: '004', sku: 'S02', lot: 'C', qty: 1, unit_cost: 1 }, null]
  const one = await t.do('ID', 'buyer', 'onboard.stage', { kind: 'opening', rows, exclude: [5] }); assert.deepEqual(one.totals, { accepted: 2, quarantined: 3, excluded: 1 })
  const two = await t.do('ID', 'buyer', 'onboard.stage', { kind: 'opening', rows, exclude: [5] }); assert.deepEqual(two.totals, { repeat: 2, quarantined: 3, excluded: 1 })
  const list = (await t.view('ID', 'buyer', 'onboarding', { batch: one.id })).items; assert.equal(list.length, rows.length); assert.equal(list[0].body.lot, '0007'); assert.equal((await t.view('MY', 'buyer', 'onboarding', { batch: one.id })).items.length, 0)
  assert.equal((await t.view('ID', 'buyer', 'onboarding')).batches.reduce((a: number, b: Row) => a + b.accepted, 0), 2)
})
test('R118 a cashier finishes a practice shift only when every task is done', async () => {
  const me = t.w.ID.who.cashier.staff, data = { staff: me, lang: 0, role: 'cashier', tasks: ['pickup', 'blocked_refund'], completed: ['pickup'], escalated: '' }, d = await t.do('ID', 'cashier', 'doc.save', { kind: 'training', data })
  await refuses(t.do('ID', 'cashier', 'doc.move', { id: d.id, rev: 1, to: 'closed', reason: 'Done' }), 'TASKS_REMAIN'); await t.do('ID', 'cashier', 'doc.save', { id: d.id, rev: 1, kind: 'training', data: { ...data, completed: data.tasks, escalated: 'Manager' } })
  assert.equal((await t.do('ID', 'cashier', 'doc.move', { id: d.id, rev: 2, to: 'closed', reason: 'Done' })).state, 'closed')
})
test('R119 a failed check stops promotion and a passed gate switches no seller route on', async () => {
  const gate = { scope: 'storefront', market: 'ID', revision: 'abc123', smoke: 'fail', reconciliation: 'pass', restore: 'pass', access: 'pass', evidence: ['run 1'] }, ready = async (data: Row) => { const d = await t.do('ID', 'manager', 'doc.save', { kind: 'gate', data }); await t.do('ID', 'manager', 'doc.move', { id: d.id, rev: 1, to: 'review', reason: 'Ready' }); return t.do('ID', 'owner', 'doc.move', { id: d.id, rev: 1, to: 'approved', reason: 'Checked' }) }
  await refuses(ready(gate), 'GATE'); await ready({ ...gate, smoke: 'pass' }); assert.ok((await t.view('ID', 'channels', 'channels')).connections.every((x: Row) => x.mode === 'fixture'))
  await assert.rejects(t.do('ID', 'channels', 'connection.mode', { id: t.w.ID.conn['shopee-id'], to: 'read', ops: ['order_read'], reason: 'Gate passed' }))
})
test('care reads show an outlet only the customers it served, and never the contact', async () => {
  const r = await open(); try {
    const o = await r.web('ID', [{ sku: r.w.ID.sku.S01, qty: 1 }], {}, { name: 'Contoh', contact: 'contoh@example.com', contact_kind: 'email', marketing: true }).catch(e => e); assert.ok(o.o, String(o.code) + JSON.stringify(o.detail))
    const c = (await r.view('ID', 'care', 'customers')).items[0], one = await r.view('ID', 'care', 'customer', { id: c.id }); assert.equal(one.consent[0].state, 'granted'); assert.equal(JSON.stringify(one).includes('contoh@'), false)
    await r.db.batch([r.db.q('UPDATE orders SET location=? WHERE id=?', r.w.ID.second!, o.o.id)]); assert.equal((await r.view('ID', 'adviser', 'customers')).items.length, 0); await refuses(r.view('ID', 'adviser', 'customer', { id: c.id }), 'CUSTOMER'); await refuses(r.view('MY', 'care', 'customer', { id: c.id }), 'CUSTOMER')
  } finally { await r.close() }
})
test('launch, code, picker, audit and capacity reads show what is held and stay in one market', async () => {
  const r = await open(); try {
    const sku = r.w.ID.sku.S01, other = r.w.ID.sku.P01 ?? Object.values(r.w.ID.sku)[1], hold = (o: Row) => r.do('ID', 'safety', 'switch.set', { scope: 'sku', target: sku, channel: 'shopee', state: 'held', reason: 'Artwork check', review_day: iso(T0 + 3 * DAY).slice(0, 10), ...o })
    await hold({}); await hold({ reason: 'Still checking' }); await r.do('ID', 'warehouse', 'alias.add', { kind: 'supplier', value: '00417', target: sku }); await r.do('ID', 'warehouse', 'alias.add', { kind: 'supplier', value: '00417', target: other })
    const seen = await r.view('ID', 'manager', 'launch'); assert.equal(seen.holds.length, 1); assert.equal(seen.holds[0].reason, 'Still checking'); assert.equal(seen.history.length, 2); assert.ok(seen.holds[0].label.endsWith('S01')); assert.ok(seen.holds[0].owner_name); assert.ok(seen.channels.includes('blibli'))
    const codes = (await r.view('ID', 'buyer', 'aliases')).items; assert.ok(codes.length >= 1 && codes.every((x: Row) => x.value === '00417')); for (const v of ['launch', 'aliases']) { const x = await r.view('MY', 'manager', v); assert.equal((x.holds ?? x.items).length, 0) }
    const names = (await r.view('ID', 'cashier', 'choices')).people.map((x: Row) => x.id); assert.ok(names.includes(r.w.ID.who.cashier.staff)); assert.ok(!names.includes(r.w.MY.who.cashier.staff)); await refuses(r.view('ID', 'cashier', 'launch'), 'FORBIDDEN')
    const log = await r.view('ID', 'owner', 'audit'); assert.ok(log.items[0].name); assert.ok(log.unsealed > 0); assert.equal(log.seal, null); assert.ok((await r.view('ID', 'owner', 'audit', { before: String(log.items[1].seq) })).items.every((x: Row) => x.seq < log.items[1].seq))
    // An entry names the lot, product or record it is about, and a person can look for the code that is printed on it. The other market finds nothing.
    const lot = r.w.ID.lot.S01, code = (await r.db.one('SELECT code FROM lot WHERE id=?', lot))!.code; await r.do('ID', 'safety', 'lot.hold', { id: lot, reason: 'Checking a leak' })
    const about = await r.view('ID', 'owner', 'audit', { object: code }); assert.ok(about.items.length > 0 && about.items.every((x: Row) => x.object === lot || x.correlation === lot)); assert.equal(about.names[lot].name, code); assert.deepEqual(about.items, (await r.view('ID', 'owner', 'audit', { object: lot })).items)
    assert.equal((await r.view('MY', 'owner', 'audit', { object: lot })).items.length, 0); assert.equal(Object.keys((await r.view('MY', 'owner', 'audit')).names).filter(x => x in log.names).length, 0)
    const cap = await r.view('ID', 'manager', 'capacity'); assert.equal(cap.mode, 'AUTO'); assert.equal(cap.measured, 'NORMAL'); await refuses(r.view('ID', 'cashier', 'capacity'), 'FORBIDDEN')
  } finally { await r.close() }
})
for (const m of markets) test(`${m}: the month's tax file names trade parcels without an invoice, and a refund counts on the day it was paid`, async () => {
  const r = await open(), jan = T0 + 26 * DAY; try {
    const file = async (month: string) => r.view(m, 'finance', 'filing', { id: (await r.do(m, 'finance', 'doc.save', { kind: 'filing', data: { template: m === 'ID' ? 'coretax_retail' : 'myinvois_month', template_version: '1', applicability: 'Consumers', month } })).id }), n = (f: Row, code: string) => f.findings.find((x: Row) => x.code === code)
    const q = await quote(r, m, await account(r, m)); await send(r, m, q, [1, 2]); const parcels = (await r.view(m, 'warehouse', 'trade')).parcels as Row[]; for (const p of parcels) await r.do(m, 'warehouse', 'trade.dispatch', { parcel: p.id, evidence: 'Signed' })
    const own = await r.do(m, 'finance', 'doc.save', { kind: 'filing', data: { template: m === 'ID' ? 'coretax' : 'myinvois', template_version: '1', applicability: 'Hotel', parcel: parcels[0].id } }); await r.do(m, 'controller', 'doc.move', { id: own.id, rev: 1, to: 'approved', reason: 'Checked' })
    const s = await r.sale(m, r.w[m].sku.S01), paid = await r.web(m, [{ sku: r.w[m].sku.S02, qty: 1 }]); await r.pay(m, paid.o.id, paid.q.total); const o = await r.view(m, 'manager', 'order', { id: s.id }), web = await r.view(m, 'manager', 'order', { id: paid.o.id }), lot = (await r.db.one("SELECT lot FROM hold WHERE order_id=? AND state='done'", s.id))!.lot
    const back = await r.do(m, 'manager', 'rma.open', { order: s.id, line: o.lines[0].id, qty: 1, reason: 'Unwanted', seal: 'sealed' }); await r.do(m, 'manager', 'rma.receive', { id: back.id, lot, location: r.w[m].store, seal: 'sealed' })
    const ask = await r.dual(m, 'finance', 'controller', 'refund.request', { order: s.id, tender: o.tenders[0].id, amount: o.total, rma: back.id, reason: 'Unwanted' })
    await r.do(m, 'manager', 'order.cancel', { id: paid.o.id, reason: 'Asked' }); const never = await r.dual(m, 'finance', 'controller', 'refund.request', { order: paid.o.id, tender: web.tenders[0].id, amount: paid.q.total, reason: 'Cancelled' }).catch(async () => (await r.db.one("SELECT id FROM refund WHERE order_id=?", paid.o.id))!)
    await r.db.all('UPDATE session SET expires=expires+8640000000'); r.now = jan
    await r.do(m, 'cashier', 'refund.confirm', { id: ask.id, outcome: 'confirmed', shift: s.shift }); await r.do(m, 'finance', 'refund.confirm', { id: never.id, outcome: 'confirmed', reference: 'BACK-1' })
    const dec = await file('2026-12'), late = await file('2027-01'); assert.deepEqual([n(dec, 'TRADE_SALES')?.n, n(dec, 'TRADE_SALES')?.list], [1, ['T-' + parcels[1].id.slice(-8).toUpperCase()]]); assert.equal(n(late, 'TRADE_SALES'), undefined)
    assert.deepEqual([n(dec, 'REFUNDS')?.n, n(late, 'REFUNDS')?.n], [undefined, 1], 'one return, paid back in January')
    const span = (from: string, to: string) => r.view(m, 'finance', 'report', { from, to }); assert.deepEqual([(await span('2026-12-01', '2026-12-31')).refunds, (await span('2027-01-01', '2027-01-31')).refunds], [0, o.total + paid.q.total]); await r.balanced()
  } finally { await r.close() }
})
test('every audited command has a plain name in three languages', async () => {
  // A computed path keeps the browser code out of the server type check.
  const at = (p: string) => new URL(p, import.meta.url).pathname, { actWords } = await import(at('../web/src/staff/office/acts.ts')), files = readdirSync(at('../server'), { recursive: true }).map(String).filter(f => f.endsWith('.ts')).map(f => readFileSync(at('../server/' + f), 'utf8')).join('\n')
  const ops = new Set([...Object.keys(registry), ...[...files.matchAll(/(?:'(?:system|customer)',|t!?\.person, |note\()'([a-z]+\.[a-z_]+)'/g)].map(m => m[1])]); assert.ok(ops.size > 90)
  assert.deepEqual([...ops].filter(op => actWords['did.' + op]?.length !== 3), [])
})
const profile = { ID: { legal_name: 'PT Contoh & Rekan', tax_id: '0012345678901000', branch_id: '0012345678901000000000', street: 'Jalan Contoh 1', city: 'Jakarta', phone: '+62210000000', evidence: ['Synthetic'] }, MY: { legal_name: 'Contoh Sdn Bhd', tax_id: 'C1234567890', reg_no: '202601000001', msic: '47722', activity: 'Retail sale of perfume', street: 'Jalan Contoh 1', city: 'Kuala Lumpur', postcode: '50480', state_code: '14', phone: '+60300000000', evidence: ['Synthetic'] } }
test('R110 one-buyer tax files follow the official layout, name what is missing and freeze when filed', async () => {
  for (const m of markets) {
    const r = await open(); try {
      const sale = await r.sale(m, r.w[m].sku.S02), base = { template: m === 'ID' ? 'coretax' : 'myinvois', template_version: '9', applicability: 'Business buyer', order: sale.id }, save = async (data: Row) => { const d = await r.do(m, 'finance', 'doc.save', { kind: 'filing', data }); return { id: d.id, v: await r.view(m, 'finance', 'filing', { id: d.id }) } }
      const bare = (await save(base)).v; assert.equal(bare.file, null); for (const code of ['VERSION', 'NO_SELLER', 'TAX_CODE', 'BUYER_FIELD']) assert.ok(bare.findings.some((f: Row) => f.code === code && f.stop), code)
      await r.approve(m, 'finance', 'controller', 'tax_profile', '', profile[m])
      const buyer = m === 'ID' ? { template_version: '1.6.1', tax_code: 'ID04', buyer_name: 'PT <Hotel>', buyer_id_type: 'TIN', buyer_id: '0099999999999000', buyer_branch: '0099999999999000000000', buyer_address: 'Jalan Hotel 2' } : { template_version: '1.0', tax_code: 'MY06', buyer_name: 'Hotel <One>', buyer_tin: 'C9999999990', buyer_id_type: 'BRN', buyer_id: '202601000002', buyer_address: 'Jalan Hotel 2', buyer_city: 'Ipoh', buyer_state: '08', buyer_phone: '+60500000000' }
      const { id, v } = await save({ ...base, ...buyer }); assert.deepEqual(v.findings, []); const x = v.file.text as string
      if (m === 'ID') {
        assert.deepEqual([...x.matchAll(/<(\w+)[ >]/g)].map(k => k[1]), ['TaxInvoiceBulk', 'TIN', 'ListOfTaxInvoice', 'TaxInvoice', 'TaxInvoiceDate', 'TaxInvoiceOpt', 'TrxCode', 'AddInfo', 'CustomDoc', 'CustomDocMonthYear', 'RefDesc', 'FacilityStamp', 'SellerIDTKU', 'BuyerTin', 'BuyerDocument', 'BuyerCountry', 'BuyerDocumentNumber', 'BuyerName', 'BuyerAdress', 'BuyerEmail', 'BuyerIDTKU', 'ListOfGoodService', 'GoodService', 'Opt', 'Code', 'Name', 'Unit', 'Price', 'Qty', 'TotalDiscount', 'TaxBase', 'OtherTaxBase', 'VATRate', 'VAT', 'STLGRate', 'STLG'])
        const n = (k: string) => Number(new RegExp(`<${k}>([\\d.]+)<`).exec(x)![1]); assert.ok(Math.abs(n('OtherTaxBase') - n('TaxBase') * 11 / 12) < 0.01); assert.ok(Math.abs(n('VAT') - v.packet.document.tax) <= 1); assert.ok(x.includes('PT &lt;Hotel&gt;') && x.includes('<TrxCode>04</TrxCode>'))
      } else for (const k of ['listVersionID="1.0"', '<cbc:ID schemeID="BRN">202601000002</cbc:ID>', 'listID="CLASS">022<', 'Hotel &lt;One&gt;', `<cbc:PayableAmount currencyID="MYR">${(sale.total / 100).toFixed(2)}<`, 'name="Retail sale of perfume">47722<']) assert.ok(x.includes(k), k)
      await r.do(m, 'controller', 'doc.move', { id, rev: 1, to: 'approved', reason: 'Checked' }); await r.do(m, 'finance', 'doc.move', { id, rev: 1, to: 'pending', reason: 'Uploaded by hand' })
      await r.approve(m, 'finance', 'controller', 'tax_profile', '', { ...profile[m], legal_name: 'New name' }); assert.equal((await r.view(m, 'finance', 'filing', { id })).file.text, x)
      const log = await r.db.all("SELECT detail FROM audit WHERE op='doc.save'"); assert.equal(JSON.stringify(log).includes('Jalan Hotel'), false); assert.equal(JSON.stringify(log).includes('0099999999999000'), false)
      await refuses(r.view(m, 'manager', 'filing', { id }), 'FORBIDDEN')
    } finally { await r.close() }
  }
})
test('R110 a month file holds each handover once and leaves out what has its own document', async () => {
  for (const m of markets) {
    const r = await open(); try {
      await r.approve(m, 'finance', 'controller', 'tax_profile', '', profile[m]); const a = await r.sale(m, r.w[m].sku.S02), b = await r.sale(m, r.w[m].sku.S02), month = (await r.view(m, 'finance', 'filing', { id: (await r.do(m, 'finance', 'doc.save', { kind: 'filing', data: { template: m === 'ID' ? 'coretax' : 'myinvois', template_version: '1', applicability: 'x', order: a.id } })).id })).packet.document.day.slice(0, 7)
      const data = { template: m === 'ID' ? 'coretax_retail' : 'myinvois_month', template_version: m === 'ID' ? '1.A5/1.A9/1.B' : '1.0', tax_code: m === 'ID' ? 'Normal' : 'MY06', applicability: 'Consumers', month }, saved = await r.do(m, 'finance', 'doc.save', { kind: 'filing', data }), show = () => r.view(m, 'finance', 'filing', { id: saved.id })
      await refuses(r.do(m, 'finance', 'doc.save', { kind: 'filing', data: { ...data, month: '' } }), 'INPUT'); assert.ok((await show()).findings.some((f: Row) => f.code === 'MONTH_OPEN'))
      const own = await r.do(m, 'finance', 'doc.save', { kind: 'filing', data: { template: m === 'ID' ? 'coretax' : 'myinvois', template_version: '1', applicability: 'Own invoice', order: b.id } })
      // The month is over at midnight in the company's own country: an hour earlier in Malaysia than in Indonesia.
      const start = r.now, open = async (at: string) => { r.now = Date.parse(at); return (await show()).findings.some((f: Row) => f.code === 'MONTH_OPEN') }, end = m === 'ID' ? '2026-12-31T17:00:00Z' : '2026-12-31T16:00:00Z'
      assert.deepEqual([await open(new Date(Date.parse(end) - 60000).toISOString()), await open(end)], [true, false])
      r.now = T0 + 40 * DAY; const v = await show(); assert.deepEqual(v.findings.filter((f: Row) => f.stop), []); assert.equal(v.packet.document.total, a.total + b.total)
      if (m === 'ID') { const rows = v.file.text.trim().split('\r\n'); assert.equal(rows[0], 'TrxCode,BuyerName,BuyerIdOpt,BuyerIdNumber,GoodServiceOpt,SerialNo,TransactionDate,TaxBaseSellingPrice,OtherTaxBaseSellingPrice,VAT,STLG,Info'); assert.equal(rows.length, 3); assert.match(rows[1], /^Normal,-,NIK,0{16},A,[^,]+,\d\d\/\d\d\/\d{4},\d+,\d+,\d+,0,$/) }
      else { assert.ok(v.file.text.includes('EI00000000010') && v.file.text.includes('listID="CLASS">004<')); assert.equal(v.file.text.match(/<cac:InvoiceLine>/g).length, 1) }
      r.now = start; await r.do(m, 'controller', 'doc.move', { id: own.id, rev: 1, to: 'approved', reason: 'Checked' }); r.now = T0 + 40 * DAY; const less = await show(); assert.equal(less.packet.document.total, a.total); assert.ok(less.findings.some((f: Row) => f.code === 'OWN_DOCUMENT' && f.n === 1))
    } finally { await r.close() }
  }
})
test('R106 a quote shows its tax, and reservations, dispatch and invoices follow its tier prices', async () => {
  for (const m of markets) {
    const r = await open(); try {
      const { sku, store } = r.w[m], unit = m === 'ID' ? 300000 : 12000, off = m === 'ID' ? 250000 : 10000
      const a = await r.approve(m, 'buyer', 'finance', 'trade_account', 'x', { legal_name: 'Hotel', territories: [m], rights: 'x', credit_limit: unit * 20, contact: 'x', addresses: ['Jalan Contoh 1, Kota'], expires: '2027-06-01' }), data = { account: a, location: store, lines: [`${sku.S01}|10|${unit}`], tiers: [`${sku.S01}|3|${off}`], min_units: 5, deposit: 0, lead_days: 1, sample_allowance: 0, artwork: 'A', partial: true, expires: '2027-06-01' }
      for (const tiers of [[`${sku.S01}|11|${off}`], [`${sku.S01}|3|${unit}`], [`${sku.S01}|1|${off}`], [`${sku.S02}|3|${off}`]]) await refuses(r.do(m, 'buyer', 'doc.save', { kind: 'trade_quote', data: { ...data, tiers } }), 'TIERS')
      const id = await r.approve(m, 'buyer', 'finance', 'trade_quote', 'x', data), q = (await r.view(m, 'buyer', 'trade')).quotes[0]; assert.equal(q.total, off * 10); assert.equal(q.tax, off * 10 - Math.round(off * 10 * 10000 / (10000 + q.lines[0].tax_bp)))
      await r.do(m, 'manager', 'trade.accept', { quote: id, rev: 1, artwork: 'A', evidence: 'x' }); const take = (qty: number) => r.do(m, 'manager', 'trade.reserve', { quote: id, keep_days: 9, recipients: [{ address: 'Jalan Contoh 1, Kota', sku: sku.S01, qty }] }), units = async () => (await r.db.all('SELECT unit,state FROM trade_parcel WHERE quote=? ORDER BY rowid', id).catch(() => r.db.all('SELECT unit,state FROM trade_parcel WHERE quote=?', id))).map(x => x.unit)
      await take(1); assert.deepEqual(await units(), [unit]); await take(2); assert.deepEqual(await units(), [off, off])
      const parcels = (await r.view(m, 'buyer', 'trade')).parcels, two = parcels.find((p: Row) => p.qty === 2), one = parcels.find((p: Row) => p.qty === 1); await r.do(m, 'manager', 'trade.release', { parcel: one.id, reason: 'x' })
      assert.equal((await r.db.one('SELECT unit FROM trade_parcel WHERE id=?', two.id))!.unit, unit); assert.equal((await r.do(m, 'manager', 'trade.dispatch', { parcel: two.id, evidence: 'x' })).invoiced, unit * 2)
      await refuses(r.do(m, 'manager', 'trade.deliver', { parcel: one.id, evidence: 'x' }), 'PARCEL'); await r.do(m, 'manager', 'trade.deliver', { parcel: two.id, evidence: 'Signed: front desk' }); await refuses(r.do(m, 'manager', 'trade.deliver', { parcel: two.id, evidence: 'again' }), 'ALREADY_DELIVERED'); assert.equal((await r.view(m, 'manager', 'trade')).parcels.find((p: Row) => p.id === two.id).delivered, 'Signed: front desk')
      await take(1); assert.equal((await r.db.one('SELECT unit FROM trade_parcel WHERE id=?', two.id))!.unit, unit); assert.equal('tax' in (await r.view(m, 'warehouse', 'trade')).quotes[0], false); await r.balanced()
    } finally { await r.close() }
  }
})
test('R115 a campaign reports its margin after returns and says when attribution is missing', async () => {
  for (const m of markets) {
    const r = await open(); try {
      const promo = await r.approve(m, 'marketing', 'finance', 'promotion', 'x', { type: 'percent', value: 1000, min_basket: 0, priority: 1, stackable: false, skus: [r.w[m].sku.S01], exclude: [], channels: ['*'], funded_by: 'seller', starts: '2026-12-01', expires: '2027-01-01' }), base = { audience: 'Members', purpose: 'marketing', channel: 'email', exclusions: 'none', budget: 1000, budget_owner: 'Lead', holdout_bp: 0, starts: '2026-12-01', expires: '2026-12-31' }
      await refuses(r.do(m, 'marketing', 'doc.save', { kind: 'campaign', data: { ...base, promotion: 'dc_missing' } }), 'PROMOTION'); const linked = await r.approve(m, 'marketing', 'finance', 'campaign', 'x', { ...base, promotion: promo }), bare = await r.approve(m, 'marketing', 'finance', 'campaign', 'x', base)
      const s = await r.sale(m, r.w[m].sku.S01, 2); await r.sale(m, r.w[m].sku.S02); const at = async (id: string, who = 'finance') => (await r.view(m, who, 'campaigns')).items.find((x: Row) => x.id === id), l = (await r.db.one('SELECT * FROM order_line WHERE order_id=?', s.id))!, cost = (await r.db.one('SELECT sum(h.qty*t.unit_cost) n FROM hold h JOIN lot t ON t.id=h.lot WHERE h.line=?', l.id))!.n
      const x = await at(linked); assert.equal(x.orders, 1); assert.equal(x.unlinked, 1); assert.equal(x.sales, l.net - l.tax); assert.equal(x.margin, l.net - l.tax - cost); assert.equal(x.after_budget, x.margin - 1000)
      const none = await at(bare); assert.equal(none.linked, false); assert.equal(none.margin, undefined); assert.equal('margin' in await at(linked, 'marketing'), false)
      const lot = (await r.db.one('SELECT lot FROM hold WHERE line=?', l.id))!.lot; await r.db.batch([r.db.q("INSERT INTO rma(id,entity,order_id,line,qty,reason,seal,state,value,lot,disposition,due,at) SELECT 'rm_t',entity,order_id,id,1,'x','sealed','closed',net/2,?,'restock',0,0 FROM order_line WHERE id=?", lot, l.id), r.db.q('UPDATE order_line SET returned=1 WHERE id=?', l.id)])
      const y = await at(linked); assert.equal(y.returned, 1); assert.ok(Math.abs(y.margin * 2 - x.margin) <= 3, `${y.margin} ${x.margin}`)
    } finally { await r.close() }
  }
})
test('R110 a month or a sale is declared once, also when two people approve at the same moment', async () => {
  for (const m of markets) {
    const r = await open(); try {
      await r.approve(m, 'finance', 'controller', 'tax_profile', '', profile[m]); const a = await r.sale(m, r.w[m].sku.S02), b = await r.sale(m, r.w[m].sku.S02), ym = (await r.db.one("SELECT substr(day,1,7) ym FROM journal WHERE ref LIKE 'fulfil:%' LIMIT 1"))!.ym
      const whole = { template: m === 'ID' ? 'coretax_retail' : 'myinvois_month', template_version: m === 'ID' ? '1.A5/1.A9/1.B' : '1.0', tax_code: m === 'ID' ? 'Normal' : 'MY06', applicability: 'Consumers', month: ym }, alone = (order: string) => ({ template: m === 'ID' ? 'coretax' : 'myinvois', template_version: '1', applicability: 'Own invoice', order })
      const save = async (data: Row) => (await r.do(m, 'finance', 'doc.save', { kind: 'filing', data })).id as string, move = (id: string, to: string, who = 'controller') => r.do(m, who, 'doc.move', { id, rev: 1, to, reason: 'Checked' }), codes = async (id: string) => (await r.view(m, 'finance', 'filing', { id })).findings.map((f: Row) => f.code), live = async (k: string) => (await r.db.one(`SELECT count(*) n FROM doc WHERE kind='filing' AND state<>'draft' AND json_extract(data,'$.${k}') IS NOT NULL`))!.n
      // A sale with its own document first: the frozen month file does not hold it, so its later edit is still free.
      const own = await save(alone(b.id)); await move(own, 'approved'); await refuses(save(alone(b.id)).then(id => move(id, 'approved')), 'ALREADY_FILED')
      const x = await save(whole), y = await save(whole), won = await Promise.allSettled([move(x, 'approved'), move(y, 'approved')]); assert.equal(won.filter(w => w.status === 'fulfilled').length, 1); assert.equal(await live('month'), 1)
      const first = won[0].status === 'fulfilled' ? x : y, second = first === x ? y : x; await refuses(move(second, 'approved'), 'ALREADY_FILED'); assert.ok((await codes(second)).includes('ALREADY_FILED')); assert.ok(!(await codes(first)).includes('ALREADY_FILED'))
      const late = await save(alone(a.id)); await refuses(move(late, 'approved'), 'IN_MONTH_FILE'); assert.ok((await codes(late)).includes('IN_MONTH_FILE'))
      await move(first, 'pending', 'finance'); await refuses(move(late, 'approved'), 'IN_MONTH_FILE')
      await r.do(m, 'finance', 'doc.save', { id: own, rev: 1, kind: 'filing', data: alone(b.id) }); await r.do(m, 'controller', 'doc.move', { id: own, rev: 2, to: 'approved', reason: 'Checked' })
      // Only the correction may take the place of a rejected file.
      await r.do(m, 'finance', 'filing.result', { id: first, rev: 1, outcome: 'rejected', reference: 'R-1', reason: 'Wrong code' }); await refuses(move(second, 'approved'), 'ALREADY_FILED')
      const fix = await save({ ...whole, corrects: first }); await move(fix, 'approved'); await refuses(move(second, 'approved'), 'ALREADY_FILED')
    } finally { await r.close() }
    const q = await open(); try {
      const s = await q.sale(m, q.w[m].sku.S02), ym = (await q.db.one("SELECT substr(day,1,7) ym FROM journal WHERE ref LIKE 'fulfil:%' LIMIT 1"))!.ym, ids: string[] = []
      for (const data of [{ template: m === 'ID' ? 'coretax_retail' : 'myinvois_month', month: ym }, { template: m === 'ID' ? 'coretax' : 'myinvois', order: s.id }]) ids.push((await q.do(m, 'finance', 'doc.save', { kind: 'filing', data: { template_version: '1', applicability: 'x', ...data } })).id)
      await Promise.allSettled(ids.map(id => q.do(m, 'controller', 'doc.move', { id, rev: 1, to: 'approved', reason: 'Checked' })))
      const month = await q.view(m, 'finance', 'filing', { id: ids[0] }), single = (await q.db.one('SELECT state FROM doc WHERE id=?', ids[1]))!.state; assert.equal(month.packet.lines.length + Number(single === 'approved'), 1, m + ': the sale stands in exactly one document')
    } finally { await q.close() }
  }
})
test('R110 the tax allowance follows the rounded lines of a receipt', async () => {
  const r = await open(); try {
    await r.approve('ID', 'finance', 'controller', 'tax_profile', '', profile.ID); await r.sale('ID', r.w.ID.sku.S02); const j = (await r.db.one("SELECT j.id,j.day,h.order_id o FROM journal j JOIN hold h ON h.id=substr(j.ref,8) WHERE j.ref LIKE 'fulfil:%'"))!
    const f = await r.do('ID', 'finance', 'doc.save', { kind: 'filing', data: { template: 'coretax_retail', template_version: '1.A5/1.A9/1.B', tax_code: 'Normal', applicability: 'x', month: j.day.slice(0, 7) } }); r.now = T0 + 40 * DAY; const show = () => r.view('ID', 'finance', 'filing', { id: f.id }) as Promise<Row>
    assert.equal((await show()).packet.lines[0].rounded, 1); assert.ok((await show()).file)
    // One rounded line never excuses two rupiah.
    await r.db.raw.batch([r.db.raw.prepare('DROP TRIGGER journal_line_keep'), r.db.raw.prepare("UPDATE journal_line SET amount=amount-2 WHERE account='tax_payable' AND journal=?").bind(j.id)]); assert.ok((await show()).findings.some((x: Row) => x.code === 'TAX_MISMATCH' && x.n === 1))
  } finally { await r.close() }
})

const statesOf = (x: Row) => Object.fromEntries(x.steps.map((s: Row) => [s.id, s.state])), codes = (x: Row, id: string) => x.steps.find((s: Row) => s.id === id).items.map((i: Row) => i.code + (i.n ? ':' + i.n : ''))
for (const m of markets) test(`R110 ${m}: the month path names the oldest open month and moves on step by step`, async () => {
  const r = await open(Date.parse('2026-11-20T04:00:00Z')); try {
    const see = (who = 'finance', ym = '') => r.view(m, who, 'month', ym ? { ym } : {}), e = r.w[m].entity, template = m === 'ID' ? 'coretax_retail' : 'myinvois_month', version = m === 'ID' ? 'ID04' : 'MY06'
    await r.do(m, 'finance', 'bank.import', { account: 'BCA-1', rows: [{ reference: 'TRF-1', amount: 5000, day: '2026-11-19' }] })
    await r.do(m, 'finance', 'tender.record', { kind: 'transfer', amount: 5000, reference: 'NOBODY-1', location: r.w[m].store, evidence: 'provider_confirmed' })
    let x = await see(); assert.equal(x.ym, '2026-11'); assert.equal(x.running, true); assert.equal(statesOf(x).close, 'wait'); assert.deepEqual(codes(x, 'bank'), ['BANK_OPEN:1']); assert.deepEqual(codes(x, 'tills'), ['PAYMENT_UNRESOLVED:1']); assert.equal(x.next, 'tills')
    r.now = Date.parse('2026-12-03T04:00:00Z'); for (const who of Object.values(r.w[m].who)) (who as Row).stepUp = r.now + 3600000
    x = await see(); assert.equal(x.ym, '2026-11', 'the month that needs work comes first'); assert.equal(x.running, false); assert.deepEqual(statesOf(x), { tills: 'open', payouts: 'done', bank: 'open', close: 'later', file: 'later' })
    const tender = (await r.db.one("SELECT id FROM tender WHERE entity=? AND state='review'", e))!.id; const back = await r.do(m, 'finance', 'tender.return', { id: tender, reference: 'BACK-1', reason: 'Sent back' })
    // While the request waits for a second person, the list says so. A request that ran out can be made again.
    const listed = async () => (await r.view(m, 'finance', 'tenders')).review.map((x: any) => x.asked); assert.deepEqual(await listed(), [true]); r.now += 4 * 86400000; assert.deepEqual(await listed(), [false]); r.now -= 4 * 86400000
    await r.do(m, 'owner', 'approval.decide', { id: back.pending, accept: true, reason: 'Checked' })
    x = await see(); assert.deepEqual(statesOf(x), { tills: 'done', payouts: 'done', bank: 'open', close: 'open', file: 'open' }, 'an open bank line does not stop the close'); assert.deepEqual(codes(x, 'file'), ['NO_SELLER', 'FILE_AFTER'], 'the tax identity is asked for before the close'); assert.equal(x.next, 'bank')
    const asked = await r.do(m, 'finance', 'period.close', { ym: '2026-11', stock_checked: true, tax_checked: true, supplier_checked: true, note: 'Checked' })
    assert.deepEqual(codes(await see(), 'close'), ['CLOSE_SENT']); assert.deepEqual(codes(await see('owner'), 'close'), ['CLOSE_ASKED'])
    await r.do(m, 'owner', 'approval.decide', { id: asked.pending, accept: true, reason: 'Checked' })
    x = await see(); assert.equal(x.ym, '2026-11', 'the tax file still belongs to the closed month'); assert.equal(statesOf(x).close, 'done'); assert.deepEqual(codes(x, 'file'), ['FILE_NONE'])
    const f = await r.do(m, 'finance', 'doc.save', { kind: 'filing', data: { template, template_version: '1', applicability: 'Monthly', month: '2026-11', tax_code: version } })
    x = await see(); assert.equal(x.steps[4].items[0].code, 'FILE_DRAFT'); assert.equal(x.steps[4].items[0].id, f.id)
    for (const [state, step, code] of [['approved', 'open', 'FILE_SEND'], ['pending', 'wait', 'FILE_ANSWER'], ['rejected', 'open', 'FILE_REFUSED']]) { await r.db.q('UPDATE doc SET state=? WHERE id=?', state, f.id).run(); x = await see(); assert.equal(statesOf(x).file, step); assert.deepEqual(codes(x, 'file'), [code]) }
    await r.db.q("UPDATE doc SET state='acknowledged' WHERE id=?", f.id).run(); assert.equal((await see()).ym, '2026-12', 'a finished month gives way to the current one'); assert.equal((await see('finance', '2026-11')).steps[4].state, 'done')
    assert.equal((await see('finance', '2027-05')).ym, '2026-12', 'a month that has not begun is not shown')
  } finally { await r.close() }
})
for (const m of markets) test(`R006 ${m}: a role in one store is offered no company-wide action and opens no tax file`, async () => {
  const r = await open(); try {
    for (const role of ['owner', 'admin', 'finance'] as const) r.w[m].who['near-' + role] = await staff(r.env, r.w[m].entity, m.toLowerCase() + '.near-' + role, [[role, r.w[m].store]], r.now)
    for (const role of ['owner', 'admin', 'finance']) { const me = await r.view(m, 'near-' + role, 'me'); assert.deepEqual(me.can.filter((op: string) => registry[op].wide), [], role); assert.ok(me.can.length > 0); assert.ok(!me.kinds.some((k: Row) => ['filing', 'tax_profile'].includes(k.kind))) }
    assert.ok((await r.view(m, 'finance', 'me')).can.includes('period.close')); assert.ok((await r.view(m, 'finance', 'me')).kinds.some((k: Row) => k.kind === 'filing' && k.canWrite))
    await refuses(r.view(m, 'near-finance', 'month'), 'COMPANY_ONLY'); for (const kind of ['filing', 'tax_profile']) await assert.rejects(r.view(m, 'near-finance', 'docs', { kind }))
    const data = { template: 'internal', template_version: '1', applicability: 'Example' }; await refuses(r.do(m, 'near-finance', 'doc.save', { kind: 'filing', data }), 'COMPANY_ONLY')
    const f = await r.do(m, 'finance', 'doc.save', { kind: 'filing', data }); await assert.rejects(r.view(m, 'near-finance', 'doc', { id: f.id })); await refuses(r.do(m, 'near-owner', 'doc.move', { id: f.id, rev: 1, to: 'approved', reason: 'Checked' }), 'COMPANY_ONLY')
  } finally { await r.close() }
})

test('an entry in the books names its order, lot or till, and only within its own company', async () => {
  const t = await open(); try {
    const w = t.w.ID, sale = await t.sale('ID', w.sku.S02), number = (await t.db.one('SELECT number FROM orders WHERE id=?', sale.id))!.number, shift = (await t.view('ID', 'cashier', 'till')).shift.id
    await t.do('ID', 'cashier', 'shift.cash', { shift, kind: 'paid_in', amount: 1000, reason: 'Change' }); const { entries } = await t.view('ID', 'finance', 'books'), of = (kind: string) => entries.filter((e: Row) => e.ref.startsWith(kind + ':'))
    for (const kind of ['fulfil', 'tender']) assert.deepEqual([of(kind)[0].about, of(kind)[0].order], [number, sale.id], kind)
    const lot = of('receive').find((e: Row) => e.lot === w.lot.S02); assert.match(lot.about, /Sela · /); assert.ok(of('receive').every((e: Row) => e.about && e.lot)); assert.match(of('cash')[0].about, / · /)
    const led = await t.view('ID', 'finance', 'ledger', { account: 'inventory', ym: entries[0].day.slice(0, 7) }); assert.ok(led.items.every((e: Row) => e.about)); assert.ok(!JSON.stringify((await t.view('MY', 'finance', 'books')).entries).includes(number))
  } finally { await t.close() }
})

test('sales are compared with the same number of days before, by day and by product, and add up as in the report', async () => {
  const r = await open(); try {
    const w = r.w.ID, one = await r.sale('ID', w.sku.S01, 2), old = await r.sale('ID', w.sku.S01), gone = await r.sale('ID', w.sku.P01), today = (await r.db.one('SELECT day FROM orders WHERE id=?', one.id))!.day as string, day = (n: number) => new Date(Date.parse(today) + n * 86400000).toISOString().slice(0, 10)
    for (const [id, back] of [[old.id, -7], [gone.id, -8]] as const) await r.db.batch([r.db.q('UPDATE orders SET day=? WHERE id=?', day(back), id)])
    const t = await r.view('ID', 'finance', 'trend', { from: day(-6), to: today }), rep = await r.view('ID', 'finance', 'report', { from: day(-6), to: today }), sum = (l: Row[], k: string) => l.reduce((a, x) => a + x[k], 0)
    assert.deepEqual(t.before, { from: day(-13), to: day(-7) }); assert.equal(t.days.length, 7); assert.equal(t.days.at(-1).day, today); assert.equal(sum(t.days, 'sales'), sum(rep.lines, 'sales')); assert.equal(t.sales, sum(rep.lines, 'sales')); assert.equal(t.sales_before, sum((await r.view('ID', 'finance', 'report', t.before)).lines, 'sales')); assert(t.sales_before > 0)
    assert.equal(t.best.length, 1); assert.deepEqual([t.best[0].id, t.best[0].units, t.best[0].units_before], [w.sku.S01, 2, 1]); assert.deepEqual(t.fell.map((x: Row) => [x.id, x.sales]), [[w.sku.P01, 0]]); assert(t.best[0].name && !('unit_cost' in t.best[0]))
    assert.equal((await r.view('ID', 'manager', 'trend', { from: today, to: today })).units, 2); assert.equal((await r.view('MY', 'finance', 'trend')).sales, 0); const long = await r.view('ID', 'finance', 'trend', { from: '2020-01-01', to: today }); assert.equal(long.before, null); assert.deepEqual(long.days, []); assert.equal(long.units, 4)
    await refuses(r.view('ID', 'cashier', 'trend'), 'FORBIDDEN'); await refuses(r.view('ID', 'finance', 'trend', { from: '2026-12-10', to: '2026-12-01' }), 'INPUT')
  } finally { await r.close() }
})
test('long spans are drawn in weeks and nothing before gives no percentage', () => {
  const days = Array.from({ length: 90 }, (_, i) => ({ day: new Date(Date.UTC(2026, 0, 1 + i)).toISOString().slice(0, 10), units: 1, sales: 10 })), b = bars(days); assert.equal(b.length, 13); assert.deepEqual(b[0], { from: '2026-01-01', to: '2026-01-07', units: 7, sales: 70 }); assert.equal(b.at(-1)!.units, 6); assert.equal(bars(days.slice(0, 30)).length, 30); assert.deepEqual(bars([]), [])
  assert.equal(change(5, 0), null); assert.equal(change(15, 10), 50); assert.equal(change(0, 10), -100)
})

test('a care request keeps the number and the name of an old order and customer', async () => {
  const r = await open(); try {
    const w = r.w.ID, sale = await r.sale('ID', w.sku.S01), number = (await r.db.one('SELECT number FROM orders WHERE id=?', sale.id))!.number, cu = 'cu_named', find = async (id: string, who = 'care') => (await r.view('ID', who, 'docs', { kind: 'care' })).items.find((x: Row) => x.id === id)
    await r.db.batch([r.db.q("INSERT INTO customer(id,entity,name,at) VALUES(?,?,'Sari Dewi',?)", cu, w.entity, r.now)]); const file = (data: Row) => r.do('ID', 'care', 'doc.save', { kind: 'care', data: { topic: 'Late parcel', location: w.store, note: 'Call back', due: '2027-01-20', ...data } }), one = await file({ order: sale.id, customer: cu }), plain = await file({})
    assert.deepEqual((await find(one.id)).named, { order: number, customer: 'Sari Dewi' }); assert.equal('named' in (await find(plain.id)), false); await r.db.batch([r.db.q("UPDATE customer SET state='erased' WHERE id=?", cu)]); assert.deepEqual((await find(one.id)).named, { order: number })
  } finally { await r.close() }
})
