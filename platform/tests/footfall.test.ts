// People who walk into a store, and how many of them buy.
import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { open, refuses } from './rig.ts'
import { staff } from '../tools/seed.ts'
import { DAY } from '../server/core.ts'
import type { Rig } from './rig.ts'
import type { Row } from '../server/core.ts'

let t: Rig
before(async () => { t = await open() }); after(async () => { await t.close() })
const HOUR = 3600000
for (const m of ['ID', 'MY'] as const) test(`${m}: visitors and receipts meet in the hour in which both were counted`, async () => {
  const w = t.w[m], was = t.now, off = m === 'ID' ? 7 : 8, see = (who = 'manager', at = w.store) => t.view(m, who, 'footfall', { at }), count = (n: number, who = 'cashier', hour = Math.floor(t.now / HOUR), location = w.store) => t.do(m, who, 'door.count', { location, hour, n })
  // Noon on the store's clock, so an hour more or less stays on the same day.
  const noon = Math.floor((was + off * HOUR) / DAY) * DAY + (12 - off) * HOUR + 60000, day = new Date(noon + off * HOUR).toISOString().slice(0, 10), to = async (at: number) => { t.now = at; await t.db.batch([t.db.q('UPDATE session SET expires=?', at + 90 * DAY)]) }
  try {
    await to(noon); assert.deepEqual((await see()).days, []); await count(3); await count(2, 'adviser'); await count(-1)
    let x = await see('cashier'); assert.deepEqual((x.hours as Row[]).map(h => h.n), [4]); assert.equal(x.days, undefined, 'only those who lead the store see who bought'); assert.equal(x.clock, undefined)
    await t.sale(m, w.sku.S01); x = await see(); assert.deepEqual(x.days, [{ day, visitors: 4, receipts: 1 }]); assert.deepEqual(x.clock, [{ hour: 12, visitors: 4, receipts: 1 }])
    // A sale in an hour without a count stays out.
    await to(noon + HOUR); await t.sale(m, w.sku.S01); assert.deepEqual((await see()).days, [{ day, visitors: 4, receipts: 1 }]); await count(5); assert.deepEqual((await see()).days, [{ day, visitors: 9, receipts: 2 }]); assert.deepEqual(((await see()).clock as Row[]).map(h => h.hour), [12, 13])
    const hour = Math.floor(t.now / HOUR); await refuses(count(-6), 'DOOR_LOW'); await refuses(count(0), 'INPUT'); await refuses(count(1000), 'INPUT'); await refuses(count(1, 'cashier', hour + 1), 'DOOR_HOUR'); await refuses(count(1, 'cashier', hour - 48), 'DOOR_HOUR'); await refuses(count(1, 'finance'), 'FORBIDDEN'); await refuses(count(1, 'owner', hour, t.w[m === 'ID' ? 'MY' : 'ID'].store), 'LOCATION')
    await refuses(count(-1, 'cashier', hour - 5), 'DOOR_LOW'); assert.deepEqual((await see()).days, [{ day, visitors: 9, receipts: 2 }])
    // A device that was offline brings its taps the day after. Today starts at nought.
    await to(noon + DAY); await count(2, 'cashier', hour); x = await see(); assert.deepEqual(x.hours, []); assert.deepEqual(x.days, [{ day, visitors: 11, receipts: 2 }])
    await to(noon + 29 * DAY); assert.deepEqual((await see()).days, [], 'four weeks are over'); await refuses(see('finance'), 'FORBIDDEN'); await refuses(see('manager', t.w[m === 'ID' ? 'MY' : 'ID'].store), 'LOCATION')
  } finally { t.now = was }
})
test('nobody counts for a store they do not work in, or for a warehouse', async () => {
  const w = t.w.ID; w.who.away = await staff(t.env, w.entity, 'id.away', [['cashier', w.second!]], t.now); const hour = Math.floor(t.now / HOUR)
  assert.deepEqual(((await t.view('ID', 'away', 'footfall', {})).places as Row[]).map(l => l.id), [w.second]); await refuses(t.do('ID', 'away', 'door.count', { location: w.store, hour, n: 1 }), 'LOCATION'); await refuses(t.view('ID', 'away', 'footfall', { at: w.store }), 'LOCATION')
  const house = (await t.db.one("SELECT id FROM location WHERE entity=? AND kind='warehouse'", w.entity))!.id; await refuses(t.do('ID', 'owner', 'door.count', { location: house, hour, n: 1 }), 'DOOR_STORE')
})
