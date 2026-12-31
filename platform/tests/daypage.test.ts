// One day of one store on a page.
import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { open, refuses } from './rig.ts'
import { DAY, localDay } from '../server/core.ts'
import type { Rig } from './rig.ts'
import type { Row } from '../server/core.ts'

const H = 3600000
let t: Rig
before(async () => { t = await open(); await t.db.batch([t.db.q('UPDATE session SET expires=?', t.now + 200 * DAY)]) }); after(async () => { await t.close() })
for (const [m, tz, off] of [['ID', 'Asia/Jakarta', 7], ['MY', 'Asia/Kuala_Lumpur', 8]] as const) test(`${m}: the day of a store holds its sales, visitors, hours, tills, tasks and faults`, async () => {
  const w = t.w[m], was = t.now, other = t.w[m === 'ID' ? 'MY' : 'ID'].store, see = (day = '', who = 'manager', at = w.store) => t.view(m, who, 'daypage', { at, day }), id = async (who: string) => (await t.db.one('SELECT id FROM staff WHERE entity=? AND handle=?', w.entity, `${m.toLowerCase()}.${who}`))!.id as string
  // Tomorrow at half past seven in the morning in the store: another day in UTC than its noon.
  const early = Math.floor((was + off * H) / DAY + 1) * DAY + (7 - off) * H + 1800000, day = localDay(tz, early), cashier = await id('cashier'), adviser = await id('adviser'), net = async (from: number, to: number) => (await t.db.one("SELECT sum(l.net) n FROM order_line l JOIN orders o ON o.id=l.order_id WHERE o.entity=? AND o.location=? AND o.origin='pos' AND o.at>=? AND o.at<?", w.entity, w.store, from, to))!.n as number
  try {
    t.now = early; let x = await see(); assert.equal(x.day, day); assert.deepEqual(x.sold, { receipts: 0, units: 0, sales: 0 }); assert.equal(x.tasks, null); assert.deepEqual([x.best, x.shifts, x.asked, x.visitors, x.minutes], [[], [], [], 0, 0])
    const sale = await t.sale(m, w.sku.S01); await t.sale(m, w.sku.S01, 2); await t.do(m, 'cashier', 'door.count', { location: w.store, hour: Math.floor(early / H), n: 9 })
    const done = await t.do(m, 'manager', 'chore.add', { location: w.store, part: 'open', task: 'Lights on' }), left = await t.do(m, 'manager', 'chore.add', { location: w.store, part: 'close', task: 'Lock the door' }); await t.do(m, 'cashier', 'chore.tick', { id: done.id, done: true })
    const broken = await t.do(m, 'cashier', 'fault.add', { location: w.store, thing: 'Card reader', wrong: 'No light', stops: true }); await t.do(m, 'cashier', 'wish.add', { location: w.store, thing: 'Rain on stone' }); const paper = await t.do(m, 'manager', 'supplies.add', { location: w.store, thing: 'Ribbon' }); await t.do(m, 'cashier', 'supplies.level', { id: paper.id, level: 'low' })
    x = await see(); assert.deepEqual(x.sold, { receipts: 2, units: 3, sales: await net(early, early + H) }); assert.deepEqual((x.best as Row[]).map(b => [b.id, b.units, b.sales]), [[w.sku.S01, 3, x.sold.sales]]); assert(x.best[0].name); assert.equal(x.visitors, 9)
    // Nobody learns from the page what should be in an open drawer.
    assert.deepEqual((x.shifts as Row[]).map(s => [s.id, s.state, s.diff]), [[sale.shift, 'open', null]]); assert.equal(x.shifts[0].expected, undefined)
    assert.deepEqual(x.tasks, { due: 2, left: [{ id: left.id, part: 'close', task: 'Lock the door' }] }); assert.deepEqual(x.faults, [{ id: broken.id, thing: 'Card reader', wrong: 'No light', stops: 1, fixed: false }]); assert.deepEqual((x.asked as Row[]).map(a => [a.thing, a.n]), [['Rain on stone', 1]]); assert.deepEqual((x.short as Row[]).map(s => [s.thing, s.level]), [['Ribbon', 'low']])
    // Hours count once somebody has stopped. Somebody in the plan who recorded nothing is a number without a name.
    await t.do(m, 'manager', 'roster.add', { location: w.store, staff: adviser, day, begins: '10:00', until: '18:00' }); const { id: work } = await t.do(m, 'cashier', 'attend.start', { location: w.store }); x = await see(); assert.deepEqual([x.people, x.minutes, x.running, x.missing], [1, 0, 1, 1]); t.now = early + 5 * H; await t.do(m, 'cashier', 'attend.stop', { id: work }); x = await see(); assert.deepEqual([x.people, x.minutes, x.running, x.missing], [1, 300, 0, 1]); assert(!JSON.stringify(x).includes(adviser)); assert(!JSON.stringify(x).includes(cashier))
    // The day after: the repair counts from then on, and the day before stays as it was.
    t.now = early + DAY; await t.do(m, 'manager', 'fault.fixed', { id: broken.id }); x = await see(day); assert.equal(x.faults[0].fixed, false); assert.deepEqual(x.short, [], 'how much ribbon there is says nothing about yesterday'); assert.equal(x.sold.receipts, 2); x = await see(); assert.equal(x.day, localDay(tz, t.now)); assert.equal(x.faults[0].fixed, true); assert.equal(x.sold.receipts, 0); assert.equal(x.visitors, 0)
    t.now = early + 7 * DAY; x = await see(); assert.equal(x.before.receipts, 2); assert.equal(x.before.units, 3); assert.deepEqual(x.faults, [])
    t.now = early + 20 * DAY; assert.equal((await see(day)).tasks, null, 'ticks are kept for two weeks'); assert.equal((await see(day)).sold.receipts, 2)
    // A day that can't be read is today: one to come, one too old, no day at all.
    const today = localDay(tz, t.now); for (const d of [localDay(tz, t.now + DAY), '2020-01-01', '2026-99-99', 'x']) assert.equal((await see(d)).day, today)
    await refuses(see('', 'cashier'), 'FORBIDDEN'); await refuses(see('', 'finance'), 'FORBIDDEN'); await refuses(see('', 'manager', other), 'LOCATION'); assert.equal((await see(day, 'owner')).sold.receipts, 2)
  } finally { t.now = was }
})
test('what a till paid back stands on the day of its shift, and a closed till shows its difference', async () => {
  const w = t.w.ID, sale = await t.sale('ID', w.sku.S01), tender = (await t.db.one('SELECT id,amount FROM tender WHERE shift=? ORDER BY at DESC LIMIT 1', sale.shift))!, day = (await t.db.one('SELECT day FROM shift WHERE id=?', sale.shift))!.day as string; t.now += 2 * DAY
  await t.db.batch([t.db.q("INSERT INTO refund(id,entity,order_id,tender,amount,state,reason,shift,day,at) SELECT 'rf_test',entity,order_id,id,1000,'confirmed','test',shift,day,? FROM tender WHERE id=?", t.now, tender.id)])
  assert.equal((await t.view('ID', 'manager', 'daypage', { at: w.store, day })).back, 1000); await t.do('ID', 'cashier', 'shift.close', { shift: sale.shift, counted: 5 })
  const s = ((await t.view('ID', 'manager', 'daypage', { at: w.store, day })).shifts as Row[]).find(s => s.id === sale.shift)!, row = (await t.db.one('SELECT counted,expected FROM shift WHERE id=?', sale.shift))!; assert.equal(s.diff, row.counted - row.expected)
})
