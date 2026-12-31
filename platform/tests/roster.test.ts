// Who works when in each store.
import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { open, refuses } from './rig.ts'
import { staff } from '../tools/seed.ts'
import { DAY, localDay } from '../server/core.ts'
import { monday } from '../server/commands/roster.ts'
import type { Rig } from './rig.ts'
import type { Row } from '../server/core.ts'

let t: Rig
before(async () => { t = await open() }); after(async () => { await t.close() })
const plus = (day: string, n: number) => new Date(Date.parse(day) + n * DAY).toISOString().slice(0, 10)
test('a week starts on Monday', () => { assert.deepEqual(['2026-12-28', '2026-12-31', '2027-01-03', '2027-01-04'].map(monday), ['2026-12-28', '2026-12-28', '2026-12-28', '2027-01-04']) })
for (const m of ['ID', 'MY'] as const) test(`${m}: a store plans its week and copies it`, async () => {
  const w = t.w[m], was = t.now, tz = m === 'ID' ? 'Asia/Jakarta' : 'Asia/Kuala_Lumpur', today = localDay(tz, t.now), first = plus(monday(today), 7), id = async (who: string) => (await t.view(m, who, 'console')).me?.id ?? (await t.db.one('SELECT id FROM staff WHERE entity=? AND handle=?', w.entity, `${m.toLowerCase()}.${who}`))!.id
  const cashier = await id('cashier'), adviser = await id('adviser'), see = (week: string, who = 'manager') => t.view(m, who, 'roster', { at: w.store, week }), add = (who: string, day: string, begins = '09:00', until = '17:00', by = 'manager') => t.do(m, by, 'roster.add', { location: w.store, staff: who, day, begins, until }), lines = (x: Row) => (x.items as Row[]).map(r => [r.day, r.begins, r.until, r.staff])
  const a = await add(cashier, first); await add(adviser, plus(first, 6), '12:30', '24:00')
  await refuses(add(cashier, first, '16:30', '20:00'), 'ROSTER_TWICE'); await add(cashier, first, '17:00', '20:00'); await refuses(add(cashier, first, '17:00', '09:00'), 'ROSTER_HOURS'); await refuses(add(cashier, first, '09:15', '10:00'), 'ROSTER_HOURS'); await refuses(add(cashier, first, '23:30', '25:00'), 'ROSTER_HOURS')
  await refuses(add(cashier, plus(today, -1)), 'ROSTER_DAY'); await refuses(add(cashier, plus(today, 93)), 'ROSTER_DAY'); await refuses(add(await id('finance'), first), 'ROSTER_STAFF'); await refuses(add(cashier, first, '21:00', '22:00', 'cashier'), 'FORBIDDEN')
  let x = await see(plus(first, 3)); assert.equal(x.week, first); assert.deepEqual(lines(x), [[first, '09:00', '17:00', cashier], [first, '17:00', '20:00', cashier], [plus(first, 6), '12:30', '24:00', adviser]]); assert((x.people as Row[]).some(p => p.id === cashier)); assert(!(x.people as Row[]).some(p => p.id === 'finance'))
  x = await see(first, 'cashier'); assert.equal(x.leading, false); assert.deepEqual(x.people, []); assert.equal((x.mine as Row[]).length, 2); assert.equal((x.items as Row[]).length, 3)
  // Copying leaves out hours that are taken and people who have left.
  const then = plus(first, 7); await add(cashier, then, '10:00', '11:00'); assert.equal((await t.do(m, 'manager', 'roster.copy', { location: w.store, week: plus(then, 2) })).copied, 2); assert.deepEqual(lines(await see(then)), [[then, '10:00', '11:00', cashier], [then, '17:00', '20:00', cashier], [plus(then, 6), '12:30', '24:00', adviser]])
  await refuses(t.do(m, 'manager', 'roster.copy', { location: w.store, week: then }), 'ROSTER_NOTHING')
  await t.db.batch([t.db.q("UPDATE staff SET state='suspended' WHERE id=?", adviser)]); try { assert.equal((await t.do(m, 'manager', 'roster.copy', { location: w.store, week: plus(then, 7) })).copied, 2) } finally { await t.db.batch([t.db.q("UPDATE staff SET state='active' WHERE id=?", adviser)]) }
  await refuses(t.do(m, 'cashier', 'roster.drop', { id: a.id }), 'FORBIDDEN'); await refuses(t.do(m === 'ID' ? 'MY' : 'ID', 'manager', 'roster.drop', { id: a.id }), 'ROSTER_GONE')
  try { t.now = was + 15 * DAY; await t.db.batch([t.db.q('UPDATE session SET expires=?', t.now + 90 * DAY)]); await refuses(t.do(m, 'manager', 'roster.drop', { id: a.id }), 'ROSTER_OVER'); await refuses(t.do(m, 'manager', 'roster.copy', { location: w.store, week: first }), 'ROSTER_DAY') } finally { t.now = was }
  await t.do(m, 'manager', 'roster.drop', { id: a.id }); assert.equal(lines(await see(first)).length, 2); await refuses(t.do(m, 'manager', 'roster.drop', { id: a.id }), 'ROSTER_GONE')
  for (const bad of ['', '2026-99-99', 'x', '9999-01-01']) assert.equal((await see(bad)).week, monday(today))
  await refuses(see(first, 'finance'), 'FORBIDDEN')
})
test('two people cannot plan the same person for the same hours in two stores, and each leads their own store only', async () => {
  const w = t.w.ID, day = plus(localDay('Asia/Jakarta', t.now), 60), both = await staff(t.env, w.entity, 'id.both', [['cashier', w.store], ['cashier', w.second!]], t.now); w.who.both = both; w.who.north = await staff(t.env, w.entity, 'id.north', [['manager', w.second!]], t.now)
  const who = (await t.db.one("SELECT id FROM staff WHERE entity=? AND handle='id.both'", w.entity))!.id, a = await t.do('ID', 'manager', 'roster.add', { location: w.store, staff: who, day, begins: '09:00', until: '12:00' })
  await refuses(t.do('ID', 'north', 'roster.add', { location: w.second, staff: who, day, begins: '11:00', until: '15:00' }), 'ROSTER_TWICE'); await t.do('ID', 'north', 'roster.add', { location: w.second, staff: who, day, begins: '12:00', until: '15:00' })
  await refuses(t.do('ID', 'north', 'roster.drop', { id: a.id }), 'LOCATION'); await refuses(t.do('ID', 'north', 'roster.copy', { location: w.store, week: day }), 'LOCATION'); await refuses(t.view('ID', 'north', 'roster', { at: w.store }), 'LOCATION')
  try { t.now += 58 * DAY; await t.db.batch([t.db.q('UPDATE session SET expires=?', t.now + 90 * DAY)]); assert.equal(((await t.view('ID', 'both', 'roster', {})).mine as Row[]).length, 2) } finally { t.now -= 58 * DAY }
})
