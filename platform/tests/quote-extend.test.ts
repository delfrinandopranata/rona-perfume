// An accepted order can be given more time at its prices, with a second person's yes, for as long as it runs.
import { afterEach, beforeEach, test } from 'node:test'
import assert from 'node:assert/strict'
import { iso, open, refuses } from './rig.ts'
import type { Rig } from './rig.ts'
import { DAY } from '../server/core.ts'

let t: Rig; beforeEach(async () => { t = await open() }); afterEach(async () => { await t.close() })
type M = 'ID' | 'MY'
const later = (n: number) => iso(t.now + n * DAY)
async function order(m: M, deposit = 0) {
  const w = t.w[m], sku = w.sku.P01!, unit = m === 'ID' ? 300000 : 9001
  const account = await t.approve(m, 'buyer', 'finance', 'trade_account', '', { legal_name: 'Example Hotel', territories: [m], rights: 'Gifts', credit_limit: 9000000000, contact: 'Fictional', expires: later(300) })
  const quote = await t.approve(m, 'buyer', 'finance', 'trade_quote', '', { account, location: w.store, lines: [`${sku}|4|${unit}`], tiers: [], min_units: 1, deposit, lead_days: 7, sample_allowance: 0, artwork: 'A', partial: true, expires: later(5) })
  return { account, quote, sku, unit, accept: () => t.do(m, 'buyer', 'trade.accept', { quote, rev: 1, artwork: 'A', evidence: 'Signed' }), take: (qty: number) => t.do(m, 'warehouse', 'trade.reserve', { quote, keep_days: 30, recipients: [{ sku, qty, address: 'Example street 1' }] }), see: async () => (await t.view(m, 'buyer', 'trade', { quote })).quotes.find((q: any) => q.id === quote) }
}
for (const m of ['ID', 'MY'] as const) test(`R106 ${m}: an accepted order gets a later last day at its agreed prices`, async () => {
  const o = await order(m), ask = (until: string, who = 'buyer') => t.do(m, who, 'trade.extend', { quote: o.quote, until, reason: 'The hotel opens later' })
  await refuses(ask(later(30)), 'QUOTE'); await o.accept(); t.now += 1000; await o.take(1); await refuses(ask(later(30), 'warehouse'), 'FORBIDDEN')
  const before = await o.see(), wait = await ask(later(30)); assert.deepEqual([...wait.approvers].sort(), ['finance', 'owner']); assert.equal((await o.see()).expires, before.expires, 'nothing changes before the second person agrees'); assert.equal((await t.view(m, 'buyer', 'asking', { id: o.quote })).items.length, 1)
  await t.do(m, 'finance', 'approval.decide', { id: wait.pending, accept: true, reason: 'Agreed' })
  const q = await o.see(); assert.deepEqual([q.state, q.lines[0].unit, q.rev], ['accepted', o.unit, before.rev]); assert.equal(q.expires, Date.parse(later(30) + 'T00:00:00Z') + DAY); await o.take(3)
  assert.match(JSON.stringify(await t.view(m, 'buyer', 'doc', { id: o.quote })), /The hotel opens later/, 'the history of the quote says why')
  assert.equal((await t.view(m, 'buyer', 'trade.fate', {})).buyers.find((b: any) => b.id === o.account).took, 1, 'it is still one accepted quote')
})
test('R106 an order that has ended needs a new price, also when it ended before the second person looked', async () => {
  const o = await order('ID'); await o.accept(); t.now += 1000; const ask = (n = 30) => t.do('ID', 'buyer', 'trade.extend', { quote: o.quote, until: later(n), reason: 'x' }), wait = await ask()
  await t.db.batch([t.db.q('UPDATE doc SET expires=? WHERE id=?', t.now - 1, o.quote)]); await refuses(ask(31), 'QUOTE_EXPIRED'); await refuses(t.do('ID', 'finance', 'approval.decide', { id: wait.pending, accept: true, reason: 'Agreed' }), 'QUOTE_EXPIRED'); assert.equal((await o.see()).expired, true)
})
test('R106 a new day comes after the old one, and only for a buyer who may still buy', async () => {
  const o = await order('ID'); await o.accept(); t.now += 1000; const ask = (until: string) => t.do('ID', 'manager', 'trade.extend', { quote: o.quote, until, reason: 'x' })
  await refuses(ask(later(4)), 'QUOTE_UNTIL'); await t.db.batch([t.db.q('UPDATE doc SET expires=? WHERE id=?', t.now - 1, o.account)]); await refuses(ask(later(30)), 'TRADE_ACCOUNT')
})
