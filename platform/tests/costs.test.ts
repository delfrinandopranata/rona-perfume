// Purchase costs that changed: the newest cost against the one before it, the units that came since, and the next order.
import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { open, refuses } from './rig.ts'
import type { Rig } from './rig.ts'
import { dayIn } from '../server/core.ts'
import type { Row } from '../server/core.ts'
import { change } from '../server/costs.ts'

let t: Rig, n = 0
type M = 'ID' | 'MY'
before(async () => { t = await open() }); after(async () => { await t.close() })

test('the change is between the newest cost and the last different one, and only later arrivals count', () => {
  const l = (unit_cost: number, received_at: number, units = 1) => ({ unit_cost, received_at, units })
  assert.deepEqual(change([l(120, 9, 5), l(120, 7, 2), l(100, 5, 8), l(120, 1, 9)]), { cost: 120, before: 100, since: 7, units: 7 }); assert.deepEqual(change([l(100, 9), l(100, 3)]), { cost: 100, before: null, since: null, units: 0 }); assert.deepEqual(change([]), { cost: null, before: null, since: null, units: 0 }); assert.equal(change([l(90, 9, -1), l(100, 5)]).units, 0)
})
for (const m of ['ID', 'MY'] as M[]) test(`${m}: a dearer arrival, an order at a new cost, and consignment left out`, async () => {
  const w = t.w[m], supplier = w.doc['supplier.ember'], see = (who = 'buyer') => t.view(m, who, 'costs') as Promise<Row>, mine = async () => ((await see()).items as Row[]).find(i => i.id === w.sku.P01), had = (await see()).extra
  const order = async (ordered: number, unit_cost: number) => (await t.do(m, 'buyer', 'po.save', { supplier, lines: [{ sku: w.sku.P01, ordered, unit_cost }] })).id as string
  const come = async (po: string, good: number, ownership = 'purchased') => { t.now += 1000; await t.do(m, 'warehouse', 'lot.receive', { location: w.store, sku: w.sku.P01, code: 'COST-' + ++n, po, ownership, expiry: '2028-12-31', good, damaged: 0 }) }
  await come(await order(4, 1000), 4); await come(await order(3, 1250), 3); await come(await order(2, 1250), 2); const x = (await mine())!
  assert.deepEqual([x.cost, x.before, x.rise, x.units, x.extra, x.since, x.next], [1250, 1000, 2500, 5, 1250, dayIn(m, t.now), null]); assert.ok(x.name && x.supplier); assert.equal((await see()).extra - had, 1250)
  // The price beside it is the one that holds everywhere today.
  const price = (await t.db.one("SELECT amount FROM price WHERE entity=? AND sku=? AND state='approved' AND location='*' AND channel='*' AND starts<=? AND (ends IS NULL OR ends>?) ORDER BY starts DESC,id DESC", w.entity, w.sku.P01, t.now, t.now))?.amount ?? null; assert.equal(x.price, price)
  const open = await order(6, 900); assert.equal((await mine())!.next.cost, 900); await come(await order(1, 5000), 1, 'consignment'); assert.equal((await mine())!.cost, 1250, 'goods on consignment change nothing')
  await come(open, 6); const y = (await mine())!; assert.deepEqual([y.cost, y.before, y.rise, y.extra, y.next], [900, 1250, -2800, -2100, null]); const all = await see(); assert.equal(all.up + all.down, (all.items as Row[]).filter(i => i.before !== null).length)
  assert.deepEqual((await see('finance')).items, all.items); for (const who of ['warehouse', 'manager', 'cashier']) await refuses(see(who), 'FORBIDDEN')
})
