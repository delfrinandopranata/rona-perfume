// What a closed store leaves on the work list and in the work plan.
import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { open } from './rig.ts'
import { staff } from '../tools/seed.ts'
import { DAY, localDay } from '../server/core.ts'
import type { Rig } from './rig.ts'
import type { Row } from '../server/core.ts'

let t: Rig
before(async () => { t = await open() }); after(async () => { await t.close() })
const jobs = ['fault', 'supplies', 'errand', 'putright', 'swap', 'unstopped', 'dayoff']
for (const m of ['ID', 'MY'] as const) test(`[R026] ${m}: nobody is asked to finish what was open in a store that closed, until it opens again`, async () => {
  const w = t.w[m], tz = m === 'ID' ? 'Asia/Jakarta' : 'Asia/Kuala_Lumpur', on = (n: number) => localDay(tz, t.now + n * DAY), o = (op: string, i: Row) => t.do(m, 'owner', op, i), at = (await o('location.save', { name: 'Example place', kind: 'store', tz })).id as string
  for (const who of ['one', 'two']) w.who[who] = await staff(t.env, w.entity, `${m.toLowerCase()}.${who}`, [['cashier', at]], t.now)
  const work = async () => { const all = (await t.view(m, 'owner', 'work')).work as Row[]; return Object.fromEntries(jobs.map(j => [j, all.find(x => x.id === j)?.n ?? 0])) }, was = await work(), more = async () => { const now = await work(); return jobs.filter(j => now[j] > was[j]) }
  await o('fault.add', { location: at, thing: 'Example lamp', wrong: 'Does not light', stops: false }); const thing = (await o('supplies.add', { location: at, thing: 'Example bags' })).id as string ?? (await t.db.one('SELECT id FROM store_supply WHERE location=?', at))!.id; await o('supplies.level', { id: thing, level: 'out' }); await o('errand.add', { location: at, task: 'Example task', due: on(0) })
  await t.db.batch([t.db.q("INSERT INTO check_poor(entity,location,id,point,note,at,times) VALUES(?,?,'cp_x','Example point','Dusty',?,1)", w.entity, at, t.now), t.db.q("INSERT INTO attendance(id,entity,location,staff,day,came) VALUES(?,?,?,?,?,?)", 'at_' + m, w.entity, at, w.who.one!.staff, on(-1), t.now - DAY)])
  const plan = async (who: string, n: number) => (await o('roster.add', { location: at, staff: w.who[who]!.staff, day: on(n), begins: '09:00', until: '17:00' })).id as string, today = await plan('one', 0), later = await plan('one', 5); await t.do(m, 'one', 'roster.offer', { id: later, offer: true }); await t.do(m, 'two', 'roster.take', { id: later, take: true }); await t.do(m, 'two', 'dayoff.ask', { first: on(20), last: on(20) })
  assert.deepEqual(await more(), jobs)
  await o('location.close', { id: at, reason: 'The lease ends' }); assert.deepEqual(await more(), [])
  assert.deepEqual((await t.db.all('SELECT id FROM roster WHERE location=?', at)).map(r => r.id), [today], 'nobody is planned after the last day'); const here = await o('staff.grants', { id: w.who.one!.staff, grants: ['cashier@' + w.store], reason: 'Moves' }); assert.ok(here)
  await o('roster.add', { location: w.store, staff: w.who.one!.staff, day: on(5), begins: '09:00', until: '17:00' })
  await o('location.open', { id: at, reason: 'New lease' }); assert.deepEqual(await more(), ['fault', 'supplies', 'errand', 'putright', 'unstopped', 'dayoff'])
})
