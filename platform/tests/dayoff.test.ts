// Days off in the work plan.
import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { open, refuses } from './rig.ts'
import { staff } from '../tools/seed.ts'
import { DAY, localDay } from '../server/core.ts'
import type { Rig } from './rig.ts'
import type { Row } from '../server/core.ts'

let t: Rig
before(async () => { t = await open() }); after(async () => { await t.close() })
const job = async (m: 'ID' | 'MY', who: string) => { const x = ((await t.view(m, who, 'work')).work as Row[]).find(x => x.id === 'dayoff'); return x && [x.n, x.late] }
for (const m of ['ID', 'MY'] as const) test(`${m}: somebody asks for days off, a manager answers, and the plan keeps to it`, async () => {
  const w = t.w[m], was = t.now, tz = m === 'ID' ? 'Asia/Jakarta' : 'Asia/Kuala_Lumpur', on = (n: number) => localDay(tz, was + n * DAY), see = (who: string, week = on(20)) => t.view(m, who, 'roster', { at: w.store, week }), ask = (a: number, b: number, who = 'cashier') => t.do(m, who, 'dayoff.ask', { first: on(a), last: on(b) }), answer = (id: string, grant = true, who = 'manager') => t.do(m, who, 'dayoff.answer', { id, grant })
  const cashier = (await t.db.one('SELECT id FROM staff WHERE entity=? AND handle=?', w.entity, `${m.toLowerCase()}.cashier`))!.id, add = (n: number) => t.do(m, 'manager', 'roster.add', { location: w.store, staff: cashier, day: on(n), begins: '09:00', until: '17:00' })
  assert.equal(await job(m, 'manager'), undefined); const a = await ask(20, 22); await refuses(ask(22, 24), 'OFF_TWICE'); assert.deepEqual(await job(m, 'manager'), [1, 0]); assert.deepEqual(await job(m, 'owner'), [1, 0]); assert.equal(await job(m, 'cashier'), undefined)
  let x = await see('cashier'); assert.deepEqual((x.off as Row[]).map(r => [r.first, r.last, r.state]), [[on(20), on(22), 'pending']]); assert.deepEqual([x.asks, x.away], [[], []]); x = await see('adviser'); assert.deepEqual([x.off, x.asks, x.away], [[], [], []], 'colleagues do not see them')
  // Planned hours go first, so the plan and the answer agree.
  const shift = await add(21); assert.equal(((await see('manager')).asks as Row[])[0].planned, 1); await refuses(answer(a.id), 'OFF_PLANNED'); await t.do(m, 'manager', 'roster.drop', { id: shift.id }); await refuses(answer(a.id, true, 'cashier'), 'FORBIDDEN'); await answer(a.id); await refuses(answer(a.id, false), 'OFF_GONE')
  await refuses(add(20), 'ROSTER_OFF'); await refuses(add(22), 'ROSTER_OFF'); await add(23); x = await see('manager'); assert.deepEqual(x.asks, []); assert.equal((x.away as Row[]).length, 1); assert.equal(((await see('cashier')).off as Row[])[0].state, 'approved'); assert.equal(await job(m, 'manager'), undefined)
  // Copying a week leaves days off out.
  await add(13); await refuses(t.do(m, 'manager', 'roster.copy', { location: w.store, week: on(20) }), 'ROSTER_NOTHING')
  // A no leaves the days free to ask for again. A manager's own request waits for somebody else.
  const b = await ask(40, 40); await answer(b.id, false); await ask(40, 40); const own = await ask(50, 50, 'manager'); await refuses(answer(own.id), 'OFF_OWN'); assert.deepEqual(await job(m, 'manager'), [1, 0]); assert.deepEqual(await job(m, 'owner'), [2, 0]); await answer(own.id, true, 'owner')
  await refuses(t.do(m, 'adviser', 'dayoff.drop', { id: a.id }), 'OFF_GONE'); await t.do(m, 'cashier', 'dayoff.drop', { id: a.id }); await add(20)
  await refuses(ask(-1, 2), 'OFF_DAY'); await refuses(ask(366, 366), 'OFF_DAY'); await refuses(ask(5, 4), 'OFF_SPAN'); await refuses(ask(5, 66), 'OFF_SPAN'); await refuses(ask(5, 6, 'finance'), 'FORBIDDEN')
  await refuses(t.do(m === 'ID' ? 'MY' : 'ID', 'owner', 'dayoff.answer', { id: own.id, grant: true }), 'OFF_GONE')
  const near = await ask(3, 3, 'adviser'); assert.deepEqual(await job(m, 'owner'), [2, 1]); await answer(near.id)
  try { t.now = was + 5 * DAY; await t.db.batch([t.db.q('UPDATE session SET expires=?', t.now + 90 * DAY)]); await refuses(t.do(m, 'adviser', 'dayoff.drop', { id: near.id }), 'OFF_OVER'); assert.deepEqual((await see('adviser')).off, []) } finally { t.now = was }
})
test('a manager hears only of people in their own stores', async () => {
  const w = t.w.ID; w.who.lead = await staff(t.env, w.entity, 'id.lead', [['manager', w.second!]], t.now); w.who.pair = await staff(t.env, w.entity, 'id.pair', [['cashier', w.store], ['adviser', w.second!]], t.now); const day = localDay('Asia/Jakarta', t.now + 70 * DAY), was = await job('ID', 'lead'); assert.equal(was, undefined)
  const a = await t.do('ID', 'adviser', 'dayoff.ask', { first: day, last: day }); assert.equal(await job('ID', 'lead'), undefined); assert.deepEqual((await t.view('ID', 'lead', 'roster', {})).asks, []); await refuses(t.do('ID', 'lead', 'dayoff.answer', { id: a.id, grant: true }), 'LOCATION')
  const b = await t.do('ID', 'pair', 'dayoff.ask', { first: day, last: day }); assert.deepEqual(await job('ID', 'lead'), [1, 0], 'counted once, also with two stores'); await t.do('ID', 'lead', 'dayoff.answer', { id: b.id, grant: true })
})
