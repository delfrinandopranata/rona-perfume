// A purchase order can be placed without a day on which the goods come. Nothing else would ever remind the buyer of it.
import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { open } from './rig.ts'
import type { Rig } from './rig.ts'
import type { Row } from '../server/core.ts'
import { DAY, dayIn } from '../server/core.ts'

let t: Rig
before(async () => { t = await open() }); after(async () => { await t.close() })
for (const m of ['ID', 'MY'] as const) test(`${m}: an order without a delivery day waits on the buyer's list after three days`, async () => {
  const w = t.w[m], now = t.now, on = (n: number) => dayIn(m, now + n * DAY), supplier = w.doc['supplier.ember'], job = async (who = 'buyer') => { const x = (await t.view(m, who, 'work')).work.find((x: Row) => x.id === 'noday'); return x ? [x.n, x.late, x.href, x.since] : null }
  const line = { sku: w.sku.P01, ordered: 10, unit_cost: 1000, min_units: 1 }, po = await t.do(m, 'buyer', 'po.save', { supplier, lines: [line] }), planned = await t.do(m, 'buyer', 'po.save', { supplier, lines: [{ ...line, schedule: [{ day: on(30), units: 10 }] }] })
  const at = async (days: number, f: () => Promise<void>) => { t.now = now + days * DAY; try { await f() } finally { t.now = now } }
  assert.equal(await job(), null, 'the supplier gets time to answer')
  await at(4, async () => { assert.deepEqual(await job(), [1, 0, '/staff/partners', now], 'only the order without a day'); for (const who of ['manager', 'warehouse', 'finance']) assert.equal(await job(who), null, who) })
  // Part of the goods came. The rest still has no day.
  await t.do(m, 'warehouse', 'lot.receive', { location: w.warehouse, sku: w.sku.P01, code: 'ND-1', po: po.id, ownership: 'purchased', expiry: on(700), good: 4, damaged: 0 }); await at(4, async () => assert.equal((await job())![0], 1))
  await t.do(m, 'buyer', 'po.save', { id: po.id, rev: 1, supplier, reason: 'Delivery day', lines: [{ ...line, schedule: [{ day: on(9), units: 10 }] }] })
  await at(4, async () => assert.equal(await job(), null, 'the day is known')); const mine = (await t.view(m, 'buyer', 'purchasing')).orders.find((o: Row) => o.id === po.id); assert.deepEqual(mine.lines[0].schedule, [{ day: on(9), units: 10, left: 6 }], 'what came counts towards it')
  const gone = await t.do(m, 'buyer', 'po.save', { supplier, lines: [line] }); await t.do(m, 'buyer', 'po.close', { id: gone.id, reason: 'Not needed' }); await at(4, async () => assert.equal(await job(), null, 'a cancelled order waits for nothing')); assert(planned.id)
})
test('closed orders cost nothing when the list looks for open ones', async () => {
  const plan = (await t.db.all("EXPLAIN QUERY PLAN SELECT count(*) FROM po p WHERE p.entity=? AND p.state='open'", t.w.ID.entity)).map(x => x.detail).join(); assert.match(plan, /po_open/)
})
