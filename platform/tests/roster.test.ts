// Who works when in each store.
import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { open, refuses } from './rig.ts'
import { staff } from '../tools/seed.ts'
import { DAY, localDay } from '../server/core.ts'
import { monday } from '../server/commands/roster.ts'
import { duty } from '../web/src/staff/store/duty.ts'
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
  // The person's own hours come as moments too, for a calendar in any zone. Midnight belongs to the day after.
  const zone = m === 'ID' ? '+07:00' : '+08:00'; assert.deepEqual((x.mine as Row[]).map(r => [r.starts, r.ends]), [['09:00', '17:00'], ['17:00', '20:00']].map(h => h.map(v => Date.parse(`${first}T${v}:00${zone}`)))); assert.equal((((await see(first, 'adviser')).mine as Row[]).at(-1))!.ends, Date.parse(`${plus(first, 7)}T00:00:00${zone}`)); assert.equal((x.mine as Row[])[0].tz, undefined)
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
for (const m of ['ID', 'MY'] as const) test(`${m}: hours pass to a colleague once a manager agrees`, async () => {
  const w = t.w[m], was = t.now, tz = m === 'ID' ? 'Asia/Jakarta' : 'Asia/Kuala_Lumpur', day = plus(localDay(tz, was), 5), id = async (who: string) => (await t.db.one('SELECT id FROM staff WHERE entity=? AND handle=?', w.entity, `${m.toLowerCase()}.${who}`))!.id, cashier = await id('cashier'), adviser = await id('adviser'), manager = await id('manager')
  const act = (op: string, input: Row, who: string) => t.do(m, who, 'roster.' + op, input), add = async (who: string, begins = '09:00', until = '17:00', on = day) => (await act('add', { location: w.store, staff: who, day: on, begins, until }, 'manager')).id, see = (who: string) => t.view(m, who, 'roster', { at: w.store, week: day }), offers = async (who: string) => (await see(who)).offers as Row[], job = async (who: string) => { const x = ((await t.view(m, who, 'work')).work as Row[]).find(x => x.id === 'swap'); return x && [x.n, x.late] }
  const a = await add(cashier); await refuses(act('take', { id: a, take: true }, 'adviser'), 'ROSTER_TAKEN'); await refuses(act('offer', { id: a, offer: true }, 'adviser'), 'ROSTER_GONE'); await act('offer', { id: a, offer: true }, 'cashier'); await refuses(act('take', { id: a, take: true }, 'cashier'), 'ROSTER_OWN'); assert.deepEqual([(await offers('adviser')).length, (await offers('cashier')).length, await job('manager')], [1, 0, undefined])
  // Whoever takes them must be free, and only one person can.
  const clash = await add(adviser, '16:00', '18:00'); await refuses(act('take', { id: a, take: true }, 'adviser'), 'ROSTER_TWICE'); await act('drop', { id: clash }, 'manager'); await act('take', { id: a, take: true }, 'adviser'); await refuses(act('take', { id: a, take: true }, 'manager'), 'ROSTER_TAKEN'); await refuses(act('take', { id: a, take: false }, 'manager'), 'ROSTER_TAKEN')
  assert.deepEqual([await job('manager'), await job('owner'), await job('cashier')], [[1, 0], [1, 0], undefined]); assert.deepEqual([(await offers('adviser'))[0].taking, (await offers('adviser'))[0].decide, (await offers('manager'))[0].decide], [true, false, true]); assert(((await see('cashier')).mine as Row[]).find(r => r.id === a)!.taker)
  // A no leaves them on offer, and an answer meant for one person never reaches another.
  await refuses(act('pass', { id: a, taker: adviser, grant: true }, 'cashier'), 'FORBIDDEN'); await act('pass', { id: a, taker: adviser, grant: false }, 'manager'); await refuses(act('pass', { id: a, taker: adviser, grant: true }, 'manager'), 'ROSTER_TAKEN'); await act('take', { id: a, take: true }, 'manager'); await refuses(act('pass', { id: a, taker: manager, grant: true }, 'manager'), 'ROSTER_SELF'); assert.equal(await job('manager'), undefined); await act('take', { id: a, take: false }, 'manager')
  await act('take', { id: a, take: true }, 'adviser'); const late = await add(adviser, '08:00', '10:00'); await refuses(act('pass', { id: a, taker: adviser, grant: true }, 'manager'), 'ROSTER_TWICE'); await act('drop', { id: late }, 'manager'); const off = await t.do(m, 'adviser', 'dayoff.ask', { first: day, last: day }); await t.do(m, 'manager', 'dayoff.answer', { id: off.id, grant: true }); await refuses(act('pass', { id: a, taker: adviser, grant: true }, 'manager'), 'ROSTER_OFF'); await t.do(m, 'adviser', 'dayoff.drop', { id: off.id })
  await act('pass', { id: a, taker: adviser, grant: true }, 'manager'); const x = ((await see('manager')).items as Row[]).find(r => r.id === a)!; assert.deepEqual([x.staff, x.offered], [adviser, 0]); assert.deepEqual([await offers('cashier'), await job('manager')], [[], undefined]); await refuses(act('offer', { id: a, offer: true }, 'cashier'), 'ROSTER_GONE')
  // Keeping the hours after all lets the colleague go.
  await act('offer', { id: a, offer: true }, 'adviser'); await act('take', { id: a, take: true }, 'cashier'); await act('offer', { id: a, offer: false }, 'adviser'); await refuses(act('pass', { id: a, taker: cashier, grant: true }, 'manager'), 'ROSTER_TAKEN'); await refuses(t.do(m === 'ID' ? 'MY' : 'ID', 'owner', 'roster.pass', { id: a, taker: cashier, grant: true }), 'ROSTER_GONE')
  const near = await add(cashier, '09:00', '10:00', plus(day, -4)); await act('offer', { id: near, offer: true }, 'cashier'); await act('take', { id: near, take: true }, 'adviser'); assert.deepEqual(await job('manager'), [1, 1]); await refuses(t.do(m, 'finance', 'roster.take', { id: near, take: true }), 'FORBIDDEN')
  try { t.now = was + 3 * DAY; await t.db.batch([t.db.q('UPDATE session SET expires=?', t.now + 90 * DAY)]); assert.equal(await job('manager'), undefined); await refuses(act('pass', { id: near, taker: adviser, grant: true }, 'manager'), 'ROSTER_OVER') } finally { t.now = was }
})
test('hours on offer stay in the store', async () => {
  const w = t.w.ID, day = plus(localDay('Asia/Jakarta', t.now), 40), cashier = (await t.db.one("SELECT id FROM staff WHERE entity=? AND handle='id.cashier'", w.entity))!.id, a = await t.do('ID', 'manager', 'roster.add', { location: w.store, staff: cashier, day, begins: '09:00', until: '12:00' }); await t.do('ID', 'cashier', 'roster.offer', { id: a.id, offer: true })
  await refuses(t.do('ID', 'north', 'roster.take', { id: a.id, take: true }), 'LOCATION'); assert.deepEqual((await t.view('ID', 'north', 'roster', {})).offers, []); await t.do('ID', 'both', 'roster.take', { id: a.id, take: true }); const taker = (await t.db.one("SELECT id FROM staff WHERE entity=? AND handle='id.both'", w.entity))!.id; await refuses(t.do('ID', 'north', 'roster.pass', { id: a.id, taker, grant: true }), 'LOCATION'); await t.do('ID', 'manager', 'roster.pass', { id: a.id, taker, grant: true })
})
test('planned hours become calendar entries that replace themselves', () => {
  const now = Date.UTC(2026, 11, 31, 3), rows = [{ id: 'rs_1', place: 'Senopati; lantai 2, blok A', starts: Date.UTC(2027, 0, 4, 2), ends: Date.UTC(2027, 0, 4, 10) }, { id: 'rs_2', place: 'Bangsar', starts: Date.UTC(2027, 0, 5, 9), ends: Date.UTC(2027, 0, 5, 16) }], text = duty(rows, { title: 'Kerja', about: 'Dari jadwal kerja RONA. Jadwal di RONA yang berlaku, juga setelah berubah – selalu.' }, now), lines = text.split('\r\n')
  assert.equal(lines.filter(l => l === 'BEGIN:VEVENT').length, 2); assert(lines.includes('UID:rs_1@rona')); assert(lines.includes('DTSTART:20270104T020000Z')); assert(lines.includes('DTEND:20270104T100000Z')); assert(lines.includes('SUMMARY:Kerja\\, Senopati\\; lantai 2\\, blok A')); assert.equal(lines.at(-1), '')
  assert(lines.every(l => new TextEncoder().encode(l).length <= 75)); assert(text.replaceAll('\r\n ', '').includes('juga setelah berubah – selalu.'))
  const order = (at: number) => +/SEQUENCE:(\d+)/.exec(duty(rows, { title: 'x', about: 'y' }, at))![1]; assert(order(now + 120000) > order(now)); assert(order(now) < 2 ** 31)
})
