// A marketplace order that was called off before it left: the payout paper shows its price and the same money back, and neither is a sale or a return.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { iso } from './rig.ts'
import { fresh, load, t } from './channel-rig.ts'
import type { Row } from '../server/core.ts'

const routes = { ID: ['shopee-id,alpha', 389000, 'IDR', 'I1'], MY: ['shopee-my,beta', 11900, 'MYR', 'M1'] } as const
for (const m of ['ID', 'MY'] as const) {
  const [shop, price, currency, item] = routes[m], route = shop.split(',')[0]!, origin = route.split('-')[0]!, rec = 'receivable:' + origin
  const start = async (lines: [string, number][]) => { await fresh(); assert.deepEqual((await load(m, route, lines.map(([o, n]) => `${shop},${o},1,${item},${n},${price * n},${currency},,,,1,new,`))).outcomes, { accepted: lines.length }) }
  const order = async (ext: string) => (await t.db.one('SELECT o.id,o.number FROM ext_line e JOIN orders o ON o.id=e.order_id WHERE e.entity=? AND e.ext_order=?', t.w[m].entity, ext))!
  const gross = (o: string, n: number = price) => ({ order: o, kind: 'item_gross', amount: n }), back = (o: string, n: number = -price) => ({ order: o, kind: 'refund', amount: n })
  const paper = (ext: string, lines: Row[]) => t.do(m, 'finance', 'statement.import', { connection: t.w[m].conn[route], ext, day: iso(t.now).slice(0, 10), declared: lines.reduce((a, l) => a + l.amount, 0), lines })
  const books = async () => [await t.account(m, rec), await t.account(m, 'sales_returns')], open = async (ext: string) => { const id = (await order(ext)).id; return ((await t.view(m, 'finance', 'payoutorders')).items as Row[]).find(o => o.id === id)!.open }
  const send = async (ext: string) => {
    const lane = await t.approve(m, 'warehouse', 'safety', 'lane', '', { carrier: 'Example', service: 'Road', direction: 'outward', mode: 'road', from: 'A', to: 'B', max_ml: 100, max_units: 10, fee: 0, classification: 'Example', contract: 'Example', accepted: true, promise_days: 3, expires: '2028-06-01' }), o = (await order(ext)).id; await t.pick(m, o)
    const p = await t.do(m, 'warehouse', 'parcel.pack', { order: o, holds: (await t.db.all("SELECT id FROM hold WHERE order_id=? AND state='picked'", o)).map(h => h.id), lane, documents: 'Synthetic' }); for (const to of ['labelled', 'accepted']) await t.do(m, 'warehouse', 'parcel.update', { id: p.id, to, tracking: 'TR-' + ext, evidence: 'Handed over' })
  }

  test(`[R110] ${m}: a refund of goods that never left is no sales return, on one paper or two`, async () => {
    await start([['N1', 1], ['N2', 1]]); const was = await books()
    await paper('P1', [gross('N1'), back('N1'), gross('N2')]); assert.deepEqual(await books(), [was[0]! - price, was[1]!]); await paper('P2', [back('N2')]); assert.deepEqual(await books(), was); await t.balanced()
    // The marketplace calls both off. Nothing is left open on the payout screen.
    await load(m, route, ['N1', 'N2'].map(o => `${shop},${o},1,${item},1,${price},${currency},,,,2,cancelled,`)); for (const o of ['N1', 'N2']) assert.equal((await t.db.one('SELECT cancelled FROM order_line WHERE order_id=?', (await order(o)).id))!.cancelled, 1); assert.equal(await open('N1'), 0); assert.equal(await open('N2'), 0)
    const id = (await t.db.one("SELECT id FROM statement WHERE ext='P2' AND state='current'"))!.id; assert.equal((await t.view(m, 'finance', 'statement', { id })).lines[0].note, 'Never sent')
  })
  test(`[R110] ${m}: goods that left and came back are a sales return as before, and a corrected paper is judged afresh`, async () => {
    await start([['S1', 1], ['N1', 1]]); const was = await books(); await send('S1'); await paper('P1', [gross('S1'), back('S1', -100), gross('N1'), back('N1')]); assert.deepEqual(await books(), [was[0]!, was[1]! + 100]); assert.equal(await open('S1'), 0)
    t.now += 1000; await paper('P1', [gross('S1')]); assert.deepEqual(await books(), was); await t.balanced()
    // Money back with no price on any paper is not the price of an unsent order.
    await paper('P3', [back('N1', -100)]); assert.deepEqual(await books(), [was[0]!, was[1]! + 100])
  })
  test(`[R110] ${m}: money back beyond the price of the goods that stayed is still a return`, async () => {
    await start([['B1', 1]]); const was = await books(); await paper('P1', [gross('B1'), back('B1', -price - 50), back('B1', 20)]); assert.deepEqual(await books(), [was[0]!, was[1]! + 30]); await t.balanced()
  })
}
