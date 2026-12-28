// Store visits from the schedule to the end: an adviser who leaves, a guest who moves or stays away, and refills that wait.
import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { open } from './rig.ts'
import type { Rig } from './rig.ts'
import type { Role } from '../server/bus.ts'
import { DAY } from '../server/core.ts'
import type { Row } from '../server/core.ts'
import * as pub from '../server/public.ts'
import { staff } from '../tools/seed.ts'

let t: Rig
before(async () => { t = await open() }); after(async () => { await t.close() })
type M = 'ID' | 'MY'
const markets: M[] = ['ID', 'MY'], HOUR = 3600000, code = (e: Promise<unknown>) => e.then(() => 'done', (x: Row) => String(x.code))
const hire = async (m: M, who: string, grants: [Role, string?][]) => t.w[m].who[who] = await staff(t.env, t.w[m].entity, `${m.toLowerCase()}.${who}`, grants, t.now)
const work = async (m: M, who: string, id: string) => ((await t.view(m, who, 'work')).work as Row[]).find(x => x.id === id)
const body = (m: M, starts: number, more: Row = {}) => ({ location: t.w[m].store, service: 'consultation', starts, langs: '0', operator: t.w[m].who.adviser!.staff, capacity: 1, ...more })
const slot = async (m: M, starts: number, more: Row = {}) => (await t.do(m, 'manager', 'slot.save', body(m, starts, more))).id as string
const book = async (m: M, s: string, name = 'Guest') => (await t.do(m, 'manager', 'booking.make', { slot: s, name })).id as string
const taken = async (s: string) => (await t.db.one("SELECT booked,(SELECT count(*) FROM booking b WHERE b.slot=slot.id AND b.state<>'cancelled') held FROM slot WHERE id=?", s))!

test('R101 a visit whose adviser left asks for a new one, on the screen and on the start page', async () => {
  for (const m of markets) {
    const w = t.w[m], who = await hire(m, 'host', [['adviser', w.store]]), id = await slot(m, t.now + 2 * DAY, { operator: who.staff }), seen = async () => ((await t.view(m, 'manager', 'visits')).slots as Row[]).find(s => s.id === id)!
    assert.equal((await seen()).unheld, 0); assert.equal((await seen()).host, who.name); assert.equal(await work(m, 'manager', 'host'), undefined)
    await t.do(m, 'owner', 'staff.grants', { id: who.staff, grants: ['adviser@' + w.warehouse], reason: 'Moved' }); assert.equal((await seen()).unheld, 1, 'works somewhere else now')
    await t.do(m, 'owner', 'staff.suspend', { id: who.staff, reason: 'Left' }); assert.equal((await seen()).unheld, 1); assert.deepEqual([(await work(m, 'manager', 'host'))!.n, (await work(m, 'manager', 'host'))!.late], [1, 0])
    await book(m, id); t.now += DAY + HOUR; assert.equal((await work(m, 'manager', 'host'))!.late, 1, 'a guest comes within a day'); t.now -= DAY + HOUR
    await t.do(m, 'manager', 'slot.save', body(m, t.now + 2 * DAY, { id })); assert.equal((await seen()).unheld, 0); assert.equal(await work(m, 'manager', 'host'), undefined)
    await t.do(m, 'manager', 'slot.drop', { id, booked: 1, reason: 'Done' })
  }
})
test('R101 only somebody who receives visitors in that store can be put on a visit, and once for each hour', async () => {
  for (const m of markets) {
    const w = t.w[m], at = t.now + 4 * DAY + 2 * HOUR, far = await hire(m, 'elsewhere', [['adviser', w.warehouse]])
    for (const operator of [w.who.finance!.staff, far.staff]) { assert.equal(await code(t.do(m, 'manager', 'slot.save', body(m, at, { operator }))), 'OPERATOR'); const { starts, ...rest } = body(m, at, { operator }); assert.equal(await code(t.do(m, 'manager', 'slot.load', { ...rest, starts: [starts], minutes: 60 })), 'OPERATOR') }
    const a = await slot(m, at); assert.equal(await code(slot(m, at)), 'SLOT_TWICE'); await t.do(m, 'manager', 'slot.save', body(m, at, { id: a, capacity: 2 })); const b = await slot(m, at + HOUR); assert.equal(await code(t.do(m, 'manager', 'slot.save', body(m, at, { id: b }))), 'SLOT_TWICE')
    await t.do(m, 'manager', 'slot.drop', { id: a, booked: 0, reason: 'Ill' }); await t.do(m, 'manager', 'slot.save', body(m, at, { id: b }))
    const list = (await t.view(m, 'manager', 'operators')).items as Row[]; assert.deepEqual(list.find(x => x.id === far.staff)!.at, [w.warehouse])
  }
})
test('R101 a guest who stayed away is marked, frees the place, and can still be taken back', async () => {
  for (const m of markets) {
    const was = t.now, s = await slot(m, t.now + HOUR), id = await book(m, s), away = (undo = false) => t.do(m, 'adviser', 'booking.missed', { id, undo })
    try {
      assert.equal(await code(away()), 'BOOKING', 'the visit has not begun'); t.now += HOUR + 600000; await away(); assert.deepEqual(await taken(s), { booked: 0, held: 0 })
      const seen = async () => ((await t.view(m, 'adviser', 'visits')).bookings as Row[]).find(b => b.id === id)!; assert.equal((await seen()).state, 'missed'); assert.equal(await code(away()), 'BOOKING')
      const next = await book(m, s, 'Walks in'); assert.equal(await code(away(true)), 'SLOT_FULL'); await t.do(m, 'adviser', 'booking.cancel', { id: next, reason: 'Left' }); assert.equal(await code(t.do(m, 'adviser', 'booking.missed', { id: next, undo: true })), 'BOOKING', 'a cancelled visit is not one that was missed')
      await away(true); assert.equal((await seen()).state, 'confirmed'); assert.deepEqual(await taken(s), { booked: 1, held: 1 }); await t.do(m, 'adviser', 'booking.attend', { id })
      assert.equal(await code(t.do(m, 'finance', 'booking.missed', { id })), 'FORBIDDEN')
    } finally { t.now = was }
  }
})
test('R101 a visit without an answer stays on the start page and on its screen for a week', async () => {
  for (const m of markets) {
    const was = t.now, s = await slot(m, t.now + 2 * HOUR), id = await book(m, s), quiet = await slot(m, t.now + 3 * HOUR)
    try {
      const n = async () => (await work(m, 'adviser', 'visit'))?.n ?? 0, shown = async (x: string) => ((await t.view(m, 'adviser', 'visits')).slots as Row[]).some(v => v.id === x)
      t.now += 3 * DAY; assert.equal(await n(), 1); assert(await shown(s)); assert.equal(await shown(quiet), false, 'nobody was expected'); await t.do(m, 'adviser', 'booking.missed', { id }); assert.equal(await n(), 0); assert.equal(await shown(s), false)
      await t.do(m, 'adviser', 'booking.missed', { id, undo: true }); t.now += 5 * DAY; assert.equal(await n(), 0); assert.equal(await shown(s), false)
    } finally { t.now = was; await t.do(m, 'adviser', 'booking.cancel', { id, reason: 'Done' }) }
  }
})
test('R101 a guest moves to another time and keeps the booking and its key', async () => {
  for (const m of markets) {
    const w = t.w[m], a = await slot(m, t.now + 5 * DAY), b = await slot(m, t.now + 5 * DAY + HOUR), secret = (m + 'k').repeat(16), seen = () => pub.book(t.env, { secret }, '1.2.3.4', t.now); await pub.book(t.env, { slot: a, name: 'Web guest', secret }, '1.2.3.4', t.now)
    const id = (await t.db.one('SELECT id FROM booking WHERE slot=?', a))!.id as string, move = (to: string, who = 'care') => t.do(m, who, 'booking.move', { id, slot: to })
    await move(b); assert.deepEqual([await taken(a), await taken(b)], [{ booked: 0, held: 0 }, { booked: 1, held: 1 }]); assert.equal((await seen())!.starts, t.now + 5 * DAY + HOUR); assert.equal((await seen())!.state, 'confirmed')
    assert.equal(await code(move(b)), 'BOOKING_SAME'); const other = await book(m, a, 'Other'); assert.equal(await code(move(a)), 'SLOT_FULL'); await t.do(m, 'manager', 'booking.cancel', { id: other, reason: 'Off' })
    await t.do(m, 'manager', 'slot.drop', { id: a, booked: 0, reason: 'Ill' }); assert.equal(await code(move(a)), 'SLOT'); assert.equal(await code(move(b, 'finance')), 'FORBIDDEN')
    await hire(m, 'afar', [['manager', w.warehouse]]); assert.equal(await code(move(b, 'afar')), 'LOCATION')
    const c = await slot(m, t.now + 6 * DAY), d = await slot(m, t.now + 7 * DAY), x = await Promise.all([code(move(c)), code(move(d, 'manager')), code(pub.unbook(t.env, { secret }))]); assert.equal(x.filter(y => y === 'done').length >= 1, true)
    for (const s of [b, c, d]) { const n = await taken(s); assert.equal(n.booked, n.held, String(x)) }
  }
})
test('R103 a refill that nobody finished waits on the start page', async () => {
  for (const m of markets) {
    const w = t.w[m], lot = w.lot.S01, was = t.now
    const d = await t.do(m, 'adviser', 'doc.save', { kind: 'refill_job', subject: 'fill-' + m, data: { sku: w.sku.S01, bottle_brand: 'own', bottle_ml: 30, condition: 'good', owner_confirmed: true, source_lot: lot, bottle_lot: 'B1', measured_ul: 30000, loss_ul: 0 } })
    assert.deepEqual([(await work(m, 'manager', 'refill'))!.n, (await work(m, 'manager', 'refill'))!.late], [1, 0]); try { t.now += 2 * DAY; assert.equal((await work(m, 'adviser', 'refill'))!.late, 1) } finally { t.now = was }
    await t.do(m, 'adviser', 'doc.move', { id: d.id, rev: 1, to: 'closed', reason: 'The guest took the bottle back' }); assert.equal(await work(m, 'adviser', 'refill'), undefined)
  }
})
