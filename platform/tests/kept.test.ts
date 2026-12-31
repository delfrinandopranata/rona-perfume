// What each marketplace keeps: every line of the current statements counts once, and money that is not the marketplace's stands apart.
import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { open, refuses } from './rig.ts'
import type { Rig } from './rig.ts'
import { dayIn } from '../server/core.ts'
import type { Row } from '../server/core.ts'
import { keptOf } from '../server/kept.ts'

let t: Rig
type M = 'ID' | 'MY'
before(async () => { t = await open() }); after(async () => { await t.close() })
const see = (m: M, who = 'finance') => t.view(m, who, 'kept') as Promise<Row>

test('fees count against sales after discounts and refunds, and tax, reserve and unknown lines do not', () => {
  const r = (kind: string, n: number) => ({ kind, n }), x = keptOf([r('item_gross', 1000), r('seller_discount', -100), r('refund', -100), r('commission', -60), r('service_fee', -20), r('affiliate_fee', -8), r('carrier_fee', -30), r('buyer_shipping', 22), r('tax', -5), r('reserve', -50), r('reserve_release', 20), r('mystery', -7)])
  assert.deepEqual(x, { sales: 800, commission: 60, service: 20, affiliate: 8, shipping: 8, kept: 96, share: 1200, tax: 5, held: 30, other: 7 })
  // Only refunds came in, so there is no share to give.
  assert.equal(keptOf([r('refund', -100), r('commission', 6)]).share, null); assert.equal(keptOf([r('refund', -100), r('commission', 6)]).commission, -6)
})
for (const m of ['ID', 'MY'] as M[]) test(`${m}: by shop and month, from the current statements`, async () => {
  const route = 'shopee-' + m.toLowerCase(), connection = t.w[m].conn[route], lines = (gross: number, fee: number) => [{ order: 'K-1', kind: 'item_gross', amount: gross }, { order: 'K-1', kind: 'commission', amount: -fee }]
  const send = (ext: string, day: string, gross: number, fee: number) => t.do(m, 'finance', 'statement.import', { connection, ext, day, declared: gross - fee, lines: lines(gross, fee) })
  const was = await see(m), before = (was.items as Row[]).find(s => s.id === connection)?.kept ?? 0, sales = was.total?.sales ?? 0, today = dayIn(m, t.now), d = new Date(today.slice(0, 7) + '-15'); d.setUTCMonth(d.getUTCMonth() - 4); const old = d.toISOString().slice(0, 10); d.setUTCMonth(d.getUTCMonth() - 2); const gone = d.toISOString().slice(0, 10)
  await send('KEPT-1', today, 100000, 12000); await send('KEPT-2', old, 100000, 6000); await send('KEPT-3', gone, 100000, 50000)
  // A corrected statement takes the place of the first one.
  await send('KEPT-1', today, 100000, 9000)
  const x = await see(m), shop = (x.items as Row[]).find(s => s.id === connection)!; assert.equal(shop.kept - before, 15000); assert.equal(x.total.sales - sales, 200000); assert.equal(shop.route, route)
  const added = (k: string) => (x.items as Row[]).reduce((a, s) => a + s[k], 0); for (const k of ['sales', 'kept', 'tax', 'held', 'other']) { assert.equal(added(k), x.total[k], k); assert.equal((x.months as Row[]).reduce((a, s) => a + s[k], 0), x.total[k], k); assert.equal((x.lines as Row[]).reduce((a, s) => a + s[k], 0), x.total[k], k) }
  assert.ok((x.months as Row[]).some(i => i.ym === old.slice(0, 7))); assert.ok(!(x.months as Row[]).some(i => i.ym === gone.slice(0, 7))); if (!was.items.length) assert.deepEqual([shop.was, shop.now], [600, 900])
  for (const who of ['owner', 'channels']) assert.deepEqual((await see(m, who)).total, x.total); for (const who of ['manager', 'buyer', 'cashier']) await refuses(see(m, who), 'FORBIDDEN')
})
