// What became of trade quotes: accepted, run out, taken back, waiting or being changed.
import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { open, refuses } from './rig.ts'
import type { Rig } from './rig.ts'
import { DAY } from '../server/core.ts'
import type { Row } from '../server/core.ts'
import { fateOf, middle } from '../server/quote-fate.ts'

let t: Rig
before(async () => { t = await open() }); after(async () => { await t.close() })
test('the middle value and what became of one quote', () => {
  assert.deepEqual([middle([]), middle([5]), middle([9, 1, 2]), middle([4, 1, 2, 9])], [null, 5, 2, 3])
  const is = (state: string, yes: number | null = null, expires: number | null = 100) => fateOf({ state, yes, expires }, 50)
  assert.deepEqual([is('approved'), is('approved', null, 50), is('approved', null, null), is('draft'), is('review', null, 1), is('retired'), is('rejected'), is('accepted', 9, 1), is('closed', 9)], ['waits', 'ran', 'waits', 'changing', 'changing', 'back', 'back', 'took', 'took'])
})
for (const m of ['ID', 'MY'] as const) test(`${m}: twelve months of quotes`, async () => {
  const w = t.w[m], sku = w.sku.P01!, unit = m === 'ID' ? 300000 : 9001, see = (who = 'buyer') => t.view(m, who, 'trade.fate', {}) as Promise<Row>, set = (sql: string, ...a: unknown[]) => t.db.batch([t.db.q(sql, ...a)])
  const old = await see(), account = await t.approve(m, 'buyer', 'finance', 'trade_account', '', { legal_name: 'Example Hotel', territories: [m], rights: 'Gifts', credit_limit: 9000000000, contact: 'Fictional', expires: '2027-06-01' })
  const data = (qty: number, price = unit) => ({ account, location: w.store, lines: [`${sku}|${qty}|${price}`], tiers: qty < 10 ? [] : [`${sku}|10|${price - 1000}`], min_units: 1, deposit: 0, lead_days: 7, sample_allowance: 0, artwork: 'A', partial: true, expires: '2027-01-09' }), quote = (qty: number, price?: number) => t.approve(m, 'buyer', 'finance', 'trade_quote', '', data(qty, price)), mine = async () => (await see()).buyers.find((b: Row) => b.id === account) as Row
  const [yes, ran, back, waits, change] = [await quote(10), await quote(2, unit + 500), await quote(1), await quote(4), await quote(3)]
  await t.do(m, 'buyer', 'doc.save', { kind: 'trade_quote', subject: '', data: data(5) }) // Never approved, so no buyer saw it.
  await t.do(m, 'buyer', 'trade.accept', { quote: yes, rev: 1, artwork: 'A', evidence: 'Signed' }); await t.do(m, 'buyer', 'doc.move', { id: back, rev: 1, to: 'retired', reason: 'Not needed' })
  await t.do(m, 'buyer', 'doc.save', { id: change, rev: 1, kind: 'trade_quote', subject: '', data: data(6) })
  await set("UPDATE doc_rev SET at=at-? WHERE id=? AND state='approved'", 4 * DAY, yes); await set('UPDATE doc SET expires=? WHERE id=?', t.now - DAY, ran)
  // Ten units reach the cheaper step, so the accepted quote counts at that price.
  const x = await mine(); assert.deepEqual((({ quotes, took, gone, open, rate, won, lost, days }) => ({ quotes, took, gone, open, rate, won, lost, days }))(x), { quotes: 5, took: 1, gone: 2, open: 2, rate: 3333, won: 10 * (unit - 1000), lost: 2 * (unit + 500) + unit, days: 4 })
  const all = await see(); assert.equal(all.quotes, old.quotes + 5); assert.ok(all.waits.some((q: Row) => q.id === waits && q.value === 4 * unit)); assert.ok(!all.waits.some((q: Row) => q.id === change)); assert.deepEqual([ran, back].map(id => all.lapsed.find((q: Row) => q.id === id)?.fate), ['ran', 'back']); assert.deepEqual([ran, back].map(id => all.lapsed.find((q: Row) => q.id === id)?.gone), [false, true]); assert.equal(all.lapsed.find((q: Row) => q.id === ran).end, t.now - DAY)
  // The discount is against the store price of the day of the offer: a price that starts later changes nothing.
  assert.equal(x.off.took, null, 'the example price is younger than that offer'); const p = await t.db.one("SELECT * FROM price WHERE entity=? AND sku=? AND state='approved' AND location='*' AND channel IN ('*','pos') AND ends IS NULL ORDER BY channel='pos' DESC,starts DESC LIMIT 1", w.entity, sku)
  await set('UPDATE price SET starts=? WHERE id=?', t.now - 30 * DAY, p!.id); const dated = await mine(); assert.ok(dated.off.took > dated.off.gone && dated.off.gone > 0 && dated.off.gone === x.off.gone); assert.equal(dated.off.took, m === 'ID' ? 6215 : 6652)
  await set("INSERT INTO price(id,entity,sku,location,channel,amount,starts,ends,state,currency) VALUES(?,?,?,'*','pos',?,?,NULL,'approved',?)", 'pr_later_' + m, w.entity, sku, p!.amount * 2, t.now + 1, p!.currency); assert.deepEqual((await mine()).off, dated.off)
  // A quote approved more than twelve months ago leaves the list, and an old one that was changed since counts from its first approval.
  await set("UPDATE doc_rev SET at=at-? WHERE id=? AND state='approved'", 366 * DAY, waits); assert.equal((await mine()).quotes, 4)
  for (const who of ['finance', 'owner']) assert.equal((await see(who)).quotes, old.quotes + 4); for (const who of ['warehouse', 'cashier', 'manager']) await refuses(see(who), who === 'manager' ? 'COMPANY_ONLY' : 'FORBIDDEN')
})
