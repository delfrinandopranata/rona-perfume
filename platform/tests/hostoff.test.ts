// A day off and the visits of that day: nobody books a host who is not there, and guests who did get someone else.
import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { open, refuses } from './rig.ts'
import * as pub from '../server/public.ts'
import { DAY, localDay } from '../server/core.ts'
import type { Rig } from './rig.ts'
import type { Row } from '../server/core.ts'

let t: Rig
before(async () => { t = await open() }); after(async () => { await t.close() })
for (const [m, tz, zone] of [['ID', 'Asia/Jakarta', '+07:00'], ['MY', 'Asia/Kuala_Lumpur', '+08:00']] as const) test(`[R101] ${m}: a host with the day off is not offered to visitors`, async () => {
  const w = t.w[m], id = async (who: string) => (await t.db.one('SELECT id FROM staff WHERE entity=? AND handle=?', w.entity, `${m.toLowerCase()}.${who}`))!.id as string, adviser = await id('adviser'), manager = await id('manager'), on = (n: number) => localDay(tz, t.now + n * DAY), at = (n: number, time: string) => Date.parse(`${on(n)}T${time}:00${zone}`)
  const slot = async (n: number, time: string, operator = adviser, more: Row = {}) => (await t.do(m, 'manager', 'slot.save', { location: w.store, service: 'consultation', starts: at(n, time), langs: '0,2', operator, capacity: 2, ...more })).id as string
  await t.db.batch([t.db.q("UPDATE slot SET state='withdrawn' WHERE entity=?", w.entity)]); const offered = async () => ((await pub.slots(t.env, m, t.now)).items as Row[]).map(s => s.id), job = async () => ((await t.view(m, 'manager', 'work')).work as Row[]).find(x => x.id === 'host')?.n ?? 0
  // The edges of the day off on the store's own clock: the evening before and the morning after stay.
  const eve = await slot(19, '23:30'), first = await slot(20, '00:00'), noon = await slot(20, '12:00'), last = await slot(21, '23:30'), next = await slot(22, '00:00'), other = await slot(20, '12:00', manager); assert.equal((await offered()).length, 6)
  const key = (x: string) => (x + m).repeat(20), book = (secret: string, slot: string) => pub.book(t.env, { secret: key(secret), slot, name: 'Example' }, '1.1.1.1', t.now) as Promise<Row>; await book('a', noon); await book('b', eve); const was = await job()
  const ask = await t.do(m, 'adviser', 'dayoff.ask', { first: on(20), last: on(21) }); assert.equal((await offered()).length, 6, 'only an answer counts')
  await t.do(m, 'manager', 'dayoff.answer', { id: ask.id, grant: true }); assert.deepEqual((await offered()).sort(), [eve, next, other].sort())
  await refuses(book('c', first), 'SLOT'); await refuses(pub.rebook(t.env, { secret: key('b'), slot: last }, '1.1.1.1', t.now), 'SLOT'); assert.equal((await pub.book(t.env, { secret: key('a') }, '1.1.1.1', t.now) as Row).state, 'confirmed', 'whoever booked before keeps the visit')
  // The start page names the one time with a guest. Times without a guest need nobody.
  assert.equal(await job(), was + 1)
  await refuses(slot(21, '10:00'), 'OPERATOR_OFF'); await refuses(slot(20, '12:00', adviser, { id: noon, capacity: 3 }), 'OPERATOR_OFF')
  const load = await t.do(m, 'manager', 'slot.load', { location: w.store, service: 'consultation', starts: [19, 20, 21, 22].map(n => at(n, '15:00')), minutes: 60, langs: '0', operator: adviser, capacity: 1 }); assert.deepEqual([load.set, load.left], [2, 2])
  const stand = await slot(23, '12:00', manager); await t.do(m, 'manager', 'slot.drop', { id: other, booked: 0, reason: 'Same hour' }); await slot(20, '12:00', manager, { id: noon }); assert.equal(await job(), was); assert((await offered()).includes(noon)); assert((await offered()).includes(stand))
  // A day off that is taken back opens the times again.
  await t.do(m, 'adviser', 'dayoff.drop', { id: ask.id }); assert((await offered()).includes(first))
})
