// When a store is open: what its manager sets, what the shop says, and what the work plan makes of it.
import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { open, refuses } from './rig.ts'
import { staff } from '../tools/seed.ts'
import { DAY, localDay } from '../server/core.ts'
import { catalogue, quote } from '../server/public.ts'
import { alone } from '../web/src/lib/hours.ts'
import type { Rig } from './rig.ts'
import type { Row } from '../server/core.ts'

let t: Rig
before(async () => { t = await open() }); after(async () => { await t.close() })
const plus = (day: string, n: number) => new Date(Date.parse(day) + n * DAY).toISOString().slice(0, 10), all = (v: string) => Array(7).fill(v) as string[]
test('the open hours in which nobody works', () => {
  const day: [string, string] = ['10:00', '22:00'], r = (begins: string, until: string) => ({ begins, until })
  assert.deepEqual(alone(day, []), [day]); assert.deepEqual(alone(day, [r('08:00', '16:00'), r('16:00', '24:00')]), []); assert.deepEqual(alone(day, [r('15:00', '18:00'), r('12:00', '16:00')]), [['10:00', '12:00'], ['18:00', '22:00']]); assert.deepEqual(alone(day, [r('06:00', '09:00'), r('22:00', '23:00')]), [day])
})
for (const m of ['ID', 'MY'] as const) test(`${m}: a store says when it is open`, async () => {
  const w = t.w[m], tz = m === 'ID' ? 'Asia/Jakarta' : 'Asia/Kuala_Lumpur', today = localDay(tz, t.now), act = (op: string, input: Row, who = 'manager') => t.do(m, who, 'hours.' + op, { location: w.store, ...input }), see = async (who = 'manager') => t.view(m, who, 'hours', { at: w.store }), sold = async () => ((await catalogue(t.env, m, t.now)).stores as Row[]).find(s => s.id === w.store)!
  const ready = async () => (await quote(t.env, { market: m, location: w.store, lines: [{ sku: w.sku.S01, qty: 1 }], fulfil: 'pickup' }, 'x', t.now)).promise as string, first = await ready()
  assert.equal((await see()).hours, null); assert.equal((await sold()).hours, undefined, 'the shop says nothing it does not know'); await refuses(act('day', { day: plus(today, 3), shut: true }), 'HOURS_WEEK')
  const week = [...all('10:00-22:00').slice(1), '']; await act('week', { week }); assert.deepEqual((await sold()).hours, { week: [...Array(6).fill(['10:00', '22:00']), null], days: [] })
  for (const bad of ['22:00-10:00', '10:15-22:00', '10:00-25:00', '10:00', 'x']) await refuses(act('week', { week: [bad, ...week.slice(1)] }), 'HOURS_ORDER'); await refuses(act('week', { week: all('') }), 'HOURS_NONE'); await refuses(act('week', { week: week.slice(1) }), 'INPUT')
  // An order is ready on an open day only.
  await act('week', { week: all('10:00-22:00') }); assert.equal(await ready(), first); await act('day', { day: first, shut: true }); await act('day', { day: plus(first, 1), shut: true }); assert.equal(await ready(), plus(first, 2))
  await act('day', { day: plus(first, 1), shut: false, begins: '12:00', until: '15:00' }); assert.equal(await ready(), plus(first, 1)); await act('day', { day: plus(today, 60), shut: true }); assert.deepEqual((await sold()).hours.days, [{ day: first, open: null }, { day: plus(first, 1), open: ['12:00', '15:00'] }], 'the shop names four weeks'); assert.equal((await see()).hours.days.length, 3)
  await refuses(act('day', { day: plus(today, 5), shut: false }), 'HOURS_ORDER'); await refuses(act('day', { day: plus(today, -1), shut: true }), 'HOURS_DAY'); await refuses(act('day', { day: plus(today, 400), shut: true }), 'HOURS_DAY')
  const plan = await t.view(m, 'cashier', 'roster', { at: w.store, week: first }), n = (new Date(first).getUTCDay() + 6) % 7; assert.equal(plan.open[n], null); assert.equal(plan.open.length, 7)
  await act('drop', { day: first }); assert.equal(await ready(), first); assert.equal((await see('cashier')).leading, false)
  for (const [op, input] of [['week', { week }], ['day', { day: today, shut: true }], ['drop', { day: today }]] as const) await refuses(act(op, input, 'cashier'), 'FORBIDDEN'); await refuses(act('week', { week, location: t.w[m === 'ID' ? 'MY' : 'ID'].store }, 'owner'), 'LOCATION'); await refuses(see('finance'), 'FORBIDDEN')
})
test('a manager sets the hours of their own store only', async () => {
  const w = t.w.ID; w.who.apart = await staff(t.env, w.entity, 'id.apart', [['manager', w.second!]], t.now); await refuses(t.do('ID', 'apart', 'hours.week', { location: w.store, week: all('10:00-22:00') }), 'LOCATION'); await refuses(t.view('ID', 'apart', 'hours', { at: w.store }), 'LOCATION'); await t.do('ID', 'apart', 'hours.week', { location: w.second, week: all('09:00-24:00') })
})
for (const m of ['ID', 'MY'] as const) test(`${m}: a store says where it is`, async () => {
  const w = t.w[m], put = (input: Row, who = 'manager') => t.do(m, who, 'hours.place', { location: w.store, ...input }), sold = async () => ((await catalogue(t.env, m, t.now)).stores as Row[]).find(s => s.id === w.store)!.place
  assert.equal(await sold(), undefined); await put({ street: 'Jalan Contoh 1', near: 'Level 2', phone: '+62 21-123 4567' }); assert.deepEqual(await sold(), { street: 'Jalan Contoh 1', near: 'Level 2', phone: '+62 21-123 4567' }); await put({ street: 'Jalan Contoh 2' }); assert.deepEqual(await sold(), { street: 'Jalan Contoh 2', near: null, phone: null }); assert.equal((await t.view(m, 'cashier', 'hours', { at: w.store })).place.street, 'Jalan Contoh 2')
  for (const phone of ['12345', 'call us', '+62 21 x', '-- -- --']) await refuses(put({ street: 'x', phone }), 'PLACE_PHONE'); await refuses(put({ street: 'x', near: 'Our scent heals' }), 'CLAIM_REFUSED'); await refuses(put({ street: ' ' }), 'INPUT'); await refuses(put({ street: 'x' }, 'cashier'), 'FORBIDDEN'); await refuses(t.do(m, 'owner', 'hours.place', { location: t.w[m === 'ID' ? 'MY' : 'ID'].store, street: 'x' }), 'LOCATION')
})
