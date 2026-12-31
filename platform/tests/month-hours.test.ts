// Hours worked in a month, for each person and beside the plan.
import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { open, refuses } from './rig.ts'
import { DAY } from '../server/core.ts'
import type { Rig } from './rig.ts'
import type { Row } from '../server/core.ts'

const H = 3600000
let t: Rig
before(async () => { t = await open(); await t.db.batch([t.db.q('UPDATE session SET expires=?', t.now + 500 * DAY)]) }); after(async () => { await t.close() })
for (const [m, off] of [['ID', 7], ['MY', 8]] as const) test(`${m}: a month adds up each person's hours on days that are over`, async () => {
  const w = t.w[m], was = t.now, see = (who = 'manager', ym?: string, at = w.store) => t.view(m, who, 'monthhours', { at, ...(ym ? { ym } : {}) }), id = async (who: string) => (await t.db.one('SELECT id FROM staff WHERE entity=? AND handle=?', w.entity, `${m.toLowerCase()}.${who}`))!.id as string, cashier = await id('cashier'), adviser = await id('adviser')
  // The first of the month after next, half past seven in the morning on the store's clock: in UTC that is still the month before, or its edge.
  const d = new Date(was + off * H), start = Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 2, 1), at = (day: number, hour: number) => start + (day - 1) * DAY + (hour - off) * H, iso = (day: number) => new Date(start + (day - 1) * DAY).toISOString().slice(0, 10), ym = iso(1).slice(0, 7), prior = iso(0).slice(0, 7)
  const add = (staff: string, came: number, left: number) => t.do(m, 'manager', 'attend.add', { location: w.store, staff, came, left }), plan = (staff: string, day: number, begins: string, until: string) => t.do(m, 'manager', 'roster.add', { location: w.store, staff, day: iso(day), begins, until }), of = (x: Row, staff: string) => (x.items as Row[]).find(r => r.staff === staff)
  try {
    t.now = at(1, 7.5); let x = await see(); assert.deepEqual([x.ym, x.to, x.newer], [prior, iso(0), null], 'on the first day the month before is shown'); await refuses(see('manager', ym), 'INPUT')
    for (const [who, day, a, b] of [[cashier, 1, '09:00', '17:00'], [cashier, 2, '09:00', '17:00'], [cashier, 3, '09:00', '17:00'], [adviser, 1, '12:00', '20:30']] as const) await plan(who, day, a, b)
    // It starts at half past seven, so the day of the store and not that of UTC decides the month.
    t.now = at(1, 20); await add(cashier, at(1, 7.5), at(1, 12)); await add(cashier, at(1, 13), at(1, 17)); await add(adviser, at(1, 12), at(1, 18)); t.now = at(2, 8)
    x = await see(); assert.deepEqual([x.ym, x.from, x.to, x.older, x.newer], [ym, iso(1), iso(1), prior, null]); assert.deepEqual(of(x, cashier), { staff: cashier, name: of(x, cashier)!.name, days: 1, minutes: 510, planned: 480, missing: 0, open: 0, fixed: 2 }); assert.deepEqual([of(x, adviser)!.minutes, of(x, adviser)!.planned], [360, 510])
    // A day without a record and a start without a stop are counted, not guessed.
    t.now = at(3, 9); const { id: started } = await t.do(m, 'cashier', 'attend.start', { location: w.store }); assert.deepEqual([of(await see(), cashier)!.planned, of(await see(), cashier)!.missing, of(await see(), cashier)!.open], [960, 1, 0], 'today is not over')
    t.now = at(4, 9); x = await see(); assert.deepEqual([of(x, cashier)!.minutes, of(x, cashier)!.planned, of(x, cashier)!.days, of(x, cashier)!.missing, of(x, cashier)!.open], [510, 1440, 2, 1, 1])
    await t.do(m, 'manager', 'attend.fix', { id: started, came: at(3, 9), left: at(3, 17) }); x = await see(); assert.deepEqual([of(x, cashier)!.minutes, of(x, cashier)!.open, of(x, cashier)!.fixed], [990, 0, 3])
    // Everybody else reads only their own hours, and other stores and roles read none.
    x = await see('cashier'); assert.deepEqual((x.items as Row[]).map(r => r.staff), [cashier]); assert(!JSON.stringify(x).includes(adviser)); await refuses(see('finance'), 'FORBIDDEN'); await refuses(see('manager', ym, t.w[m === 'ID' ? 'MY' : 'ID'].store), 'LOCATION'); assert.equal((await see('owner')).items.length, 2)
    // Later the month is whole, and months whose first days are no longer kept are refused.
    t.now = at(40, 9); x = await see('manager', ym); assert.equal(x.to, new Date(Date.UTC(+ym.slice(0, 4), +ym.slice(5), 0)).toISOString().slice(0, 10)); assert(x.newer); assert.equal(of(x, cashier)!.minutes, 990)
    for (const bad of ['2026-13', '2026-1', 'x', '1999-01', '2999-01']) await refuses(see('manager', bad), 'INPUT')
    t.now = at(366, 9); assert.equal((await see('manager', ym)).older, null, '365 days back is the first day'); t.now = at(367, 9); await refuses(see('manager', ym), 'INPUT')
  } finally { t.now = was }
})
