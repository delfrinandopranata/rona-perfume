// How store visits went: places offered, guests who came, stayed away or cancelled, and places left empty.
import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { iso, open, refuses } from './rig.ts'
import { staff } from '../tools/seed.ts'
import type { Rig } from './rig.ts'
import type { Row } from '../server/core.ts'
import { DAY } from '../server/core.ts'
import * as pub from '../server/public.ts'

let t: Rig
before(async () => { t = await open() }); after(async () => { await t.close() })
const HOUR = 3600000
for (const m of ['ID', 'MY'] as const) test(`${m}: every place offered is counted once, on the store's own day and hour`, async () => {
  const w = t.w[m], off = m === 'ID' ? 7 : 8, see = (q: Record<string, string> = {}, who = 'manager') => t.view(m, who, 'visited', q)
  // Ten in the morning in the store, on a day without example times. The clock then moves past it.
  const base = Math.ceil(t.now / DAY) * DAY + 12 * DAY + (10 - off) * HOUR, day = iso(base + off * HOUR), was = t.now
  const slot = async (starts: number, capacity = 1) => (await t.do(m, 'manager', 'slot.save', { location: w.store, service: 'consultation', starts, langs: '0', operator: w.who.adviser!.staff, capacity })).id as string, guest = async (s: string) => (await t.do(m, 'manager', 'booking.make', { slot: s, name: 'Guest Name' })).id as string
  const a = await slot(base, 5), b = await slot(base + 3 * HOUR), late = await slot(base + 13 * HOUR + 1800000), next = await slot(base + 14 * HOUR), gone = await slot(base + 5 * HOUR); const [came, missed, off1] = [await guest(a), await guest(a), await guest(a)]; await guest(a); await t.do(m, 'manager', 'booking.cancel', { id: off1, reason: 'Ill' }); await guest(gone); await t.do(m, 'manager', 'slot.drop', { id: gone, booked: 1, reason: 'Ill' })
  try {
    assert.equal((await see({ from: day, to: day })).total, null, 'nothing has begun'); t.now = base + 4 * HOUR; await t.do(m, 'adviser', 'booking.attend', { id: came }); await t.do(m, 'adviser', 'booking.missed', { id: missed })
    const x = await see({ from: day, to: day }), { times, places, came: n, missed: away, unsaid, cancelled, empty } = x.total; assert.deepEqual({ times, places, n, away, unsaid, cancelled, empty }, { times: 2, places: 6, n: 1, away: 1, unsaid: 1, cancelled: 1, empty: 3 }); assert.deepEqual((x.hours as Row[]).map(h => [h.hour, h.places, h.came]), [[10, 5, 1], [13, 1, 0]]); assert.equal(x.items.length, 1); assert(!JSON.stringify(x).includes('Guest Name'))
    t.now = base + 20 * HOUR; assert.equal((await see({ from: day, to: day })).total.places, 7, 'half past eleven at night is still that day'); assert.deepEqual((await see({ from: iso(base + off * HOUR + DAY), to: iso(base + off * HOUR + DAY) })).hours.map((h: Row) => h.hour), [0]); assert.equal((await see({ from: day, to: iso(base + off * HOUR + DAY) })).total.places, 8); assert(b && late && next)
    await refuses(see({}, 'cashier'), 'FORBIDDEN'); await refuses(see({ from: '2027-02-01', to: '2027-01-01' }), 'INPUT')
    if (w.second) { w.who.away = await staff(t.env, w.entity, 'id.away', [['manager', w.second]], t.now); assert.equal((await see({ from: day, to: day }, 'away')).total, null, 'another store') }
  } finally { t.now = was }
})
for (const m of ['ID', 'MY'] as const) test(`${m}: guests say how a visit was, and the store reads it once three have`, async () => {
  const w = t.w[m], off = m === 'ID' ? 7 : 8, was = t.now, base = Math.ceil(t.now / DAY) * DAY + 15 * DAY + (10 - off) * HOUR, day = iso(base + off * HOUR), key = (n: number) => (m + 'abcd'[n]).repeat(14), code = (e: Promise<unknown>) => e.then(() => 'done', (x: Row) => String(x.code)), ip = '8.11.' + off + '.1'
  const slot = (await t.do(m, 'manager', 'slot.save', { location: w.store, service: 'consultation', starts: base, langs: '0', operator: w.who.adviser!.staff, capacity: 5 })).id as string, say = (n: number, more: Row = {}, from = ip) => pub.felt(t.env, { secret: key(n), ...more }, from, t.now) as Promise<Row>, see = async () => (await t.view(m, 'manager', 'visited', { from: day, to: day })) as Row
  for (let n = 0; n < 4; n++) await pub.book(t.env, { slot, name: 'Guest Name', secret: key(n) }, ip, t.now); const ids = (await t.db.all('SELECT id FROM booking WHERE slot=? ORDER BY at,id', slot)).map(x => x.id as string)
  try {
    assert.equal(await code(say(0, { felt: 5 })), 'VISIT_OVER', 'nobody was there yet'); t.now = base + HOUR; for (const id of ids) await t.do(m, 'adviser', 'booking.attend', { id })
    for (const bad of [{ felt: 6 }, { felt: 0 }, { felt: 2.5 }, { felt: 3, better: ['staff'] }]) assert.equal(await code(say(0, bad)), 'INPUT'); assert.equal((await see()).total.said, 0)
    const got = await say(0, { felt: 5 }); assert.deepEqual([got.felt, got.better], [5, []]); await say(1, { felt: 4, better: ['time', 'choice', 'time'] }); let x = (await see()).total; assert.deepEqual([x.said, x.rating, x.better], [2, null, []], 'two answers show nothing yet'); assert(!('felt' in x))
    await say(2, { felt: 2, better: ['time'] }); x = await see(); assert.deepEqual([x.total.said, x.total.rating, x.total.better], [3, 3.7, [{ id: 'time', n: 2 }, { id: 'choice', n: 1 }]]); assert.equal(x.items[0].rating, 3.7); assert.equal(x.total.came, 4)
    await say(2, { felt: 5 }); assert.equal((await see()).total.rating, 4.7, 'changed, not counted twice'); assert.deepEqual((await say(2)).felt, null); assert.equal((await see()).total.said, 2, 'taken back')
    await say(2, { felt: 5 }); const back = (await t.db.one('SELECT id FROM booking WHERE slot=? AND felt=4', slot))!.id; await t.do(m, 'adviser', 'booking.attend', { id: back, undo: true }); assert.equal((await see()).total.said, 2, 'a visit that was not held does not count'); assert.equal((await pub.book(t.env, { secret: key(1) }, ip, t.now) as Row).felt, null)
    assert.equal(await code(say(3, {}, ip + '1')), 'done'); assert.equal(await code(pub.felt(t.env, { secret: 'q'.repeat(40), felt: 3 }, ip, t.now)), 'BOOKING'); t.now = base + 31 * DAY; assert.equal(await code(say(3, { felt: 5 })), 'VISIT_OVER', 'a month later')
  } finally { t.now = was }
})
for (const m of ['ID', 'MY'] as const) test(`${m}: everybody who came with a booking counts`, async () => {
  const w = t.w[m], off = m === 'ID' ? 7 : 8, was = t.now, base = Math.ceil(t.now / DAY) * DAY + 25 * DAY + (10 - off) * HOUR, day = iso(base + off * HOUR), slot = (await t.do(m, 'manager', 'slot.save', { location: w.store, service: 'consultation', starts: base, langs: '0', operator: w.who.adviser!.staff, capacity: 8 })).id as string, guest = async (party: number) => (await t.do(m, 'manager', 'booking.make', { slot, name: 'Guest Name', party })).id as string
  const [a, b] = [await guest(3), await guest(2)]; await guest(1)
  try { t.now = base + HOUR; await t.do(m, 'adviser', 'booking.attend', { id: a }); await t.do(m, 'adviser', 'booking.missed', { id: b }); const { places, came, missed, unsaid, empty } = (await t.view(m, 'manager', 'visited', { from: day, to: day })).total as Row; assert.deepEqual([places, came, missed, unsaid, empty], [8, 3, 2, 1, 2]) } finally { t.now = was }
})
for (const m of ['ID', 'MY'] as const) test(`${m}: the store notes which visits ended in a purchase`, async () => {
  const w = t.w[m], off = m === 'ID' ? 7 : 8, was = t.now, base = Math.ceil(t.now / DAY) * DAY + 27 * DAY + (10 - off) * HOUR, day = iso(base + off * HOUR), slot = (await t.do(m, 'manager', 'slot.save', { location: w.store, service: 'consultation', starts: base, langs: '0', operator: w.who.adviser!.staff, capacity: 8 })).id as string, guest = async (party = 1) => (await t.do(m, 'manager', 'booking.make', { slot, name: 'Guest Name', party })).id as string
  const ids = [await guest(3), await guest(), await guest(), await guest()], note = (n: number, bought?: boolean, who = 'adviser') => t.do(m, who, 'booking.bought', { id: ids[n], ...(bought === undefined ? {} : { bought }) }), sum = async () => { const { total, items } = await t.view(m, 'manager', 'visited', { from: day, to: day }) as Row; assert.deepEqual([items[0].held, items[0].told, items[0].bought], [total.held, total.told, total.bought]); return [total.held, total.told, total.bought] }, seen = async () => ((await t.view(m, 'adviser', 'visits', { day })).bookings as Row[]).filter(b => b.slot === slot).map(b => b.bought)
  try {
    await refuses(note(0, true), 'BOOKING'); t.now = base + HOUR; for (const id of ids.slice(0, 3)) await t.do(m, 'adviser', 'booking.attend', { id }); assert.deepEqual(await sum(), [3, 0, 0]); assert.deepEqual(await seen(), [null, null, null, null])
    await note(0, true); await note(1, false); assert.deepEqual(await sum(), [3, 2, 1], 'a party of three is one visit'); assert.deepEqual((await seen()).map(String).sort(), ['0', '1', 'null', 'null'])
    await note(1, true, 'manager'); assert.deepEqual(await sum(), [3, 2, 2], 'corrected'); await note(1); assert.deepEqual(await sum(), [3, 1, 1], 'taken back'); await refuses(note(3, true), 'BOOKING'); await refuses(note(0, false, 'care'), 'FORBIDDEN'); await refuses(note(0, false, 'finance'), 'FORBIDDEN')
    await t.do(m, 'adviser', 'booking.attend', { id: ids[0], undo: true }); assert.deepEqual(await sum(), [2, 0, 0], 'a visit that was not held does not count')
  } finally { t.now = was }
})
