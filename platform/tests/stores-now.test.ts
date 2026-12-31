// Every store of a lead as it is right now.
import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { open, refuses } from './rig.ts'
import { staff } from '../tools/seed.ts'
import { DAY, localDay } from '../server/core.ts'
import type { Rig } from './rig.ts'
import type { Row } from '../server/core.ts'

const H = 3600000
let t: Rig
before(async () => { t = await open(); await t.db.batch([t.db.q('UPDATE session SET expires=?', t.now + 90 * DAY)]) }); after(async () => { await t.close() })
for (const [m, tz, off] of [['ID', 'Asia/Jakarta', 7], ['MY', 'Asia/Kuala_Lumpur', 8]] as const) test(`${m}: a store shows whether it is open, who is there, what it sold and what stands in its way`, async () => {
  const w = t.w[m], was = t.now, day = localDay(tz, was + DAY), at = (h: number) => { t.now = Date.parse(day) + (h - off) * H }, see = async (who = 'manager') => ((await t.view(m, who, 'storesnow')).items as Row[]).find(r => r.id === w.store)!, id = async (n: string) => (await t.db.one('SELECT id FROM staff WHERE entity=? AND handle=?', w.entity, `${m.toLowerCase()}.${n}`))!.id
  try {
    at(9); let x = await see(); assert.deepEqual([x.clock, x.state, x.sales, x.receipts, x.visitors, x.there, x.planned, x.due, x.stops, x.out], ['09:00', 'unknown', 0, 0, 0, 0, 0, 0, [], []])
    const ask = (who: string, op: string, i: Row) => t.do(m, who, op, i); await ask('manager', 'hours.week', { location: w.store, week: Array(7).fill('10:00-22:00') }); assert.equal((await see()).state, 'before')
    await ask('manager', 'roster.add', { location: w.store, staff: await id('cashier'), day, begins: '10:00', until: '15:00' }); await ask('manager', 'roster.add', { location: w.store, staff: await id('adviser'), day, begins: '14:00', until: '22:00' })
    const a = await ask('manager', 'chore.add', { location: w.store, part: 'open', task: 'Lights' }); await ask('manager', 'chore.add', { location: w.store, part: 'close', task: 'Door' }); await ask('cashier', 'chore.tick', { id: a.id, done: true })
    const lamp = await ask('cashier', 'fault.add', { location: w.store, thing: 'Lamp', wrong: 'Dark', stops: false }), till = await ask('cashier', 'fault.add', { location: w.store, thing: 'Till printer', wrong: 'Silent', stops: true }), bags = await ask('manager', 'supplies.add', { location: w.store, thing: 'Bags' }); await ask('cashier', 'supplies.level', { id: bags.id, level: 'out' })
    at(11); const sale = await t.sale(m, w.sku.S01, 2); await ask('cashier', 'attend.start', { location: w.store }); await ask('cashier', 'door.count', { location: w.store, hour: Math.floor(t.now / H), n: 7 })
    x = await see(); const net = (await t.db.one('SELECT sum(net) n FROM order_line WHERE order_id=?', sale.order ?? sale.id))!.n
    assert.deepEqual([x.state, x.open, x.sales, x.receipts, x.visitors, x.there, x.planned, x.tills, x.due, x.done, x.stops, x.out], ['open', ['10:00', '22:00'], net, 1, 7, 1, 1, 1, 2, 1, ['Till printer'], ['Bags']])
    await ask('manager', 'fault.fixed', { id: till.id }); await ask('manager', 'fault.fixed', { id: lamp.id }); at(14.5); x = await see(); assert.deepEqual([x.planned, x.stops], [2, []]); at(22); assert.equal((await see()).state, 'after')
    // The next day starts empty, also for the visitors, and a day off is a day off.
    await ask('manager', 'hours.day', { location: w.store, day: localDay(tz, t.now + DAY), shut: true }); at(34); x = await see(); assert.deepEqual([x.state, x.sales, x.receipts, x.visitors, x.done, x.there], ['off', 0, 0, 0, 0, 0])
    await refuses(t.view(m, 'cashier', 'storesnow'), 'FORBIDDEN'); await refuses(t.view(m, 'finance', 'storesnow'), 'FORBIDDEN')
  } finally { t.now = was }
})
test('each store goes by its own clock, and a lead sees their own stores only', async () => {
  const w = t.w.ID, was = t.now; w.who.far = await staff(t.env, w.entity, 'id.far', [['manager', w.second!]], t.now)
  try {
    // 23:30 in Jakarta is 00:30 of the next day in Makassar.
    t.now = Date.parse(localDay('UTC', was) + 'T16:30:00Z') + DAY; const all = (await t.view('ID', 'owner', 'storesnow')).items as Row[], of = (id: string) => all.find(r => r.id === id)!; assert.equal(all.length, 2); assert.deepEqual([of(w.store).clock, of(w.second!).clock], ['23:30', '00:30'])
    assert.deepEqual(((await t.view('ID', 'far', 'storesnow')).items as Row[]).map(r => r.id), [w.second]); assert(all.every(r => r.name && !/Gudang/.test(r.name)))
  } finally { t.now = was }
})
