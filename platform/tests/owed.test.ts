// Who still has to pay and since when: the page agrees with the books, and a payment settles the oldest parcel first.
import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { open, refuses } from './rig.ts'
import type { Rig } from './rig.ts'
import { DAY, dayIn } from '../server/core.ts'
import type { Row } from '../server/core.ts'
import { aged } from '../server/owed.ts'

let t: Rig, n = 0
type M = 'ID' | 'MY'
const markets: M[] = ['ID', 'MY']
before(async () => { t = await open() }); after(async () => { await t.close() })
const see = (m: M) => t.view(m, 'finance', 'owed'), day = (m: M, days = 0) => dayIn(m, t.now + days * DAY)
/** Moves an entry of the books to an earlier day, as if the goods had left then. */
const since = async (ref: string, d: string) => { await t.db.batch([t.db.q('DROP TRIGGER IF EXISTS journal_keep')]); await t.db.batch([t.db.q('UPDATE journal SET day=? WHERE ref=?', d, ref)]) }

test('an open balance is made of the newest handovers, and what none explains is oldest', () => {
  const today = '2026-12-29', d = [{ day: '2026-09-01', amount: 40 }, { day: '2026-12-29', amount: 10 }, { day: '2026-11-29', amount: 20 }, { day: '2026-11-28', amount: 5 }, { day: '2026-10-01', amount: 30 }]
  assert.deepEqual(aged(105, d, today), { parts: [30, 5, 30, 40], oldest: '2026-09-01' }); assert.deepEqual(aged(25, d, today), { parts: [25, 0, 0, 0], oldest: '2026-11-29' })
  assert.deepEqual(aged(110, d, today), { parts: [30, 5, 30, 45], oldest: null }); assert.deepEqual(aged(7, [], today), { parts: [0, 0, 0, 7], oldest: null }); assert.deepEqual(aged(0, d, today), { parts: [0, 0, 0, 0], oldest: null })
})
for (const m of markets) {
  test(`${m}: a trade customer owes by the day each parcel left, payments take the oldest, and returns take their own`, async () => {
    const w = t.w[m], u = m === 'ID' ? 300000 : 9001, was = (await see(m)).in.total
    const account = await t.approve(m, 'buyer', 'finance', 'trade_account', '', { legal_name: 'Example Hotel ' + m, territories: [m], rights: 'Gifts for guests', credit_limit: 900000000, contact: 'Fictional', expires: '2027-06-01' })
    const quote = await t.approve(m, 'buyer', 'finance', 'trade_quote', '', { account, location: w.store, lines: [`${w.sku.S01}|6|${u}`], min_units: 1, deposit: 0, lead_days: 7, sample_allowance: 0, artwork: 'A', partial: true, expires: '2027-01-09' }); await t.do(m, 'buyer', 'trade.accept', { quote, rev: 1, artwork: 'A', evidence: 'Signed' })
    const send = async (qty: number, days: number) => { const had = ((await t.view(m, 'finance', 'trade', { quote })).parcels as Row[]).map(p => p.id); await t.do(m, 'warehouse', 'trade.reserve', { quote, keep_days: 30, recipients: [{ address: 'Jalan Contoh 1, Kota Contoh', sku: w.sku.S01, qty }] }); const parcel = ((await t.view(m, 'finance', 'trade', { quote })).parcels as Row[]).find(p => !had.includes(p.id))!.id as string; await t.do(m, 'warehouse', 'trade.dispatch', { parcel, evidence: 'Courier' }); await since('trade:' + parcel, day(m, -days)); return parcel }
    const mine = async () => (await see(m)).customers.find((x: Row) => x.id === account) as Row | undefined
    assert.equal(await mine(), undefined); await send(1, 100); await send(2, 45); const last = await send(3, 2)
    let x = (await mine())!; assert.deepEqual([x.name, x.owed, x.parts, x.oldest], ['Example Hotel ' + m, 6 * u, [3 * u, 2 * u, 0, u], day(m, -100)]); assert.equal((await see(m)).in.total - was, 6 * u)
    await t.do(m, 'warehouse', 'trade.return', { parcel: last, qty: 1, goods: 'sealed', note: 'Refused at the door' }); x = (await mine())!; assert.deepEqual(x.parts, [2 * u, 2 * u, 0, u], 'the return leaves the old parcel open')
    const pay = (amount: number) => t.do(m, 'finance', 'trade.payment', { quote, kind: 'transfer', amount, reference: 'OWED-' + ++n }); await pay(2 * u); x = (await mine())!; assert.deepEqual([x.owed, x.parts, x.oldest], [3 * u, [2 * u, u, 0, 0], day(m, -45)])
    await pay(3 * u); assert.equal(await mine(), undefined); assert.equal((await see(m)).in.total, was)
  })
  test(`${m}: supplier bills stand under the day they are due, credit notes lower them, and a withdrawn bill is gone`, async () => {
    const w = t.w[m], supplier = w.doc['supplier.ember'], po = (await t.do(m, 'buyer', 'po.save', { supplier, lines: [{ sku: w.sku.P01, ordered: 9, unit_cost: 1000 }] })).id, of = async () => (await see(m)).suppliers.find((x: Row) => x.id === supplier) ?? { late: 0, week: 0, later: 0, undated: 0, credit: 0, total: 0 } as Row, a = await of()
    await t.do(m, 'warehouse', 'lot.receive', { location: w.store, sku: w.sku.P01, code: 'OWED-1', po, ownership: 'purchased', expiry: '2028-12-31', good: 9, damaged: 0 }); assert.equal((await of()).total, a.total, 'goods without a bill are not in it')
    const bill = async (amount: number, due?: string, credit = false) => (await t.do(m, 'finance', 'po.invoice', { po, number: 'OWED-' + ++n, amount, credit, ...(due ? { due } : {}) })).id; await bill(1000, day(m, -1)); await bill(2000, day(m)); await bill(3000, day(m, 7)); await bill(500, day(m, 8)); const none = await bill(40)
    const diff = (x: Row) => ['late', 'week', 'later', 'undated', 'total'].map(k => x[k] - a[k]); let x = await of(); assert.deepEqual(diff(x), [1000, 5000, 500, 40, 6540]); assert.ok(x.name); assert.equal(x.next, day(m, -1))
    await t.do(m, 'finance', 'po.invoice_fix', { id: none, amount: 0, reason: 'Not ours' }); await bill(300, undefined, true); x = await of(); assert.deepEqual(diff(x), [1000, 5000, 500, 0, 6200]); assert.equal(x.credit - a.credit, -300)
    const all = await see(m); assert.equal(all.out.total, (all.suppliers as Row[]).reduce((s, r) => s + r.total, 0)); assert.ok(all.out.late >= 1000)
  })
  test(`${m}: consignment that was sold is owed to its supplier, and only finance and the owner read the page`, async () => {
    const w = t.w[m], supplier = w.doc['supplier.ember'], sum = (x: Row) => (x.suppliers as Row[]).reduce((s, r) => s + r.consigned, 0), was = await see(m); assert.equal(sum(was), 0 - await t.account(m, 'payable:consignment'))
    await t.db.batch([t.db.q('INSERT INTO consign_item(ref,entity,supplier,lot,amount,gross,commission,at) VALUES(?,?,?,?,?,?,?,?)', 'h_owed' + m, w.entity, supplier, w.lot.S01, 700, 1000, 300, t.now)]); const all = await see(m); assert.equal(sum(all) - sum(was), 700); assert.equal(all.out.total - was.out.total, 700)
    assert.deepEqual((await t.view(m, 'owner', 'owed')).out, all.out); for (const who of ['manager', 'buyer', 'cashier', 'channels']) await refuses(t.view(m, who, 'owed'), 'FORBIDDEN')
  })
}
test('a marketplace owes for what was handed over until its payout paper, and then for the payout itself', async () => {
  const conn = t.w.ID.conn['shopee-id'], of = async () => ((await see('ID')).markets as Row[]).find(x => x.id === 'shopee') ?? { owed: 0, old: 0, paper: 0, total: 0 } as Row, books = () => t.account('ID', 'receivable:shopee')
  const post = async (ref: string, d: string, amount: number) => t.db.batch([t.db.q('INSERT INTO journal(id,entity,day,ref,memo,at) VALUES(?,?,?,?,?,?)', 'j_' + ref, t.w.ID.entity, d, 'fulfil:' + ref, 'Goods handed over', t.now), t.db.q('INSERT INTO journal_line(journal,n,account,amount,currency) VALUES(?,1,?,?,?)', 'j_' + ref, 'receivable:shopee', amount, 'IDR'), t.db.q('INSERT INTO journal_line(journal,n,account,amount,currency) VALUES(?,2,?,?,?)', 'j_' + ref, 'revenue', -amount, 'IDR')])
  assert.equal(await books(), 0); await post('a', day('ID', -40), 70000); await post('b', day('ID', -3), 100000); let x = await of(); assert.deepEqual([x.owed, x.old, x.paper, x.total], [170000, 70000, 0, 170000])
  await t.do('ID', 'finance', 'statement.import', { connection: conn, ext: 'OWED-1', day: day('ID'), declared: 72000, lines: [{ order: 'X-1', kind: 'item_gross', amount: 80000 }, { order: 'X-1', kind: 'commission', amount: -8000 }] })
  x = await of(); assert.deepEqual([x.owed, x.old, x.paper, x.paper_day, x.total], [90000, 0, 72000, day('ID'), 162000]); assert.equal(x.owed, await books())
})
