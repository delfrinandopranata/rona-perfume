// When a store has most to do at the till: by day of the week and hour, on the store's own clock.
import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { open, refuses } from './rig.ts'
import type { Rig } from './rig.ts'
import type { Row } from '../server/core.ts'
import { fewest, hoursOf, level, peak, rush } from '../web/src/staff/finance/busy.ts'

let t: Rig
before(async () => { t = await open() }); after(async () => { await t.close() })
type M = 'ID' | 'MY'
const at = async (id: string, day: string, utc: string) => t.db.batch([t.db.q('UPDATE orders SET day=?,at=? WHERE id=?', day, Date.parse(utc), id)]), store = async (m: M, who = 'owner', to = '2026-12-10') => ((await t.view(m, who, 'busy', { to })).items as Row[]).find(l => l.id === t.w[m].store)

for (const [m, zone] of [['ID', 7], ['MY', 8]] as const) test(`${m}: receipts stand under the hour of the store's clock`, async () => {
  const w = t.w[m], hour = (local: string) => new Date(Date.parse(local + 'Z') - zone * 3600000).toISOString(), was = (await store(m))!.hours.length; assert.equal(was, 0)
  const s = []; for (let i = 0; i < 5; i++) s.push(await t.sale(m, w.sku.S01, i ? 1 : 3))
  // Saturday afternoon twice, Monday just after midnight, Sunday just before it, and one day too early.
  await at(s[0].id, '2026-12-05', hour('2026-12-05T15:10:00')); await at(s[1].id, '2026-11-28', hour('2026-11-28T15:59:59')); await at(s[2].id, '2026-12-07', hour('2026-12-07T00:00:00')); await at(s[3].id, '2026-12-06', hour('2026-12-06T23:59:59')); await at(s[4].id, '2026-10-15', hour('2026-10-15T12:00:00'))
  const x = await t.view(m, 'owner', 'busy', { to: '2026-12-10' }); assert.deepEqual([x.from, x.to], ['2026-10-16', '2026-12-10']); const mine = (await store(m))!
  assert.deepEqual([...mine.hours].sort((a: Row, b: Row) => a.day - b.day), [{ day: 0, hour: 0, n: 1 }, { day: 5, hour: 15, n: 2 }, { day: 6, hour: 23, n: 1 }], 'three bottles are one receipt')
  assert.deepEqual(peak(mine.hours), { day: 5, hour: 15, n: 2 }); assert(!JSON.stringify(x).includes(t.w[m === 'ID' ? 'MY' : 'ID'].store))
  await t.db.batch([t.db.q("UPDATE orders SET origin='web' WHERE id=?", s[0].id)]); assert.equal(peak((await store(m))!.hours)!.n, 1, 'only the till counts')
  await refuses(t.view(m, 'cashier', 'busy'), 'FORBIDDEN')
})
test('the picture covers the hours in between and marks the busiest third', () => {
  assert.deepEqual(hoursOf([{ day: 0, hour: 10, n: 1 }, { day: 3, hour: 13, n: 2 }]), [10, 11, 12, 13]); assert.deepEqual(hoursOf([]), []); assert.equal(peak([]), null)
  assert.deepEqual([0, 1, 3, 4, 6, 7, 9].map(n => level(n, 9)), [0, 1, 1, 2, 2, 3, 3]); assert.equal(level(1, 1), 3)
})
test('the work plan names the two busiest hours of a weekday and the fewest people planned in them', () => {
  const of = [{ day: 4, hour: 11, n: 3 }, { day: 4, hour: 17, n: 6 }, { day: 4, hour: 18, n: 5 }, { day: 4, hour: 19, n: 5 }, { day: 5, hour: 12, n: 7 }]
  assert.deepEqual(rush(of, 4), { from: 17, n: 11 }); assert.equal(rush(of, 5), null, 'seven receipts say nothing'); assert.equal(rush([], 0), null); assert.deepEqual(rush([{ day: 0, hour: 23, n: 8 }], 0), { from: 22, n: 8 }, 'never past midnight')
  const due = [{ begins: '10:00', until: '18:30' }, { begins: '17:30', until: '24:00' }, { begins: '18:00', until: '19:00' }]
  assert.equal(fewest(due, 17, 19), 1); assert.equal(fewest(due, 18, 19), 2); assert.equal(fewest(due, 22, 24), 1); assert.equal(fewest([], 17, 19), 0); assert.equal(fewest([{ begins: '10:00', until: '18:00' }], 17, 19), 0, 'one uncovered half hour counts')
})
test('the plan says whether the place is a store', async () => {
  assert.equal((await t.view('ID', 'manager', 'roster', { at: t.w.ID.store })).store, true)
})
