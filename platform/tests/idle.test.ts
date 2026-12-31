// Visits that fit the work plan.
import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { open } from './rig.ts'
import { DAY, localDay } from '../server/core.ts'
import type { Rig } from './rig.ts'
import type { Row } from '../server/core.ts'

let t: Rig
before(async () => { t = await open() }); after(async () => { await t.close() })
for (const [m, tz, zone] of [['ID', 'Asia/Jakarta', '+07:00'], ['MY', 'Asia/Kuala_Lumpur', '+08:00']] as const) test(`${m}: a visit time says when its host does not work then`, async () => {
  const w = t.w[m], id = async (who: string) => (await t.db.one('SELECT id FROM staff WHERE entity=? AND handle=?', w.entity, `${m.toLowerCase()}.${who}`))!.id as string, adviser = await id('adviser'), cashier = await id('cashier'), on = (n: number) => localDay(tz, t.now + n * DAY)
  const slot = async (n: number, time: string) => (await t.do(m, 'manager', 'slot.save', { location: w.store, service: 'consultation', starts: Date.parse(`${on(n)}T${time}:00${zone}`), langs: '0,2', operator: adviser, capacity: 2 })).id as string, plan = (staff: string, n: number, begins: string, until: string) => t.do(m, 'manager', 'roster.add', { location: w.store, staff, day: on(n), begins, until })
  const away = async (id: string, who = 'adviser') => ((await t.view(m, who, 'visits')).slots as Row[]).find(s => s.id === id)!.away
  const early = await slot(30, '10:00'), last = await slot(30, '15:30'), late = await slot(30, '16:00'); assert.equal(await away(early), undefined, 'a day without a plan says nothing')
  await plan(cashier, 30, '10:00', '20:00'); assert.equal(await away(early), true); await plan(adviser, 30, '10:00', '16:00'); assert.deepEqual([await away(early), await away(last), await away(late)], [undefined, undefined, true])
  // A day off counts without a plan too. Nobody but the lead reads that it is one.
  const other = await slot(33, '11:00'), ask = await t.do(m, 'adviser', 'dayoff.ask', { first: on(32), last: on(34) }); assert.equal(await away(other), undefined); const asks = async () => ((await t.view(m, 'manager', 'roster', { at: w.store })).asks as Row[]).find(a => a.id === ask.id)
  assert.equal((await asks())!.guests, 0); await t.do(m, 'manager', 'booking.make', { slot: other, name: 'Guest' }); await t.do(m, 'manager', 'booking.make', { slot: other, name: 'Guest two' }); await t.do(m, 'manager', 'booking.make', { slot: early, name: 'Not then' }); const a = (await asks())!; assert.equal(a.guests, 2); assert.equal(a.staff, undefined)
  await t.do(m, 'manager', 'dayoff.answer', { id: ask.id, grant: true }); assert.equal(await away(other, 'care'), true); assert(!JSON.stringify((await t.view(m, 'care', 'visits')).slots).includes('first'))
})
