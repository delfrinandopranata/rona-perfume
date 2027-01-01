// Visits on a day on which the store is closed: not offered, not opened, and whoever had booked is named.
import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { open, refuses } from './rig.ts'
import * as pub from '../server/public.ts'
import { DAY, localDay } from '../server/core.ts'
import type { Rig } from './rig.ts'
import type { Row } from '../server/core.ts'

let t: Rig
before(async () => { t = await open() }); after(async () => { await t.close() })
for (const [m, tz, zone] of [['ID', 'Asia/Jakarta', '+07:00'], ['MY', 'Asia/Kuala_Lumpur', '+08:00']] as const) test(`[R101] ${m}: no visits on a day the store is closed`, async () => {
  const w = t.w[m], adviser = (await t.db.one('SELECT id FROM staff WHERE entity=? AND handle=?', w.entity, `${m.toLowerCase()}.adviser`))!.id as string, on = (n: number) => localDay(tz, t.now + n * DAY), at = (n: number, time: string) => Date.parse(`${on(n)}T${time}:00${zone}`)
  const slot = async (n: number, time: string, more: Row = {}) => (await t.do(m, 'manager', 'slot.save', { location: w.store, service: 'consultation', starts: at(n, time), langs: '0,2', operator: adviser, capacity: 3, ...more })).id as string, hours = (op: string, input: Row) => t.do(m, 'manager', 'hours.' + op, { location: w.store, ...input }), see = async () => (await t.view(m, 'manager', 'hours', { at: w.store })).meets as Row[]
  await t.db.batch([t.db.q("UPDATE slot SET state='withdrawn' WHERE entity=?", w.entity)]); const offered = async () => ((await pub.slots(t.env, m, t.now)).items as Row[]).map(s => s.id).sort(), job = async () => ((await t.view(m, 'manager', 'work')).work as Row[]).find(x => x.id === 'host')?.n ?? 0
  const eve = await slot(19, '23:30'), first = await slot(20, '00:00'), noon = await slot(20, '12:00'), last = await slot(20, '23:30'), next = await slot(21, '00:00'), all = [eve, first, noon, last, next].sort(); assert.deepEqual(await offered(), all, 'a store that has not said when it is open')
  const key = (x: string) => (x + m).repeat(20), book = (secret: string, slot?: string) => pub.book(t.env, { secret: key(secret), ...(slot ? { slot, name: 'Example', party: 2 } : {}) }, '1.1.1.1', t.now) as Promise<Row>; assert.equal((await book('a', noon)).shut, false); await book('b', eve); const was = await job()
  // The usual week: a weekday that is closed, and one date that opens all the same.
  const nth = (new Date(on(20)).getUTCDay() + 6) % 7, week = Array.from({ length: 7 }, (_, n) => n === nth ? '' : '10:00-22:00'); await hours('week', { week }); assert.deepEqual(await offered(), [eve, next].sort()); assert.deepEqual(await see(), [], 'only single days are listed')
  await hours('day', { day: on(20), shut: false, begins: '11:00', until: '15:00' }); assert.deepEqual(await offered(), all, 'its own hours go before the week, and hours outside them may be a private visit')
  await hours('week', { week: Array(7).fill('10:00-22:00') }); await hours('day', { day: on(20), shut: true }); assert.deepEqual(await offered(), [eve, next].sort())
  await refuses(book('c', first), 'SLOT'); await refuses(pub.rebook(t.env, { secret: key('b'), slot: last }, '1.1.1.1', t.now), 'SLOT')
  // Whoever booked before keeps the visit, and is told.
  const mine = await book('a'); assert.deepEqual([mine.state, mine.shut], ['confirmed', true]); assert.equal((await book('b')).shut, false); assert.equal(await job(), was + 1)
  const shown = ((await t.view(m, 'manager', 'visits', { day: on(20) })).slots as Row[]).filter(s => all.includes(s.id)).sort((a, b) => a.starts - b.starts); assert.deepEqual(shown.filter(s => s.shut).map(s => s.id), [first, noon, last])
  const web = await t.web(m, [{ sku: w.sku.S01, qty: 1 }]); await t.pay(m, web.o.id, web.q.total); await t.db.batch([t.db.q("UPDATE orders SET gift=json_set(COALESCE(gift,'{}'),'$.coming',?) WHERE id=?", on(20), web.o.id)])
  assert.deepEqual(await see(), [{ day: on(20), guests: 2, orders: 1 }])
  // No new time on that day, nor one moved there. Somebody else may still take over the one that is booked.
  await refuses(slot(20, '10:00'), 'STORE_SHUT'); await refuses(slot(20, '10:00', { id: next }), 'STORE_SHUT'); await slot(20, '12:00', { id: noon, capacity: 2 })
  const load = await t.do(m, 'manager', 'slot.load', { location: w.store, service: 'consultation', starts: [19, 20, 21].map(n => at(n, '15:00')), minutes: 60, langs: '0', operator: adviser, capacity: 1 }); assert.deepEqual([load.set, load.left], [2, 1])
  await pub.rebook(t.env, { secret: key('a'), slot: next }, '1.1.1.1', t.now); assert.equal(await job(), was); assert.equal((await see())[0].guests, 0)
  await hours('drop', { day: on(20) }); assert((await offered()).includes(first)); assert.deepEqual(await see(), [])
})
