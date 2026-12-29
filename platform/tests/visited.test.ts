// How store visits went: places offered, guests who came, stayed away or cancelled, and places left empty.
import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { iso, open, refuses } from './rig.ts'
import { staff } from '../tools/seed.ts'
import type { Rig } from './rig.ts'
import type { Row } from '../server/core.ts'
import { DAY } from '../server/core.ts'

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
