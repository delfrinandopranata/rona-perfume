// A trade order when it does not go straight: parcels that come back or get lost, a deposit nobody needs any more, a lot stopped under a reservation.
import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { open } from './rig.ts'
import type { Rig } from './rig.ts'
import { dayIn, DAY } from '../server/core.ts'
import type { Row } from '../server/core.ts'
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
/** Another lot of the same scent, checked and for sale. */
async function fresh(m: M) {
  const w = t.w[m], lot = (await t.do(m, 'warehouse', 'lot.receive', { location: w.store, sku: w.sku.S01, code: 'TR-' + ++n, ownership: 'own', unit_cost: 1000, expiry: '2028-12-31', good: 5, damaged: 0 })).id as string
  await t.approve(m, 'studio', 'safety', 'lotfile', lot, { batch: 'X', quality: 'pass', retention_sample: 'Shelf A', packaging_copy: 'Edition 1', documents: ['Synthetic certificate'] }); await t.do(m, 'safety', 'lot.release', { id: lot, reason: 'Checked' }); return lot
}
