// The statement of a trade customer: every line that changed the debt, the balance after it, and the same end as the books.
import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { open, refuses } from './rig.ts'
import type { Rig } from './rig.ts'
import { DAY, dayIn } from '../server/core.ts'
import type { Row } from '../server/core.ts'

let t: Rig, n = 0
type M = 'ID' | 'MY'
before(async () => { t = await open() }); after(async () => { await t.close() })
for (const m of ['ID', 'MY'] as M[]) test(`${m}: goods, returns, payments and deposits in order, for chosen days, and only for finance and the owner`, async () => {
  const w = t.w[m], u = m === 'ID' ? 300000 : 9001, day = (d = 0) => dayIn(m, t.now + d * DAY), start = t.now
  const customer = (name: string) => t.approve(m, 'buyer', 'finance', 'trade_account', '', { legal_name: name, territories: [m], rights: 'Private note on rights', credit_limit: 900000000, contact: 'Fictional', expires: '2027-06-01' })
  const quoteFor = async (account: string) => { const quote = await t.approve(m, 'buyer', 'finance', 'trade_quote', '', { account, location: w.store, lines: [`${w.sku.S01}|8|${u}`], min_units: 1, deposit: 0, lead_days: 7, sample_allowance: 0, artwork: 'A', partial: true, expires: '2027-01-09' }); await t.do(m, 'buyer', 'trade.accept', { quote, rev: 1, artwork: 'A', evidence: 'Signed' }); return quote }
  const account = await customer('Example Hotel ' + m), quote = await quoteFor(account), other = await customer('Example Office ' + m), theirs = await quoteFor(other)
  const send = async (quote: string, each: number[]) => { const all = async () => (await t.view(m, 'finance', 'trade', { quote })).parcels as Row[], had = (await all()).map(p => p.id); await t.do(m, 'warehouse', 'trade.reserve', { quote, keep_days: 30, recipients: each.map(qty => ({ address: 'Jalan Contoh 1, Kota Contoh', sku: w.sku.S01, qty })) }); const made = (await all()).filter(p => !had.includes(p.id)); for (const p of made) await t.do(m, 'warehouse', 'trade.dispatch', { parcel: p.id, evidence: 'Courier' }); return made.map(p => p.id as string) }
  const pay = (quote: string, amount: number) => t.do(m, 'finance', 'trade.payment', { quote, kind: 'transfer', amount, reference: `${m}-PAID-${++n}` }), see = (p: Row = {}, who = 'finance') => t.view(m, who, 'trade.statement', { account, ...p }) as Promise<Row>, told = (x: Row) => (x.items as Row[]).map(i => [i.what, i.qty, i.amount / u, i.balance / u])
  // A new day asks each person for a fresh code.
  const later = (to = t.now + DAY) => { t.now = to; for (const who of Object.values(w.who)) who.stepUp = to + 300000 }
  try {
    let x = await see(); assert.deepEqual([x.customer, x.items, x.opening, x.closing], ['Example Hotel ' + m, [], 0, 0]); assert.ok(x.seller)
    await pay(quote, u); later(); const [first] = await send(quote, [1, 2]); await send(theirs, [3]); await pay(theirs, u); later(); await t.do(m, 'warehouse', 'trade.return', { parcel: first, qty: 1, goods: 'sealed', note: 'Private note on the return' }); later(); await pay(quote, 3 * u); later(); await t.dual(m, 'finance', 'owner', 'trade.refund', { quote, amount: u, reason: 'Private reason' })
    x = await see(); const back = (x.items as Row[]).find(i => i.what === 'back')!.qty, left = 3 - back
    assert.deepEqual(told(x), [['paid', 0, -1, -1], ['sent', 3, 3, 2], ['back', back, -back, 2 - back], ['paid', 0, -3, left - 4], ['returned', 0, 1, left - 3]]); assert.equal((x.items as Row[])[1].parcels, 2, 'two parcels of one day read as one line'); assert.match((x.items as Row[])[0].paper, /PAID/)
    const books = (await t.view(m, 'finance', 'trade')).accounts.find((a: Row) => a.id === account); assert.equal(x.closing, books.owed - books.prepaid); assert.equal(x.opening + x.sent + x.back + x.paid, x.closing); assert(!JSON.stringify(x).includes('Private'))
    // Fewer days: what came before stands in the opening balance, and what came later is left out.
    const some = await see({ from: day(-2), to: day(-1) }); assert.deepEqual([some.opening / u, told(some).map(r => r[0]), some.closing / u], [2, ['back', 'paid'], left - 4]); await refuses(see({ from: day(), to: day(-1) }), 'INPUT')
    // Entries that are no longer in the live books are inside the opening balance.
    await t.db.batch([t.db.q("INSERT INTO running(entity,kind,key,period,n,amount) VALUES(?,'ledger',?,'2020-01',1,?)", w.entity, 'receivable:trade:' + account, 5 * u)]); x = await see(); assert.deepEqual([x.opening / u, x.closing / u], [5, left + 2])
    for (const who of ['manager', 'buyer', 'warehouse', 'cashier']) await refuses(see({}, who), 'FORBIDDEN'); assert.equal((await see({}, 'owner')).closing, x.closing)
    await refuses(t.view(m === 'ID' ? 'MY' : 'ID', 'finance', 'trade.statement', { account }), 'TRADE_ACCOUNT'); await refuses(see({ account: quote }), 'TRADE_ACCOUNT')
  } finally { later(start) }
})
