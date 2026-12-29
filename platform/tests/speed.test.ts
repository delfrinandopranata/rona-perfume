// How long an order waited until it was ready: from the payment, or from the order when nobody had paid yet.
import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { iso, open, refuses } from './rig.ts'
import { staff } from '../tools/seed.ts'
import type { Rig } from './rig.ts'
import type { Row } from '../server/core.ts'

let t: Rig
before(async () => { t = await open() }); after(async () => { await t.close() })
const HOUR = 3600000
for (const m of ['ID', 'MY'] as const) test(`${m}: the clock runs from the payment until every unit is picked`, async () => {
  const w = t.w[m], was = t.now, day = iso(was + (m === 'ID' ? 7 : 8) * HOUR), see = (who = 'manager', q: Row = { from: day, to: day }) => t.view(m, who, 'speed', q), lines = [{ sku: w.sku.S01, qty: 1 }]
  const mine = async () => { const x = await see(), r = (x.items as Row[]).find(i => i.id === `${w.store}:pickup`); return { total: x.total as Row | null, row: r && [r.orders, r.half, r.day, r.late, r.waiting] } }
  assert.equal((await see()).total, null, 'the example world has no such order that day')
  await t.sale(m, w.sku.S01); assert.equal((await see()).total, null, 'a till sale has no waiting time')
  const [a, b, late, never] = [await t.web(m, lines), await t.web(m, lines), await t.web(m, lines), await t.web(m, lines)]; assert.equal((await see()).total, null, 'nobody has paid')
  try {
    // Paid after five hours and ready two and a half hours later.
    t.now = was + 5 * HOUR; await t.pay(m, a.o.id, a.q.total); await t.pay(m, late.o.id, late.q.total); assert.deepEqual((await mine()).row, [0, null, 0, 0, 2])
    t.now = was + 7.5 * HOUR; await t.pick(m, a.o.id); assert.deepEqual((await mine()).row, [1, 2, 1, 0, 1])
    // Picked before it was paid: the customer has waited since the order. The later payment changes nothing.
    t.now = was + 9 * HOUR; await t.pick(m, b.o.id); assert.deepEqual((await mine()).row, [2, 2, 2, 0, 1]); t.now = was + 10 * HOUR; await t.pay(m, b.o.id, b.q.total); assert.deepEqual((await mine()).row, [2, 2, 2, 0, 1])
    t.now = was + 54 * HOUR; await t.pick(m, late.o.id); const x = await mine(); assert.deepEqual(x.row, [3, 9, 2, 1, 0]); assert.equal(x.total!.orders, 3); assert.equal(x.total!.half, 9)
    t.now = was + 55 * HOUR; await t.do(m, 'manager', 'order.cancel', { id: a.o.id, reason: 'Customer asked' }); assert.deepEqual((await mine()).row, [2, 9, 1, 1, 0], 'a cancelled order does not count')
    // An order the marketplace was paid for waits for the store from the start, without a payment here.
    await t.env.DB.prepare("UPDATE orders SET pay='external',fulfil='marketplace' WHERE id=?").bind(never.o.id).run(); const shop = async () => { const r = ((await see()).items as Row[]).find(i => i.id === `${w.store}:marketplace`)!; return [r.orders, r.half, r.waiting] }
    assert.deepEqual(await shop(), [0, null, 1]); await t.pick(m, never.o.id); assert.deepEqual(await shop(), [1, 55, 0])
    assert(!JSON.stringify(await see()).includes(b.o.number)); await refuses(see('cashier'), 'FORBIDDEN'); await refuses(see('manager', { from: '2027-02-01', to: '2027-01-01' }), 'INPUT')
    if (w.second) { w.who.away = await staff(t.env, w.entity, 'id.away', [['manager', w.second]], t.now); assert.equal((await see('away')).total, null, 'another store') }
  } finally { t.now = was }
})
