// A task on the daily checklist gets another wording, time or day, and what earlier days asked for stays readable.
import test, { afterEach, beforeEach } from 'node:test'
import assert from 'node:assert/strict'
import { open, refuses } from './rig.ts'
import type { Rig } from './rig.ts'
import { DAY, localDay } from '../server/core.ts'
import type { Row } from '../server/core.ts'

let t: Rig; beforeEach(async () => { t = await open(); await t.db.batch([t.db.q('DELETE FROM chore_tick'), t.db.q('DELETE FROM chore')]) }); afterEach(() => t.close())
type M = 'ID' | 'MY'
const WEEK = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'], tz = { ID: 'Asia/Jakarta', MY: 'Asia/Kuala_Lumpur' }, on = (m: M, n: number) => WEEK[(new Date(localDay(tz[m], t.now + n * DAY)).getUTCDay() + 6) % 7]
const see = (m: M, who = 'manager') => t.view(m, who, 'chores', { at: t.w[m].store }) as Promise<Row>, add = async (m: M, task: string, more: Row = {}) => { t.now += 1000; return (await t.do(m, 'manager', 'chore.add', { location: t.w[m].store, part: 'open', task, ...more })).id as string }
const edit = (m: M, id: string, x: Row, who = 'manager') => t.do(m, who, 'chore.edit', { id, part: 'open', ...x }), tick = (m: M, id: string) => t.do(m, 'cashier', 'chore.tick', { id, done: true })
const later = async (n: number) => { t.now += n * DAY; await t.db.q('UPDATE session SET expires=?', t.now + 90 * DAY).run() }

for (const m of ['ID', 'MY'] as const) test(`${m}: a changed task keeps its place, its guide and today's tick, and yesterday keeps the old words`, async () => {
  const guide = (await t.do(m, 'manager', 'guide.add', { title: 'Lamps', steps: 'How to', location: t.w[m].store })).id, a = await add(m, 'Swich on the lamps', { guide }); await add(m, 'Open the door'); await later(1); await tick(m, a)
  const done = (await see(m)).items[0].done; assert(done); const { id } = await edit(m, a, { task: 'Switch on the lamps' }), x = await see(m)
  assert.deepEqual((x.items as Row[]).map(i => [i.id === id, i.task, !!i.guide]), [[true, 'Switch on the lamps', true], [false, 'Open the door', false]]); assert.deepEqual(x.items[0].done, done); assert.deepEqual((x.past[0].left as Row[]).map(l => l.task), ['Swich on the lamps', 'Open the door']); assert.equal(x.past[0].due, 2)
  await later(1); assert.deepEqual((await see(m)).past.map((p: Row) => [p.due, p.left.length]), [[2, 1], [2, 2]], 'no day counts a task twice'); await refuses(tick(m, a), 'CHORE_GONE'); await refuses(edit(m, a, { task: 'Again' }), 'CHORE_GONE')
})
test('a task moves to closing time or to other days, and a tick goes when it is not due today', async () => {
  const a = await add('ID', 'Count the bags'); await tick('ID', a); const b = (await edit('ID', a, { part: 'close', task: 'Count the bags' })).id; let x = await see('ID'); assert.deepEqual((x.items as Row[]).map(i => [i.part, !!i.done]), [['close', true]])
  const c = (await edit('ID', b, { part: 'close', task: 'Count the bags', weekdays: [on('ID', 1)] })).id; x = await see('ID'); assert.deepEqual([x.items, (x.others as Row[]).map(i => i.id)], [[], [c]]); assert.equal((await t.db.one('SELECT count(*) n FROM chore_tick'))!.n, 0)
  await edit('ID', c, { part: 'close', task: 'Count the bags', weekdays: WEEK }); x = await see('ID'); assert.deepEqual((x.items as Row[]).map(i => [i.days, i.done]), [[null, null]])
})
test('only a lead of the store changes a task, and a full list can still be changed', async () => {
  const a = await add('ID', 'One'); await refuses(edit('ID', a, { task: 'One' }), 'CHORE_SAME_TASK'); await refuses(edit('ID', a, { task: 'x' }, 'cashier'), 'FORBIDDEN'); await refuses(edit('MY', a, { task: 'x' }), 'CHORE_GONE'); await refuses(edit('ID', a, { task: ' ' }), 'INPUT')
  for (let n = 1; n < 30; n++) await add('ID', 'Task ' + n); await edit('ID', a, { task: 'First' }); assert.equal(((await see('ID')).items as Row[])[0].task, 'First')
})
