// What each way of paying costs: fees noted beside bank lines, by account, and the days until the money came.
import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { open, refuses } from './rig.ts'
import type { Rig } from './rig.ts'
import { DAY } from '../server/core.ts'
import type { Row } from '../server/core.ts'

let t: Rig
before(async () => { t = await open() }); after(async () => { await t.close() })
const iso = (at: number) => new Date(at).toISOString().slice(0, 10)
for (const m of ['ID', 'MY'] as const) test(`${m}: fees stand under the account they were paid through`, async () => {
  const w = t.w[m], cur = m === 'ID' ? 'IDR' : 'MYR', today = (await t.view(m, 'finance', 'paycost')).to as string, back = (n: number) => iso(Date.parse(today) - n * DAY), see = (q = {}, who = 'finance') => t.view(m, who, 'paycost', q) as Promise<Row>, of = (x: Row, id: string) => (x.items as Row[]).find(g => g.id === id)
  assert.deepEqual((({ items, total, charges }) => ({ items, total, charges }))(await see()), { items: [], total: { amount: 0, fee: 0, rate: null }, charges: { n: 0, fee: 0 } })
  const kind = m === 'ID' ? 'qris' : 'duitnow'; for (const id of ['a', 'b']) await t.db.batch([t.db.q("INSERT INTO merchant(id,entity,kind,label,reference,state) VALUES(?,?,?,?,?,'active')", `me_pc${m}${id}`, w.entity, kind, 'Provider ' + id, 'PC' + id)])
  const pay = async (id: string, who: string, amount: number, ago: number) => { await t.db.batch([t.db.q("INSERT INTO tender(id,entity,order_id,merchant,kind,amount,currency,reference,state,day,person,at) VALUES(?,?,NULL,?,?,?,?,?,'confirmed',?,?,?)", `tn_pc${m}${id}`, w.entity, `me_pc${m}${who}`, kind, amount, cur, `PC-${m}${id}`, back(ago), 'test', t.now)]); return { kind: 'tender', id: `tn_pc${m}${id}`, amount } }
  const bank = async (reference: string, amount: number, targets: Row[], fee = 0, day = today) => { await t.do(m, 'finance', 'bank.import', { account: 'PC', rows: [{ reference, amount, day }] }); await t.do(m, 'finance', 'bank.match', { bank: (await t.db.one('SELECT id FROM bank_entry WHERE entity=? AND reference=?', w.entity, reference))!.id, targets, ...(fee ? { fee, note: 'MDR' } : {}) }) }
  // Two payments in one line, one that waited 1 day and one that waited 4: weighted by their money.
  await bank('ONE', 39720, [await pay('1', 'a', 10000, 4), await pay('2', 'a', 30000, 1)], 280); const one = of(await see(), `me_pc${m}a`)!
  assert.deepEqual([one.kind, one.label, one.lines, one.bare, one.payments, one.amount, one.fee, one.rate, one.days, one.longest], [kind, 'Provider a', 1, 0, 2, 40000, 280, 70, 1.8, 4])
  // A second line without a fee counts, and says so. Another provider stands apart.
  await bank('TWO', 40000, [await pay('3', 'a', 40000, 1)]); await bank('THREE', 9900, [await pay('4', 'b', 10000, 0)], 100); const two = await see()
  assert.deepEqual((({ lines, bare, amount, fee, rate }) => [lines, bare, amount, fee, rate])(of(two, `me_pc${m}a`)!), [2, 1, 80000, 280, 35]); assert.deepEqual((({ amount, fee, rate, days }) => [amount, fee, rate, days])(of(two, `me_pc${m}b`)!), [10000, 100, 100, 0]); assert.deepEqual(two.total, { amount: 90000, fee: 380, rate: 42 })
  // One line for both providers has one fee, and nobody knows whose. It is not split, and it has no days.
  await bank('BOTH', 19900, [await pay('5', 'a', 10000, 2), await pay('6', 'b', 10000, 2)], 100); const both = await see(); assert.deepEqual((({ amount, fee, days, longest }) => [amount, fee, days, longest])(of(both, 'mixed')!), [20000, 100, null, null]); assert.deepEqual(of(both, `me_pc${m}a`), of(two, `me_pc${m}a`)); assert.equal(both.items.at(-1).id, 'mixed')
  // A payout less an earlier one that was below zero counts for what is left.
  const st = async (id: string, net: number) => { await t.db.batch([t.db.q("INSERT INTO statement(id,entity,connection,ext,rev,state,day,currency,declared,net,digest) VALUES(?,?,?,?,1,'current',?,?,?,?,'x')", id, w.entity, w.conn[m === 'ID' ? 'shopee-id' : 'shopee-my'], id, today, cur, net, net)]); return { kind: 'statement', id, amount: net } }
  await bank('PAYOUT', 4950, [await st('st_pc' + m, 6000), await st('st_pd' + m, -1000)], 50); const shop = of(await see(), 'marketplace')!; assert.deepEqual([shop.amount, shop.fee, shop.rate, shop.days, shop.payments], [5000, 50, 100, null, 0])
  // The bank's own monthly fee belongs to no way of paying. An electricity bill is no fee at all.
  await bank('ADMIN', -500, [], 500); await t.do(m, 'finance', 'bank.import', { account: 'PC', rows: [{ reference: 'POWER', amount: -900, day: today }] }); await t.do(m, 'finance', 'bank.book', { bank: (await t.db.one('SELECT id FROM bank_entry WHERE entity=? AND reference=?', w.entity, 'POWER'))!.id, as: 'utilities', note: 'Power' })
  const all = await see(), ledger = (await t.db.one("SELECT sum(l.amount) n FROM journal j JOIN journal_line l ON l.journal=j.id WHERE j.entity=? AND l.account='fees:merchant'", w.entity))!.n
  assert.deepEqual(all.charges, { n: 1, fee: 500 }); assert.equal(all.total.fee, 530); assert.equal(all.total.fee + all.charges.fee, ledger, 'every fee in the books is shown once')
  // The day of the bank line decides, and an open line has no fee yet.
  assert.deepEqual((await see({ from: back(9), to: back(1) })).items, []); await t.do(m, 'finance', 'bank.import', { account: 'PC', rows: [{ reference: 'OPEN', amount: 70, day: today }] }); assert.deepEqual((await see()).total, all.total)
  for (const who of ['cashier', 'manager', 'marketing', 'buyer']) await refuses(see({}, who), 'FORBIDDEN'); assert.deepEqual((await see({}, 'owner')).items, all.items)
})
