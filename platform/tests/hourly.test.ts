// What an hour of work sells.
import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { open, refuses } from './rig.ts'
import { DAY, localDay } from '../server/core.ts'
import { monday } from '../server/commands/roster.ts'
import type { Rig } from './rig.ts'
import type { Row } from '../server/core.ts'

const H = 3600000
let t: Rig
before(async () => { t = await open(); await t.db.batch([t.db.q('UPDATE session SET expires=?', t.now + 90 * DAY)]) }); after(async () => { await t.close() })
for (const [m, tz, off] of [['ID', 'Asia/Jakarta', 7], ['MY', 'Asia/Kuala_Lumpur', 8]] as const) test(`${m}: till sales meet the hours worked, on days with complete hours only`, async () => {
  const w = t.w[m], was = t.now, see = (who = 'manager', at = w.store) => t.view(m, who, 'hourly', { at }), id = async (who: string) => (await t.db.one('SELECT id FROM staff WHERE entity=? AND handle=?', w.entity, `${m.toLowerCase()}.${who}`))!.id as string, cashier = await id('cashier'), adviser = await id('adviser')
  // Tomorrow, half past seven in the morning on the store's clock: in UTC that is the evening before, or the edge of it.
  const early = Math.floor((was + off * H) / DAY + 1) * DAY + (7 - off) * H + 1800000, day = localDay(tz, early), wd = (new Date(day).getUTCDay() + 6) % 7, add = (staff: string, came: number, left: number) => t.do(m, 'manager', 'attend.add', { location: w.store, staff, came, left })
  try {
    assert.equal((await see()).days, 0)
    t.now = early; await t.sale(m, w.sku.S01); t.now = early + H; await t.sale(m, w.sku.S01, 2); const total = (await t.db.one("SELECT sum(l.net) n FROM order_line l JOIN orders o ON o.id=l.order_id WHERE o.entity=? AND o.location=? AND o.origin='pos' AND o.at>=?", w.entity, w.store, early))!.n
    t.now = early + 10 * H; await add(cashier, early, early + 4 * H); assert.equal((await see()).days, 0, 'today is not over')
    t.now = early + DAY; let x = await see(); assert.deepEqual(x.weeks, [{ week: monday(day), days: 1, minutes: 240, receipts: 2, sales: total }]); assert.deepEqual(x.weekdays, [{ day: wd, days: 1, minutes: 240, receipts: 2, sales: total }]); assert.equal(x.currency, m === 'ID' ? 'IDR' : 'MYR')
    // A second person counts too, and nobody is named.
    await add(adviser, early + H, early + 3 * H); x = await see(); assert.equal(x.weeks[0].minutes, 360); assert(!JSON.stringify(x).includes(cashier))
    // A start without a stop leaves the day out, until a lead writes the end.
    const { id: open } = await t.do(m, 'cashier', 'attend.start', { location: w.store }); t.now += 17 * H; x = await see(); assert.equal(x.days, 1); assert.equal(x.skipped, 1); await t.do(m, 'manager', 'attend.fix', { id: open, came: early + DAY, left: early + DAY + H }); x = await see(); assert.deepEqual([x.days, x.skipped], [2, 0]); assert.equal((x.weekdays as Row[]).find(r => r.day === (wd + 1) % 7)!.sales, 0, 'a quiet day counts with its hours')
    // Somebody in the plan who recorded nothing leaves it out as well.
    await t.do(m, 'manager', 'roster.add', { location: w.store, staff: adviser, day: localDay(tz, early + 2 * DAY), begins: '10:00', until: '18:00' }); t.now = early + 3 * DAY; await add(cashier, early + 2 * DAY, early + 2 * DAY + H); x = await see(); assert.deepEqual([x.days, x.skipped], [2, 1])
    await refuses(see('cashier'), 'FORBIDDEN'); await refuses(see('finance'), 'FORBIDDEN'); await refuses(see('manager', t.w[m === 'ID' ? 'MY' : 'ID'].store), 'LOCATION'); assert.equal((await see('owner')).days, 2)
    t.now = early + 60 * DAY; assert.equal((await see()).days, 0, 'eight weeks are over')
  } finally { t.now = was }
})
