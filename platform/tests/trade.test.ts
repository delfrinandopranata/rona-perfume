// A trade order when it does not go straight: parcels that come back or get lost, a deposit nobody needs any more, a lot stopped under a reservation.
import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { open } from './rig.ts'
import type { Rig } from './rig.ts'
import { dayIn, DAY } from '../server/core.ts'
import type { Row } from '../server/core.ts'
import { staff } from '../tools/seed.ts'
import { disagree } from './days.ts'

let t: Rig, n = 0
before(async () => { t = await open() }); after(async () => { await t.close() })
type M = 'ID' | 'MY'
const markets: M[] = ['ID', 'MY'], code = (e: Promise<unknown>) => e.then(() => 'done', (x: Row) => String(x.code)), unit = (m: M) => m === 'ID' ? 300000 : 9001, street = 'Jalan Contoh 1, Kota Contoh'
const deal = async (m: M, o: Row = {}, a: Row = {}, sku = t.w[m].sku.S01) => {
  const account = await t.approve(m, 'buyer', 'finance', 'trade_account', '', { legal_name: 'Example Hotel ' + ++n, territories: [m], rights: 'Gifts for guests', credit_limit: 900000000, contact: 'Fictional', expires: '2027-06-01', ...a })
  const quote = await t.approve(m, 'buyer', 'finance', 'trade_quote', '', { account, location: t.w[m].store, lines: [`${sku}|6|${unit(m)}`], min_units: 1, deposit: 0, lead_days: 7, sample_allowance: 0, artwork: 'A', partial: true, expires: '2027-01-09', ...o })
  await t.do(m, 'buyer', 'trade.accept', { quote, rev: 1, artwork: 'A', evidence: 'Signed' })
  const see = async () => { const x = await t.view(m, 'finance', 'trade', { quote }); return { quote: x.quotes.find((q: Row) => q.id === quote) as Row, account: x.accounts.find((y: Row) => y.id === account) as Row, parcels: x.parcels as Row[] } }
  const reserve = async (qty: number) => { const had = (await see()).parcels.map(p => p.id); await t.do(m, 'warehouse', 'trade.reserve', { quote, keep_days: 30, recipients: [{ address: street, sku, qty }] }); return (await see()).parcels.find(p => !had.includes(p.id))!.id as string }
  const send = async (qty: number) => { const parcel = await reserve(qty); await t.do(m, 'warehouse', 'trade.dispatch', { parcel, evidence: 'Courier' }); return parcel }
  const pay = (amount: number) => t.do(m, 'finance', 'trade.payment', { quote, kind: 'transfer', amount, reference: 'TR-' + ++n })
  const giveBack = (amount: number) => t.dual(m, 'finance', 'owner', 'trade.refund', { quote, amount, reason: 'Fewer guests' })
  return { account, quote, see, reserve, send, pay, giveBack }
}
const back = (m: M, parcel: string, qty: number, goods = 'sealed') => t.do(m, 'warehouse', 'trade.return', { parcel, qty, goods, note: 'Refused at the door' })
const stock = async (m: M, lot: string, bucket: string) => (await t.db.one('SELECT qty FROM stock WHERE lot=? AND location=? AND bucket=?', lot, t.w[m].store, bucket))?.qty as number ?? 0

test('R108.1 units of a trade parcel that come back leave the invoice, the report and the tax, and wait in quarantine', async () => {
  for (const m of markets) {
    const d = await deal(m), u = unit(m), p = await d.send(3), lot = (await t.db.one('SELECT lot FROM trade_parcel WHERE id=?', p))!.lot, tax = await t.account(m, 'tax_payable'), cogs = await t.account(m, 'cogs'), stands = await stock(m, lot, 'quarantine')
    assert.equal((await d.see()).account.owed, 3 * u); assert.equal(await code(back(m, p, 4)), 'RETURN_CEILING')
    await back(m, p, 1); let x = await d.see(); assert.deepEqual([x.account.owed, x.parcels[0].back, x.quote.lines[0].sent], [2 * u, 1, 2]); assert.equal(await stock(m, lot, 'quarantine'), stands + 1); assert.ok(await t.account(m, 'cogs') < cogs)
    // A lost or opened one is credited too, and its cost stays.
    const kept = await t.account(m, 'cogs'); await back(m, p, 1, 'lost'); await back(m, p, 1, 'opened'); x = await d.see(); assert.deepEqual([x.account.owed, x.quote.lines[0].sent, await t.account(m, 'cogs')], [0, 0, kept]); assert.equal(await code(back(m, p, 1)), 'RETURN_CEILING')
    const rate = await t.account(m, 'tax_payable') - tax; assert.ok(rate >= 0); assert.equal(await t.account(m, 'revenue:trade'), 0, 'nothing stays sold'); assert.equal(await t.account(m, 'tax_payable') <= 0, true)
    // The units can be sent again on the same quote.
    await d.send(6); assert.equal(await code(d.reserve(1)), 'OVER_QUOTE'); await t.balanced(); assert.deepEqual(await disagree(t, m), [])
    const other = await deal(m), held = await other.reserve(1); assert.equal(await code(back(m, held, 1)), 'PARCEL'); await t.do(m, 'warehouse', 'trade.release', { parcel: held, reason: 'x' }); assert.equal(await code(back(m, held, 1)), 'PARCEL')
  }
})
test('R108.1 what a parcel is credited for after it was paid is held for the buyer, and the tax file of the parcel says so', async () => {
  for (const m of markets) {
    const d = await deal(m), u = unit(m), p = await d.send(2); await d.pay(2 * u); await back(m, p, 1); const x = await d.see(); assert.deepEqual([x.account.owed, x.account.prepaid, x.quote.paid], [0, u, 2 * u])
    const f = await t.do(m, 'finance', 'doc.save', { kind: 'filing', data: { template: 'internal', template_version: '1.0', tax_code: 'Normal', applicability: 'Business buyer', parcel: p } }), found = (await t.view(m, 'finance', 'filing', { id: f.id })).findings.find((y: Row) => y.code === 'PARCEL_BACK'); assert.equal(found?.n, 1); assert.deepEqual(await disagree(t, m), [])
  }
})
test('R106.1 a deposit larger than what was taken goes back after a second person agrees, once, and the bank line settles it', async () => {
  for (const m of markets) {
    const u = unit(m), d = await deal(m, { deposit: 3 * u }); await d.pay(3 * u); await d.send(1); let x = await d.see(); assert.deepEqual([x.account.prepaid, x.quote.paid], [2 * u, 3 * u])
    assert.equal(await code(d.giveBack(2 * u + 1)), 'REFUND_CEILING'); await d.giveBack(2 * u); x = await d.see(); assert.deepEqual([x.account.prepaid, x.quote.paid], [0, u]); assert.equal(await code(d.giveBack(1)), 'REFUND_CEILING')
    assert.equal(await code(d.reserve(1)), 'DEPOSIT_DUE', 'a deposit given back is not there any more')
    const out = ((await t.view(m, 'finance', 'settlements')).outgoing as Row[]).find(o => o.kind === 'refund' && o.amount === 2 * u)!; assert.match(out.label, /Example Hotel/)
    const reference = 'BANK-TR-' + ++n; await t.do(m, 'finance', 'bank.import', { account: 'MAIN', rows: [{ reference, amount: -2 * u, day: dayIn(m, t.now) }] }); const was = await t.account(m, 'bank')
    await t.do(m, 'finance', 'bank.book', { bank: (await t.db.one('SELECT id FROM bank_entry WHERE reference=?', reference))!.id, as: 'refund', target: out.id }); assert.equal(await t.account(m, 'bank'), was - 2 * u); assert.ok(!((await t.view(m, 'finance', 'settlements')).outgoing as Row[]).some(o => o.id === out.id)); assert.deepEqual(await disagree(t, m), [])
  }
})
test('R106.1 money that reserved parcels lean on stays, and one quote never gives back what another was paid', async () => {
  const m = 'ID', u = unit(m), d = await deal(m, {}, { credit_limit: 0 }); await d.pay(3 * u); const p = await d.reserve(2); assert.equal(await code(d.giveBack(2 * u)), 'CREDIT_LIMIT'); await d.giveBack(u)
  await t.do(m, 'warehouse', 'trade.release', { parcel: p, reason: 'x' }); const q = await t.approve(m, 'buyer', 'finance', 'trade_quote', '', { account: d.account, location: t.w[m].store, lines: [`${t.w[m].sku.S01}|6|${u}`], min_units: 1, deposit: 0, lead_days: 7, sample_allowance: 0, artwork: 'A', partial: true, expires: '2027-01-09' }); await t.do(m, 'buyer', 'trade.accept', { quote: q, rev: 1, artwork: 'A', evidence: 'x' })
  assert.equal(await code(t.dual(m, 'finance', 'owner', 'trade.refund', { quote: q, amount: u, reason: 'x' })), 'REFUND_CEILING'); assert.deepEqual(await disagree(t, m), [])
})
test('R108.1 a parcel whose lot was stopped says so and goes on with another lot, and a parcel that came back whole is not asked after in a recall', async () => {
  for (const m of markets) {
    const r = await open(), was = t; t = r; try {
      const d = await deal(m), w = r.w[m], gone = await d.send(1), p = await d.reserve(2), lot = (await r.db.one('SELECT lot FROM trade_parcel WHERE id=?', p))!.lot; await back(m, gone, 1); assert.equal((await d.see()).parcels.find(x => x.id === p)!.lot_state, 'released')
      await r.do(m, 'manager', 'recall.open', { lot, reason: 'Leaking caps' }); assert.equal((await d.see()).parcels.find(x => x.id === p)!.lot_state, 'recalled'); assert.equal((await r.db.one("SELECT count(*) n FROM recall_item WHERE target=?", 'trade:' + gone))!.n, 0); assert.equal(await code(r.do(m, 'warehouse', 'trade.dispatch', { parcel: p, evidence: 'x' })), 'LOT_HELD')
      assert.equal(await code(r.do(m, 'warehouse', 'trade.swap', { parcel: p })), 'SHORT'); const free = (await r.db.one("SELECT l.id FROM lot l WHERE l.entity=? AND l.sku=? AND l.state='released'", w.entity, w.sku.S01)); assert.equal(free, null)
      const next = await fresh(m); await r.do(m, 'warehouse', 'trade.swap', { parcel: p }); assert.equal((await r.db.one('SELECT lot FROM trade_parcel WHERE id=?', p))!.lot, next); assert.equal(await stock(m, lot, 'reserved'), 0); await r.do(m, 'warehouse', 'trade.dispatch', { parcel: p, evidence: 'x' }); assert.deepEqual(await disagree(r, m), [])
    } finally { t = was; await r.close() }
  }
})
test('R108.1 a lot past its date does not leave with a trade parcel', async () => {
  const r = await open(), was = t; t = r; try { const d = await deal('ID'), p = await d.reserve(1); await r.db.batch([r.db.q('UPDATE lot SET expiry=? WHERE id=(SELECT lot FROM trade_parcel WHERE id=?)', r.now - DAY, p)]); assert.equal(await code(r.do('ID', 'warehouse', 'trade.dispatch', { parcel: p, evidence: 'x' })), 'LIFE_DATE') } finally { t = was; await r.close() }
})
test('R106.1 a quote names an account that may buy, products of this company and a place that is open, and asks for no deposit above its total', async () => {
  for (const m of markets) {
    const other = m === 'ID' ? 'MY' : 'ID', w = t.w[m], d = await deal(m), data = { account: d.account, location: w.store, lines: [`${w.sku.S01}|6|${unit(m)}`], min_units: 1, deposit: 0, lead_days: 7, sample_allowance: 0, artwork: 'A', partial: true, expires: '2027-01-09' }
    const save = (o: Row) => code(t.do(m, 'buyer', 'doc.save', { kind: 'trade_quote', data: { ...data, ...o } }))
    assert.equal(await save({ account: 'nobody' }), 'TRADE_ACCOUNT'); assert.equal(await save({ account: (await deal(other)).account }), 'TRADE_ACCOUNT'); assert.equal(await save({ lines: [`${t.w[other].sku.S01}|6|100`] }), 'SKU'); assert.equal(await save({ location: t.w[other].store }), 'LOCATION')
    assert.equal(await save({ deposit: 6 * unit(m) + 1 }), 'DEPOSIT_HIGH'); assert.equal(await save({ deposit: 6 * unit(m) }), 'done')
    // The total follows the tier that all units together reach.
    assert.equal(await save({ tiers: [`${w.sku.S01}|3|${unit(m) - 100}`], deposit: 6 * unit(m) - 599 }), 'DEPOSIT_HIGH')
    const away = await t.approve(m, 'buyer', 'finance', 'trade_account', '', { legal_name: 'Abroad', territories: [other], rights: 'x', credit_limit: 0, contact: 'x', expires: '2027-06-01' }); assert.equal(await save({ account: away }), 'TERRITORY')
    // An account may still be in review while its quote is written, but the quote is approved only after it.
    const fresh = (await t.do(m, 'buyer', 'doc.save', { kind: 'trade_account', data: { legal_name: 'New Hotel', territories: [m], rights: 'x', credit_limit: 0, contact: 'x', expires: '2027-06-01' } })).id
    assert.equal(await code(t.approve(m, 'buyer', 'finance', 'trade_quote', '', { ...data, account: fresh })), 'TRADE_ACCOUNT')
  }
})
test('R106.1 a buyer accepts only with proof, whatever the quote says about its artwork', async () => {
  const m = 'ID', w = t.w[m], d = await deal(m), q = await t.approve(m, 'buyer', 'finance', 'trade_quote', '', { account: d.account, location: w.store, lines: [`${w.sku.S01}|6|${unit(m)}`], min_units: 1, deposit: 0, lead_days: 7, sample_allowance: 0, artwork: 'A', artwork_ok: 'A', partial: true, expires: '2027-01-09' })
  assert.notEqual((await t.view(m, 'finance', 'trade', { quote: q })).quotes.find((x: Row) => x.id === q).artwork_ok, 'A'); assert.equal(await code(t.do(m, 'buyer', 'doc.move', { id: q, rev: 1, to: 'accepted', reason: 'No proof' })), 'ARTWORK_APPROVAL')
})
test('R106.1 an account that ended keeps its name and its debt on the screen, and a retired product keeps its name', async () => {
  for (const m of markets) {
    const d = await deal(m), u = unit(m), sku = t.w[m].sku.S01; await d.send(2); await d.pay(3 * u); await t.do(m, 'finance', 'doc.move', { id: d.account, rev: 1, to: 'retired', reason: 'Closed' }); await t.db.batch([t.db.q("UPDATE sku SET state='retired' WHERE id=?", sku)])
    try { const x = await d.see(); assert.match(x.quote.account_name, /^Example Hotel/); assert.equal(x.account.state, 'retired'); assert.equal(x.account.prepaid, u); assert.notEqual(x.quote.lines[0].label, sku); assert.match(x.quote.lines[0].label, /S01/)
      const seen = (await t.view(m, 'warehouse', 'trade', { quote: d.quote })).quotes.find((q: Row) => q.id === d.quote); assert.match(seen.account_name, /^Example Hotel/)
    } finally { await t.db.batch([t.db.q("UPDATE sku SET state='active' WHERE id=?", sku)]) }
    // One that nobody ever dealt with is gone.
    const none = await t.approve(m, 'buyer', 'finance', 'trade_account', '', { legal_name: 'Never', territories: [m], rights: 'x', credit_limit: 0, contact: 'x', expires: '2027-06-01' }); await t.do(m, 'finance', 'doc.move', { id: none, rev: 1, to: 'retired', reason: 'x' }); assert.equal((await d.see() && await t.view(m, 'finance', 'trade')).accounts.some((a: Row) => a.id === none), false)
  }
})
test('R106.1 an old quote still opens when many newer ones exist', async () => {
  const m = 'ID', d = await deal(m), row = (await t.db.one('SELECT * FROM doc WHERE id=?', d.quote))!; await t.do(m, 'buyer', 'doc.move', { id: d.quote, rev: 1, to: 'closed', reason: 'Done' })
  await t.db.batch([t.db.q("INSERT INTO doc(id,entity,kind,subject,state,rev,live_rev,data,expires,editor,reviewer,updated) SELECT 'dc_many'||value,?1,'trade_quote','','closed',1,1,?2,?3,?4,NULL,?5+value FROM (WITH RECURSIVE n(value) AS (SELECT 1 UNION ALL SELECT value+1 FROM n WHERE value<210) SELECT value FROM n)", row.entity, row.data, row.expires, row.editor, t.now + DAY)])
  try { assert.equal((await d.see()).quote.id, d.quote); assert.ok((await t.view(m, 'finance', 'trade')).quotes.length <= 200) } finally { await t.db.batch([t.db.q("UPDATE doc SET state='retired' WHERE id LIKE 'dc_many%'")]) }
})
test('R108.1 a store with a running quote does not close, and goods that come back after it closed go to an open place', async () => {
  for (const m of markets) {
    const at = (await t.do(m, 'owner', 'location.save', { name: 'Trade desk ' + ++n, kind: 'store', tz: m === 'ID' ? 'Asia/Jakarta' : 'Asia/Kuala_Lumpur' })).id, w = t.w[m], whole = await staff(t.env, w.entity, m.toLowerCase() + '.goods' + n, [['manager']], t.now); w.who['goods'] = whole
    const lot = (await t.do(m, 'goods', 'lot.receive', { location: at, sku: w.sku.S01, code: 'TD-' + ++n, ownership: 'own', unit_cost: 1000, expiry: '2028-12-31', good: 6, damaged: 0 })).id; await t.approve(m, 'studio', 'safety', 'lotfile', lot, { batch: 'X', quality: 'pass', retention_sample: 'Shelf A', packaging_copy: 'Edition 1', documents: ['Synthetic certificate'] }); await t.do(m, 'safety', 'lot.release', { id: lot, reason: 'Checked' })
    const d = await deal(m, { location: at }); await t.do(m, 'goods', 'trade.reserve', { quote: d.quote, keep_days: 30, recipients: [{ address: street, sku: w.sku.S01, qty: 6 }] }); const parcel = (await d.see()).parcels[0].id; await t.do(m, 'goods', 'trade.dispatch', { parcel, evidence: 'Courier' })
    const shut = () => t.do(m, 'owner', 'location.close', { id: at, reason: 'Lease ends' }); assert.deepEqual((await t.view(m, 'owner', 'closing', { id: at })).items, [{ what: 'quote', n: 1 }]); assert.equal(await code(shut()), 'PLACE_BUSY'); await t.do(m, 'buyer', 'doc.move', { id: d.quote, rev: 1, to: 'closed', reason: 'All sent' }); await shut()
    const come = (o: Row) => t.do(m, 'goods', 'trade.return', { parcel, qty: 1, goods: 'sealed', note: 'Refused', ...o }), there = async (l: string) => (await t.db.one("SELECT sum(qty) n FROM stock WHERE lot=? AND location=? AND bucket='quarantine'", lot, l))!.n ?? 0
    assert.equal(await code(come({})), 'LOCATION'); await come({ location: w.store }); assert.deepEqual([await there(at), await there(w.store)], [0, 1]); assert.equal(await code(come({ goods: 'lost' })), 'done'); assert.equal((await d.see()).account.owed, 4 * unit(m)); assert.deepEqual(await disagree(t, m), [])
    // A business buyer's lost parcel and an opened bottle stand among the losses, each under its own cause.
    await come({ goods: 'opened' }); assert.deepEqual(((await t.view(m, 'owner', 'losses')).items as Row[]).filter(r => r.lot === lot).map(r => [r.cause, r.qty, r.location]).sort(), [['back', 1, at], ['parcel', 1, at]])
  }
})
/** Another lot of the same scent, checked and for sale. */
async function fresh(m: M) {
  const w = t.w[m], lot = (await t.do(m, 'warehouse', 'lot.receive', { location: w.store, sku: w.sku.S01, code: 'TR-' + ++n, ownership: 'own', unit_cost: 1000, expiry: '2028-12-31', good: 5, damaged: 0 })).id as string
  await t.approve(m, 'studio', 'safety', 'lotfile', lot, { batch: 'X', quality: 'pass', retention_sample: 'Shelf A', packaging_copy: 'Edition 1', documents: ['Synthetic certificate'] }); await t.do(m, 'safety', 'lot.release', { id: lot, reason: 'Checked' }); return lot
}
test('R108.1 one address gets its units from several lots when no single lot has them all', async () => {
  for (const m of markets) {
    const r = await open(), was = t; t = r; try {
      const w = r.w[m], sku = w.sku.S01, u = unit(m), put = async () => { const id = await fresh(m); return id }, a = await put(), b = await put(), free = async () => (await r.db.all("SELECT s.lot,s.qty FROM stock s JOIN lot l ON l.id=s.lot WHERE s.entity=? AND s.location=? AND s.bucket='available' AND l.sku=? AND l.state='released' AND s.qty>0", w.entity, w.store, sku)) as Row[]
      const lots = await free(), most = Math.max(...lots.map(x => x.qty)), all = lots.reduce((n, x) => n + x.qty, 0); assert(lots.length >= 2 && [a, b].every(x => lots.some(l => l.lot === x))); const n = most + 1
      const d = await deal(m, { lines: [`${sku}|${all + 50}|${u}`] }), go = (qty: number, address = street) => r.do(m, 'warehouse', 'trade.reserve', { quote: d.quote, keep_days: 30, recipients: [{ address, sku, qty }] })
      assert.equal(await code(go(all + 1)), 'SHORT'); const got = await go(n); assert.deepEqual([got.split, got.held], [true, 0]); let mine = (await d.see()).parcels; assert.equal(got.reserved, mine.length); assert(mine.length > 1); assert.equal(mine.reduce((x, p) => x + p.qty, 0), n); assert.equal(new Set(mine.map(p => p.lot_code)).size, mine.length); assert(mine.every(p => p.unit === u && p.addressed && p.state === 'reserved'))
      const account = (await d.see()).account; assert.equal(account.reserved, n * u); assert.deepEqual(await disagree(r, m), [])
      // A single lot that holds them all is still one parcel.
      for (const p of mine) await r.do(m, 'warehouse', 'trade.release', { parcel: p.id, reason: 'x' }); const whole = await go(most); assert.deepEqual([whole.reserved, whole.split], [1, undefined])
      const one = (await d.see()).parcels.find(p => p.state === 'reserved')!; await r.do(m, 'warehouse', 'trade.release', { parcel: one.id, reason: 'x' })
      // An address that is corrected later, and a lot that is stopped later, get their units the same way.
      await go(n, 'x'); const held = (await d.see()).parcels.find(p => p.state === 'held')!; assert.equal((await r.do(m, 'warehouse', 'trade.readdress', { parcel: held.id, address: street, keep_days: 30 })).split, true); mine = (await d.see()).parcels.filter(p => p.state === 'reserved'); assert.equal(mine.reduce((x, p) => x + p.qty, 0), n); assert(mine.every(p => p.addressed && !p.problem)); assert.deepEqual(await disagree(r, m), [])
      for (const p of mine) await r.do(m, 'warehouse', 'trade.dispatch', { parcel: p.id, evidence: 'Courier' }); assert.equal((await d.see()).quote.lines[0].sent, n); assert.equal((await d.see()).account.owed, n * u); assert.deepEqual(await disagree(r, m), [])
    } finally { t = was; await r.close() }
  }
})
test('R108.1 a stopped lot is replaced by several others', async () => {
  for (const m of markets) {
    const r = await open(), was = t; t = r; try {
      const w = r.w[m], sku = w.sku.S01, first = await r.db.all("SELECT s.qty FROM stock s JOIN lot l ON l.id=s.lot WHERE s.entity=? AND s.location=? AND s.bucket='available' AND l.sku=? AND l.state='released' AND s.qty>0", w.entity, w.store, sku) as Row[], most = Math.max(...first.map(x => x.qty))
      const d = await deal(m, { lines: [`${sku}|${most}|${unit(m)}`] }), p = await d.reserve(most), lot = (await r.db.one('SELECT lot FROM trade_parcel WHERE id=?', p))!.lot, next = [] as string[]; await r.do(m, 'manager', 'recall.open', { lot, reason: 'Leaking caps' })
      while (next.length < 2 || (await r.db.one(`SELECT sum(qty) n FROM stock WHERE bucket='available' AND location=? AND lot IN (SELECT value FROM json_each(?))`, w.store, JSON.stringify(next)))!.n < most) next.push(await fresh(m)); const each = (await r.db.one('SELECT qty FROM stock WHERE lot=? AND bucket=? AND location=?', next[0], 'available', w.store))!.qty
      const x = await r.do(m, 'warehouse', 'trade.swap', { parcel: p }), now = (await d.see()).parcels.filter(y => y.state === 'reserved'); assert.equal(now.reduce((a, y) => a + y.qty, 0), most); assert.equal(now.length > 1, each < most); assert.equal(!!x.split, now.length > 1); assert.deepEqual(new Set(String(x.lot).split(', ')), new Set(now.map(y => y.lot_code))); assert(now.every(y => y.addressed && y.unit === unit(m))); assert.equal(await stock(m, lot, 'reserved'), 0); assert.deepEqual(await disagree(r, m), [])
    } finally { t = was; await r.close() }
  }
})
