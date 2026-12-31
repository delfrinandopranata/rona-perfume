// The daily checklist of a store.
import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { open, refuses } from './rig.ts'
import { staff } from '../tools/seed.ts'
import { DAY, localDay } from '../server/core.ts'
import type { Rig } from './rig.ts'
import type { Row } from '../server/core.ts'

let t: Rig
before(async () => { t = await open() }); after(async () => { await t.close() })
for (const m of ['ID', 'MY'] as const) test(`${m}: tasks are ticked off for one day and start empty on the next`, async () => {
  const w = t.w[m], was = t.now, see = (who = 'manager', at = w.store) => t.view(m, who, 'chores', { at }), add = (part: string, task: string, who = 'manager', location = w.store) => t.do(m, who, 'chore.add', { location, part, task }), tick = (id: string, done = true, who = 'cashier') => t.do(m, who, 'chore.tick', { id, done })
  // The clock of the rig moves by whole days here, so everybody signs in again.
  const later = async (n: number) => { t.now = was + n * DAY; await t.db.batch([t.db.q('UPDATE session SET expires=?', t.now + 90 * DAY)]) }
  assert.deepEqual((await see()).items, []); assert.deepEqual((await see()).past, [])
  const lamp = await add('open', '  Switch on the lamps '); t.now++; const till = await add('close', 'Count the till')
  try {
    let x = await see('cashier'); assert.deepEqual((x.items as Row[]).map(i => [i.part, i.task, i.done]), [['open', 'Switch on the lamps', null], ['close', 'Count the till', null]]); assert.equal(x.leading, false)
    await tick(lamp.id); const first = ((await see('cashier')).items as Row[])[0].done; assert.equal(first.at, t.now); assert(first.by)
    await t.do(m, 'manager', 'chore.tick', { id: lamp.id, done: true }); assert.deepEqual(((await see()).items as Row[])[0].done, first, 'the first one stands')
    await tick(till.id); await tick(till.id, false); assert.equal(((await see()).items as Row[])[1].done, null)
    // The next day.
    await later(1); x = await see(); assert((x.items as Row[]).every(i => i.done === null)); assert.deepEqual(x.past, [{ day: localDay(x.tz, was), due: 2, left: [{ part: 'close', task: 'Count the till' }] }]); assert.deepEqual((await see('cashier')).past, [], 'the team sees today only')
    // A task taken off today still counts for yesterday.
    await tick(till.id); await t.do(m, 'manager', 'chore.drop', { id: till.id }); x = await see(); assert.deepEqual((x.items as Row[]).map(i => i.id), [lamp.id]); assert.equal(x.past[0].due, 2)
    for (const go of [() => tick(till.id), () => t.do(m, 'manager', 'chore.drop', { id: till.id })]) await refuses(go(), 'CHORE_GONE')
    await later(2); assert.deepEqual(((await see()).past as Row[]).map(p => [p.due, p.left.length]), [[1, 1], [2, 1]])
    // Two weeks on, the old ticks and tasks are cleared.
    await later(16); await tick(lamp.id); assert.equal((await t.db.one('SELECT count(*) n FROM chore_tick WHERE entity=?', w.entity))!.n, 1); assert.equal((await t.db.one('SELECT count(*) n FROM chore WHERE entity=?', w.entity))!.n, 1); assert.equal((await see()).past.length, 14)
  } finally { t.now = was }
  await refuses(add('open', 'x', 'cashier'), 'FORBIDDEN'); await refuses(add('noon', 'x'), 'INPUT'); await refuses(add('open', ' '), 'INPUT'); await refuses(add('open', 'x'.repeat(161)), 'INPUT'); await refuses(see('finance'), 'FORBIDDEN')
  const other = t.w[m === 'ID' ? 'MY' : 'ID']; await refuses(see('manager', other.store), 'LOCATION'); await refuses(add('open', 'x', 'owner', other.store), 'LOCATION'); await refuses(t.do(m === 'ID' ? 'MY' : 'ID', 'manager', 'chore.tick', { id: lamp.id, done: true }), 'CHORE_GONE')
  for (let n = 1; n < 30; n++) await add('open', 'Task ' + n); await refuses(add('open', 'One more'), 'CHORE_MANY')
})
test('each person sees and ticks the lists of their own stores only', async () => {
  const w = t.w.ID, away = w.second!; for (const [who, role, at] of [['boss', 'manager', away], ['clerk', 'cashier', away], ['near', 'cashier', w.store]] as const) w.who[who] = await staff(t.env, w.entity, 'id.' + who, [[role, at]], t.now)
  const theirs = await t.do('ID', 'boss', 'chore.add', { location: away, part: 'open', task: 'Open the shutters' }), x = await t.view('ID', 'clerk', 'chores', {}); assert.deepEqual((x.places as Row[]).map(l => l.id), [away]); assert.deepEqual((x.items as Row[]).map(i => i.id), [theirs.id])
  await refuses(t.view('ID', 'near', 'chores', { at: away }), 'LOCATION'); await refuses(t.do('ID', 'near', 'chore.tick', { id: theirs.id, done: true }), 'LOCATION'); await refuses(t.do('ID', 'boss', 'chore.add', { location: w.store, part: 'open', task: 'x' }), 'LOCATION')
  await t.do('ID', 'clerk', 'chore.tick', { id: theirs.id, done: true }); assert(((await t.view('ID', 'boss', 'chores', {})).items as Row[])[0].done); await t.do('ID', 'boss', 'chore.drop', { id: theirs.id })
})
test('a task for some days of the week is asked for only then', async () => {
  const w = t.w.MY, was = t.now, tz = 'Asia/Kuala_Lumpur', week = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'], at = (n: number) => week[(new Date(localDay(tz, was + n * DAY)).getUTCDay() + 6) % 7], see = (who = 'manager') => t.view('MY', who, 'chores', { at: w.store }), tick = (id: string) => t.do('MY', 'cashier', 'chore.tick', { id, done: true })
  await t.db.batch([t.db.q('DELETE FROM chore_tick WHERE entity=?', w.entity), t.db.q('DELETE FROM chore WHERE entity=?', w.entity)]); const add = (task: string, weekdays?: string[]) => t.do('MY', 'manager', 'chore.add', { location: w.store, part: 'open', task, weekdays })
  const today = await add('Today', [at(0)]), next = await add('Tomorrow', [at(1), at(1)]), daily = await add('Daily', week); await add('Also daily', []); await refuses(add('x', ['monday']), 'INPUT')
  let x = await see(); assert.deepEqual((x.items as Row[]).map(i => i.task).sort(), ['Also daily', 'Daily', 'Today']); assert.deepEqual((x.others as Row[]).map(i => [i.id, i.days]), [[next.id, String(week.indexOf(at(1)))]]); assert.equal((x.items as Row[]).find(i => i.id === daily.id)!.days, null, 'all seven days are every day'); assert.deepEqual((await see('cashier')).others, [])
  await refuses(tick(next.id), 'CHORE_DAY'); await tick(today.id)
  try { t.now = was + DAY; await t.db.batch([t.db.q('UPDATE session SET expires=?', t.now + 90 * DAY)]); x = await see(); assert((x.items as Row[]).some(i => i.id === next.id)); assert.deepEqual((x.others as Row[]).map(i => i.id), [today.id]); await refuses(tick(today.id), 'CHORE_DAY'); await tick(next.id)
    // Yesterday counts only what was due yesterday.
    assert.deepEqual([x.past[0].due, (x.past[0].left as Row[]).map(l => l.task).sort()], [3, ['Also daily', 'Daily']]) } finally { t.now = was }
})
