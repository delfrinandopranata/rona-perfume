// Which scents guests asked for and smelled on store visits, and what the tills of those stores sold.
import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { iso, open } from './rig.ts'
import { staff } from '../tools/seed.ts'
import type { Rig } from './rig.ts'
import type { Row } from '../server/core.ts'
import { DAY } from '../server/core.ts'

let t: Rig
before(async () => { t = await open() }); after(async () => { await t.close() })
const HOUR = 3600000
for (const m of ['ID', 'MY'] as const) test(`${m}: a scent counts once for each visit that was held`, async () => {
  const w = t.w[m], off = m === 'ID' ? 7 : 8, was = t.now, base = Math.ceil(t.now / DAY) * DAY + 18 * DAY + (10 - off) * HOUR, day = iso(base + off * HOUR)
  const see = async (who = 'manager', on = day) => (await t.view(m, who, 'visited', { from: on, to: on })).scents as Row, of = async (id: string) => { const r = ((await see()).items as Row[]).find(x => x.id === id); return r && [r.asked, r.tried, r.unmet, r.sold] }
  const slot = (await t.do(m, 'manager', 'slot.save', { location: w.store, service: 'consultation', starts: base, langs: '0', operator: w.who.adviser!.staff, capacity: 5 })).id as string
  const [a, b, c] = (await t.db.all("SELECT DISTINCT scent id FROM sku WHERE entity=? AND kind IN ('bottle','partner') ORDER BY 1 LIMIT 3", w.entity)).map(x => x.id as string) as [string, string, string], guests: string[] = []
  for (let n = 0; n < 4; n++) guests.push((await t.do(m, 'manager', 'booking.make', { slot, name: 'Guest Name' })).id as string)
  const wants = (n: number, l: string[]) => t.db.q('UPDATE booking SET smell=? WHERE id=?', JSON.stringify(l), guests[n]), note = (n: number, l: string[]) => t.db.q('UPDATE booking SET tried=? WHERE id=?', JSON.stringify(l), guests[n])
  await t.db.batch([wants(0, [a, b]), wants(1, [a]), wants(2, [a]), wants(3, [a])])
  try {
    assert.deepEqual(await see(), { visits: 0, noted: 0, items: [] }, 'nothing has begun'); t.now = base + 2 * HOUR; assert.equal((await see()).visits, 0, 'nobody is marked as come')
    for (const n of [0, 1, 2]) await t.do(m, 'adviser', 'booking.attend', { id: guests[n] }); await t.do(m, 'adviser', 'booking.missed', { id: guests[3] }); await t.db.batch([note(0, [a, c]), note(1, [a])])
    const x = await see(); assert.deepEqual([x.visits, x.noted], [3, 2]); assert.deepEqual(await of(a), [3, 2, 0, 0], 'the third adviser noted nothing, so nothing is known'); assert.deepEqual(await of(b), [1, 0, 1, 0]); assert.deepEqual(await of(c), [0, 1, 0, 0]); assert.equal(x.items[0].id, a); assert(x.items[0].name && x.items[0].house); assert(!JSON.stringify(x).includes('Guest Name'))
    // Bottles from the till of this store and day only.
    const sku = (await t.db.one("SELECT id FROM sku WHERE scent=? AND entity=? AND kind IN ('bottle','partner') LIMIT 1", a, w.entity))!.id, sale = (id: string, origin: string, place: string, on: string) => [t.db.q("INSERT INTO orders(id,entity,number,channel,origin,location,fulfil,day,currency,total,state,pay,person,at) VALUES(?,?,?,?,?,?,'counter',?,?,0,'done','paid','test',?)", id, w.entity, id, origin, origin, place, on, m === 'ID' ? 'IDR' : 'MYR', t.now), t.db.q("INSERT INTO order_line(id,entity,order_id,sku,qty,fulfilled,unit,net,snapshot) VALUES(?,?,?,?,2,2,0,0,'{}')", 'l' + id, w.entity, id, sku)]
    await t.db.batch([...sale('or_cf1' + m, 'pos', w.store, day), ...sale('or_cf2' + m, 'web', w.store, day), ...sale('or_cf3' + m, 'pos', w.warehouse, day), ...sale('or_cf4' + m, 'pos', w.store, iso(base + off * HOUR - DAY))]); assert.deepEqual(await of(a), [3, 2, 0, 2]); assert.equal((await see('manager', iso(base + off * HOUR + DAY))).visits, 0)
    if (w.second) { w.who.near = await staff(t.env, w.entity, 'id.near', [['manager', w.second]], t.now); assert.equal((await see('near')).visits, 0, 'another store') }
  } finally { t.now = was }
})
