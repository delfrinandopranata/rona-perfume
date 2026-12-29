// What became of the orders of the web shop: paid and how soon, run out, cancelled or still waiting.
import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { iso, open, refuses } from './rig.ts'
import { staff } from '../tools/seed.ts'
import { sweep } from '../server/jobs.ts'
import type { Rig } from './rig.ts'
import type { Row } from '../server/core.ts'

let t: Rig
before(async () => { t = await open() }); after(async () => { await t.close() })
const HOUR = 3600000
for (const m of ['ID', 'MY'] as const) test(`${m}: every web order is paid, waiting, run out or cancelled`, async () => {
  const w = t.w[m], was = t.now, day = iso(was + (m === 'ID' ? 7 : 8) * HOUR), see = (who = 'manager', q: Row = { from: day, to: day }) => t.view(m, who, 'unpaid', q), lines = [{ sku: w.sku.S01, qty: 1 }]
  const mine = async () => { const x = await see(), r = (x.items as Row[]).find(i => i.id === `${w.store}:pickup`); return r && [r.orders, r.paid, r.half, r.late, r.cancelled, r.waiting, r.lost] }
  assert.equal((await see()).total, null, 'the example world has no web order that day')
  await t.sale(m, w.sku.S01); assert.equal((await see()).total, null, 'a till sale is no web order')
  const [soon, back, gone, never] = [await t.web(m, lines), await t.web(m, lines), await t.web(m, lines), await t.web(m, lines)], price = soon.q.total
  assert.deepEqual(await mine(), [4, 0, null, 0, 0, 4, 0])
  try {
    t.now = was + 1.5 * HOUR; await t.pay(m, soon.o.id, price); assert.deepEqual(await mine(), [4, 1, 1, 0, 0, 3, 0])
    t.now = was + 5 * HOUR; await t.pay(m, back.o.id, price - 1); assert.deepEqual(await mine(), [4, 1, 1, 0, 0, 3, 0], 'a part is not paid yet')
    t.now = was + 6 * HOUR; await t.pay(m, back.o.id, 1); assert.deepEqual(await mine(), [4, 2, 1, 0, 0, 2, 0], 'half of two is the faster one')
    await t.do(m, 'manager', 'order.cancel', { id: gone.o.id, reason: 'Customer asked' }); assert.deepEqual(await mine(), [4, 2, 1, 0, 1, 1, price])
    // Paid first and cancelled later: the shop did get paid, so nothing was lost before payment.
    await t.do(m, 'manager', 'order.cancel', { id: back.o.id, reason: 'Customer asked' }); assert.deepEqual(await mine(), [4, 2, 1, 0, 1, 1, price])
    t.now = was + 25 * HOUR; await sweep(t.env, t.now); await sweep(t.env, t.now); assert.deepEqual(await mine(), [4, 2, 1, 1, 1, 0, 2 * price])
    const x = await see('owner'); assert.equal(x.total.lost, 2 * price); assert.equal(x.currency, m === 'ID' ? 'IDR' : 'MYR'); assert(!JSON.stringify(x).includes(never.o.number))
    await refuses(see('cashier'), 'FORBIDDEN'); await refuses(see('manager', { from: '2027-02-01', to: '2027-01-01' }), 'INPUT')
    if (w.second) { w.who.away = await staff(t.env, w.entity, 'id.away', [['manager', w.second]], t.now); assert.equal((await see('away')).total, null, 'another store') }
  } finally { t.now = was }
})
