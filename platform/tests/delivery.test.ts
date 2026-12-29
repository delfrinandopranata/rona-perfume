// How suppliers keep the days that their orders promise.
import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { open, refuses } from './rig.ts'
import type { Rig } from './rig.ts'
import type { Row } from '../server/core.ts'
import { DAY, dayIn } from '../server/core.ts'

let t: Rig, n = 0
before(async () => { t = await open(); await t.db.all('UPDATE session SET expires=expires+?', 1200 * DAY) }); after(async () => { await t.close() })
for (const m of ['ID', 'MY'] as const) test(`${m}: arrivals are held against the promised days, the earliest first`, async () => {
  const w = t.w[m], start = t.now, on = (d: number) => dayIn(m, start + d * DAY), supplier = w.doc['supplier.ember']!, me = async () => { const { name, id, ...x } = ((await t.view(m, 'buyer', 'delivery')).items as Row[]).find(r => r.id === supplier) ?? {}; if (id) assert(name); return x as Row }
  const order = async (schedule: Row[], ordered = 10) => (await t.do(m, 'buyer', 'po.save', { supplier, lines: [{ sku: w.sku.P01, ordered, unit_cost: 1000, schedule }] })).id as string, arrive = async (po: string, good: number, damaged = 0) => (await t.do(m, 'warehouse', 'lot.receive', { location: w.store, sku: w.sku.P01, code: 'DL-' + ++n, po, ownership: 'purchased', expiry: '2032-12-31', good, damaged })).id as string
  assert.deepEqual(await me(), {}); const a = await order([{ day: on(5), units: 6 }, { day: on(20), units: 4 }]); assert.deepEqual(await me(), {}, 'nothing is due yet')
  // On its day is still on time. Four of the first six come then, two come three days late with one that is early for the second day.
  t.now = start + 5 * DAY; await arrive(a, 3, 1); let x = await me(); assert.deepEqual([x.promised, x.ontime, x.late, x.missing, x.damaged, x.came], [4, 4, 0, 0, 1, 4], 'the day is not over')
  t.now = start + 6 * DAY; x = await me(); assert.deepEqual([x.promised, x.missing], [6, 2]); t.now = start + 8 * DAY; await arrive(a, 3); x = await me(); assert.deepEqual([x.promised, x.ontime, x.late, x.missing, x.days, x.came], [7, 5, 2, 0, 3, 7])
  t.now = start + 21 * DAY; x = await me(); assert.deepEqual([x.promised, x.missing, x.orders], [10, 3, 1])
  // Units that never came are no arrival, an order without a day is counted apart, and one given up before anything came is left out.
  const b = await order([]); await arrive(b, 10); x = await me(); assert.deepEqual([x.promised, x.undated, x.came, x.orders], [10, 10, 17, 2])
  const c = await order([{ day: on(22), units: 10 }]); t.now = start + 30 * DAY; assert.equal((await me()).missing, 13); await t.do(m, 'buyer', 'po.close', { id: c, reason: 'Given up' }); assert.equal((await me()).missing, 3)
  // A year later the same promises no longer count.
  t.now = start + 420 * DAY; assert.deepEqual(await me(), {});
  // An order that runs for three years: what came for its first promise still counts there, and leaves no gap in the last one.
  t.now = start; const d = await order([{ day: on(1), units: 5 }, { day: on(1000), units: 5 }]); await arrive(d, 5); t.now = start + 1000 * DAY; await arrive(d, 5); t.now = start + 1001 * DAY; x = await me(); assert.deepEqual([x.promised, x.ontime, x.missing], [5, 5, 0])
  t.now = start; await refuses(t.view(m, 'cashier', 'delivery'), 'FORBIDDEN')
})
