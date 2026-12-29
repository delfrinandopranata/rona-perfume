// How the orders of the chosen days were paid.
import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { open, refuses } from './rig.ts'
import { staff } from '../tools/seed.ts'
import type { Rig } from './rig.ts'
import type { Row } from '../server/core.ts'

let t: Rig
before(async () => { t = await open() }); after(async () => { await t.close() })
for (const m of ['ID', 'MY'] as const) test(`${m}: every payment stands under its method, and refunds beside it`, async () => {
  const w = t.w[m], see = (q = {}, who = 'finance') => t.view(m, who, 'paidby', q), kind = (x: Row, k: string) => (x.kinds as Row[]).find(r => r.id === k) ?? { orders: 0, amount: 0, back: 0 }
  const a = await see(), o = await t.sale(m, w.sku.S01!, 2), total = (await t.db.one('SELECT total FROM orders WHERE id=?', o.id))!.total as number, b = await see()
  assert.deepEqual([kind(b, 'cash').orders - kind(a, 'cash').orders, kind(b, 'cash').amount - kind(a, 'cash').amount], [1, total])
  // An online order counts once its payment is in, not before.
  const x = (await t.web(m, [{ sku: w.sku.S02, qty: 1 }])).o, due = (await t.db.one('SELECT total FROM orders WHERE id=?', x.id))!.total as number, before = await see(); assert.equal(before.amount, b.amount)
  await t.pay(m, x.id, due); const c = await see(); assert.deepEqual([kind(c, 'transfer').orders - kind(b, 'transfer').orders, kind(c, 'transfer').amount - kind(b, 'transfer').amount, c.amount - b.amount], [1, due, due])
  // A marketplace order has no payment here, and a cancelled one is no sale.
  const cur = m === 'ID' ? 'IDR' : 'MYR', day = b.to; for (const [i, state] of ['done', 'cancelled'].entries()) await t.db.batch([t.db.q("INSERT INTO orders(id,entity,number,channel,origin,location,fulfil,day,currency,total,state,pay,person,at) VALUES(?,?,?,'shopee','shopee',?,'marketplace',?,?,5000,?,'external','test',?)", `or_pb${m}${i}`, w.entity, `PB-${m}${i}`, w.store, day, cur, state, t.now)])
  const d = await see(); assert.deepEqual([kind(d, 'external').orders - kind(c, 'external').orders, kind(d, 'external').amount - kind(c, 'external').amount], [1, 5000])
  // Only a refund that was paid out counts, under the method of its payment.
  const pay = (await t.db.one("SELECT id FROM tender WHERE order_id=? AND kind='transfer'", x.id))!.id; for (const [i, state] of ['confirmed', 'pending'].entries()) await t.db.batch([t.db.q("INSERT INTO refund(id,entity,order_id,tender,amount,state,reason,day,at) VALUES(?,?,?,?,?,?,'test',?,?)", `rf_pb${m}${i}`, w.entity, x.id, pay, 100 + i, state, day, t.now)])
  const e = await see(); assert.equal(kind(e, 'transfer').back, 100); assert.equal(e.amount, d.amount)
  const sum = (l: Row[]) => l.reduce((n, r) => n + r.amount, 0); assert.equal(sum(e.kinds), e.amount); assert.equal(sum(e.places), e.amount); for (const l of e.places as Row[]) assert.equal(Object.values(l.of as Record<string, number>).reduce((n, v) => n + v, 0), l.amount); assert((e.places as Row[]).every(l => l.name))
  assert.deepEqual((await see({ from: '2020-01-01', to: '2020-01-31' })).kinds, []); await refuses(see({}, 'cashier'), 'FORBIDDEN')
})
test('a manager of another store does not read it', async () => {
  const w = t.w.ID; w.who.away = await staff(t.env, w.entity, 'id.away', [['manager', w.second!]], t.now); assert((await t.view('ID', 'owner', 'paidby')).places.some((l: Row) => l.id === w.store)); assert((await t.view('ID', 'away', 'paidby')).places.every((l: Row) => l.id === w.second))
})
