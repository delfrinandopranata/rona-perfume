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
