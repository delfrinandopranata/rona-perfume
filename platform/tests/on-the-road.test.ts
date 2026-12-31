// Goods between stores and warehouses: how long they travel and what is missing on arrival.
import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { open, refuses } from './rig.ts'
import type { Rig } from './rig.ts'
import type { Row } from '../server/core.ts'
import { DAY } from '../server/core.ts'

let t: Rig
before(async () => { t = await open(); await t.db.all('UPDATE session SET expires=expires+?', 900 * DAY) }); after(async () => { await t.close() })
for (const m of ['ID', 'MY'] as const) test(`${m}: each way shows its shipments, the usual time and the units missing`, async () => {
  const w = t.w[m], see = (days = 90, who = 'finance') => t.view(m, who, 'onroad', { days: String(days) }), start = t.now, begun = await see(), go = (to: number) => { t.now = to; for (const p of Object.values(w.who)) if (p) p.stepUp = to + 300000 }
  assert.equal(begun.missing.length, 0); const route = w.store + '|' + w.warehouse, was = (begun.ways as Row[]).find(r => r.id === route) ?? { trips: 0, units: 0 }
  const load = (rows: Row[]) => t.do(m, 'warehouse', 'transfer.load', { from: w.store, to: w.warehouse, rows }), waits = async () => (await t.db.all("SELECT id,lot FROM transfer WHERE entity=? AND from_loc=? AND to_loc=? AND state='sent' ORDER BY sent", w.entity, w.store, w.warehouse)), at = async (x: Row) => (x.ways as Row[]).find(r => r.id === route)!
  const lots = await t.db.all('SELECT id lot,unit_cost FROM lot WHERE id IN (?,?) ORDER BY code', w.lot.S01, w.lot.S02)
  const [a, b] = lots as [Row, Row]; assert.equal((await waits()).length, 0)
  // Two lines that leave together are one shipment. It is on the road until its last line is in.
  await load([{ lot: a.lot, qty: 4 }, { lot: b.lot, qty: 6 }]); go(start + DAY); let [one, two] = await waits(); await t.do(m, 'warehouse', 'transfer.receive', { id: one!.id, received: 4 }); let x = await see(), r = await at(x)
  assert.equal(r.trips, was.trips + 1); assert.equal(r.units, was.units + 10); assert.equal(r.came, was.came ?? 0); assert.deepEqual((x.open as Row[]).map(o => [o.units, o.so, o.late]), [[6, DAY, false]])
  // The paper for the whole shipment names every line, also one that has arrived, and no cost.
  const paper = (at: number, who = 'warehouse', from = w.store, to = w.warehouse) => t.view(m, who, 'onroad.note', { from, to, at: String(at) }), one0 = await paper(start)
  assert.deepEqual((one0.items as Row[]).map(l => l.sent).sort(), [4, 6]); assert.equal(one0.units, 10); assert.ok(one0.company && one0.from.name && one0.to.name && /^[A-Z0-9_-]{8}$/.test(one0.number)); assert.ok(!/cost|value|ownership/.test(JSON.stringify(one0)))
  await refuses(paper(start + 1), 'NOT_FOUND'); await refuses(paper(start, 'warehouse', w.warehouse, w.store), 'NOT_FOUND'); await refuses(paper(start, 'cashier'), 'FORBIDDEN'); await refuses(paper(NaN), 'INPUT')
  // Two units are missing from the second line, a day later.
  go(start + 2 * DAY); await t.do(m, 'warehouse', 'transfer.receive', { id: two!.id, received: 4 }); x = await see(); r = await at(x)
  assert.equal(r.short, 2); assert.equal(r.longest, 2 * DAY); assert.equal(x.short, 2); assert.deepEqual(x.open, []); assert.deepEqual((x.missing as Row[]).map(l => [l.lot, l.sent, l.short, l.value]), [[b.lot, 6, 2, 2 * b.unit_cost]])
  // The warehouse sees units and no cost. A till person does not see the page.
  assert.ok(!/"value"|unit_cost|ownership/.test(JSON.stringify(await see(90, 'warehouse')))); await refuses(see(90, 'cashier'), 'FORBIDDEN')
  // One that was called back never travelled.
  await load([{ lot: a.lot, qty: 3 }]); [one] = await waits(); await t.do(m, 'warehouse', 'transfer.cancel', { id: one!.id, reason: 'Wrong store' }); await refuses(paper(t.now), 'NOT_FOUND'); assert.equal((await at(await see())).trips, r.trips); assert.equal((await see()).short, 2)
  // With three arrivals the usual time is known, and a shipment that takes much longer is named.
  for (let i = 0; i < 2; i++) { await load([{ lot: a.lot, qty: 1 }]); go(t.now + 2 * DAY); await t.do(m, 'warehouse', 'transfer.take', { location: w.warehouse, ids: (await waits()).map(l => l.id) }) }
  await load([{ lot: a.lot, qty: 5 }]); go(t.now + 3 * DAY); assert.deepEqual((await see()).open.map((o: Row) => o.late), [false]); go(t.now + DAY); x = await see(); assert.deepEqual((x.open as Row[]).map(o => [o.units, o.late]), [[5, true]]); assert.equal((await at(x)).usual, 2 * DAY)
  // Somebody of one store sees only what left it or came to it.
  const boss = w.who.manager!, had = boss.grants, only = (place: string) => { boss.grants = [{ role: 'manager', location: place }] }
  if (w.second) { only(w.second); await refuses(paper(start, 'manager'), 'LOCATION'); const other = await see(90, 'manager'); assert.ok((other.ways as Row[]).every(l => (l.id as string).split('|').includes(w.second!))); assert.deepEqual(other.missing, []); assert.deepEqual(other.open, []) }
  only(w.store); assert.equal((await see(90, 'manager')).short, 2); boss.grants = had
  // Only the chosen days count, and other numbers mean 90 days.
  go(start + 60 * DAY); assert.equal((await see(30)).short, 0); assert.equal((await see(90)).short, 2); assert.equal((await see(7)).days, 90); go(start)
})
