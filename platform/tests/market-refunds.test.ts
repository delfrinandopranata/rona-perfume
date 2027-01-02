// Refunds that a marketplace paid and took off its payout are named with the tax file of their month.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { iso } from './rig.ts'
import { fresh, load, t } from './channel-rig.ts'
import type { Row } from '../server/core.ts'

const routes = { ID: ['shopee-id,alpha', 389000, 'IDR', 'I1'], MY: ['shopee-my,beta', 11900, 'MYR', 'M1'] } as const
for (const m of ['ID', 'MY'] as const) test(`[R110] ${m}: the tax file of a month names the marketplace orders that were refunded in it`, async () => {
  await fresh(); const [shop, price, currency, item] = routes[m], route = shop.split(',')[0]!, w = t.w[m], month = iso(t.now).slice(0, 7), next = new Date(Date.parse(month + '-01') + 40 * 86400000).toISOString().slice(0, 7), last = new Date(Date.parse(month + '-01') - 86400000).toISOString().slice(0, 7)
  const done = await load(m, route, ['R1', 'R2', 'R3', 'R4'].map(o => `${shop},${o},1,${item},1,${price},${currency},,,,1,new,`)); assert.deepEqual(done.outcomes, { accepted: 4 })
  const order = async (ext: string) => (await t.db.one('SELECT o.id,o.number FROM ext_line e JOIN orders o ON o.id=e.order_id WHERE e.entity=? AND e.ext_order=?', w.entity, ext))!
  const lane = await t.approve(m, 'warehouse', 'safety', 'lane', '', { carrier: 'Example', service: 'Road', direction: 'outward', mode: 'road', from: 'A', to: 'B', max_ml: 100, max_units: 10, fee: 0, classification: 'Example', contract: 'Example', accepted: true, promise_days: 3, expires: '2028-06-01' })
  // The fourth order was never sent, so its money was never on a tax document.
  for (const ext of ['R1', 'R2', 'R3']) { const o = (await order(ext)).id; await t.pick(m, o); const p = await t.do(m, 'warehouse', 'parcel.pack', { order: o, holds: (await t.db.all('SELECT id FROM hold WHERE order_id=?', o)).map(h => h.id), lane, documents: 'Synthetic' }); for (const to of ['labelled', 'accepted']) await t.do(m, 'warehouse', 'parcel.update', { id: p.id, to, tracking: 'TR-' + ext, evidence: 'Handed over' }) }
  const paper = (ext: string, day: string, lines: Row[]) => t.do(m, 'finance', 'statement.import', { connection: w.conn[route], ext, day, declared: lines.reduce((a, l) => a + l.amount, 0), lines }), gross = (o: string) => ({ order: o, kind: 'item_gross', amount: price }), back = (o: string, amount: number) => ({ order: o, kind: 'refund', amount })
  await paper('P1', month + '-01', [gross('R1'), back('R1', -price), gross('R2'), back('R2', -100), back('R2', 100), gross('R4'), back('R4', -price)]); await paper('P2', last + '-20', [gross('R3'), back('R3', -500)])
  const told = async (ym: string) => { const f = await t.do(m, 'finance', 'doc.save', { kind: 'filing', data: { template: m === 'ID' ? 'coretax_retail' : 'myinvois_month', template_version: '1', applicability: 'Consumers', month: ym } }), x = ((await t.view(m, 'finance', 'filing', { id: f.id })).packet?.findings ?? (await t.view(m, 'finance', 'filing', { id: f.id })).findings) as Row[], hit = x.find(i => i.code === 'MARKET_REFUNDS'); return hit ? [hit.n, hit.list, hit.stop] : null }, one = (await order('R1')).number, three = (await order('R3')).number
  // In Malaysia the file leaves marketplace orders out, so their refunds are no matter of it either.
  assert.deepEqual(await told(month), m === 'ID' ? [1, [one], false] : null); assert.deepEqual(await told(last), m === 'ID' ? [1, [three], false] : null); assert.equal(await told(next), null)
  // The corrected paper counts, the earlier one no longer.
  t.now += 1000; await paper('P1', month + '-01', [gross('R1'), gross('R2')]); assert.equal(await told(month), null)
})
