// People hear of working hours that somebody else gave them or took from them, until they have read it.
import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { open, refuses } from './rig.ts'
import { staff } from '../tools/seed.ts'
import { DAY, localDay } from '../server/core.ts'
import { monday } from '../server/commands/roster.ts'
import type { Rig } from './rig.ts'
import type { Row } from '../server/core.ts'

let t: Rig
before(async () => { t = await open() }); after(async () => { await t.close() })
for (const m of ['ID', 'MY'] as const) test(`${m}: a change of somebody's hours waits on their work list until they have read it`, async () => {
  const w = t.w[m], tz = m === 'ID' ? 'Asia/Jakarta' : 'Asia/Kuala_Lumpur', on = (n: number) => localDay(tz, t.now + n * DAY)
  const who: Record<string, string> = {}; for (const [name, role] of [['one', 'cashier'], ['two', 'adviser'], ['boss', 'manager']] as const) { w.who[name] = await staff(t.env, w.entity, `${m.toLowerCase()}.${name}`, [[role, w.store]], t.now); who[name] = w.who[name]!.staff }
  const plan = async (name: string, n: number, by = 'boss') => (await t.do(m, by, 'roster.add', { location: w.store, staff: who[name], day: on(n), begins: '09:00', until: '17:00' })).id as string, drop = (id: string) => t.do(m, 'boss', 'roster.drop', { id })
  const news = async (name: string) => ((await t.view(m, name, 'roster')).news ?? []) as Row[], told = async (name: string) => (await news(name)).map(r => [r.kind, r.day]), job = async (name: string) => { const x = ((await t.view(m, name, 'work')).work as Row[]).find(x => x.id === 'hoursnew'); return x && [x.n, x.late] }, read = async (name: string, ids?: string[]) => t.do(m, name, 'roster.read', { ids: ids ?? (await news(name)).map(r => r.id) })
  assert.equal(await job('one'), undefined)
  const a = await plan('one', 5), b = await plan('one', 1); assert.deepEqual(await told('one'), [['added', on(1)], ['added', on(5)]]); assert.deepEqual(await job('one'), [2, 1], 'tomorrow is soon'); assert.deepEqual([await told('two'), await job('two'), await job('boss')], [[], undefined, undefined], 'nobody else is asked')
  const first = (await news('one'))[0]; assert.deepEqual([first.begins, first.until, typeof first.place], ['09:00', '17:00', 'string']); await read('two', [first.id]); assert.equal((await news('one')).length, 2, 'only their own'); await read('one'); assert.deepEqual([await told('one'), await job('one')], [[], undefined])
  // Hours that come and go unread are no news.
  await drop(a); assert.deepEqual(await told('one'), [['removed', on(5)]]); await plan('one', 5); assert.deepEqual(await told('one'), []); const c = await plan('one', 6); await drop(c); assert.deepEqual(await told('one'), [])
  // A colleague takes over, and both hear the answer.
  await t.do(m, 'one', 'roster.offer', { id: b, offer: true }); await t.do(m, 'two', 'roster.take', { id: b, take: true }); await t.do(m, 'boss', 'roster.pass', { id: b, taker: who.two, grant: false }); assert.deepEqual([await told('one'), await told('two')], [[], [['refused', on(1)]]]); await read('two')
  await t.do(m, 'two', 'roster.take', { id: b, take: true }); await t.do(m, 'boss', 'roster.pass', { id: b, taker: who.two, grant: true }); assert.deepEqual([await told('one'), await told('two')], [[['removed', on(1)]], [['added', on(1)]]]); await read('one'); await read('two')
  // A person's own plan is no news to them, and a copied week is to the others.
  await plan('boss', 5); assert.deepEqual(await told('boss'), []); await t.do(m, 'boss', 'roster.copy', { location: w.store, week: localDay(tz, Date.parse(monday(on(5))) + 7 * DAY) }); assert.ok((await told('one')).some(([k, d]) => k === 'added' && d === on(12))); assert.deepEqual(await told('boss'), []); await read('one')
  // What is over goes with the next change of the plan.
  await plan('one', 2); const was = t.now; try { t.now = was + 4 * DAY; await t.db.batch([t.db.q('UPDATE session SET expires=?', t.now + 90 * DAY)]); assert.deepEqual(await told('one'), []); await plan('two', 9); assert.equal((await t.db.all('SELECT 1 FROM roster_news WHERE staff=?', who.one)).length, 0) } finally { t.now = was }
  await refuses(t.do(m, 'finance', 'roster.read', { ids: [first.id] }), 'FORBIDDEN')
})
test('people hear that the hours at a store that closes are gone', async () => {
  const m = 'ID', w = t.w[m], at = (await t.do(m, 'owner', 'location.save', { name: 'Example place', kind: 'store', tz: 'Asia/Jakarta' })).id as string; w.who.three = await staff(t.env, w.entity, 'id.three', [['cashier', at]], t.now)
  const day = localDay('Asia/Jakarta', t.now + 5 * DAY); await t.do(m, 'owner', 'roster.add', { location: at, staff: w.who.three!.staff, day, begins: '09:00', until: '17:00' }); await t.db.batch([t.db.q('DELETE FROM roster_news')]); await t.do(m, 'owner', 'location.close', { id: at, reason: 'The lease ends' })
  assert.deepEqual((await t.db.all('SELECT staff,day,kind FROM roster_news')).map(r => [r.staff, r.day, r.kind]), [[w.who.three!.staff, day, 'removed']])
})
for (const m of ['ID', 'MY'] as const) test(`${m}: the answer to a request for days off waits until the person has read it`, async () => {
  const w = t.w[m], tz = m === 'ID' ? 'Asia/Jakarta' : 'Asia/Kuala_Lumpur', on = (n: number) => localDay(tz, t.now + n * DAY); w.who.rests = await staff(t.env, w.entity, `${m.toLowerCase()}.rests`, [['cashier', w.store]], t.now)
  const ask = async (a: number, b: number) => (await t.do(m, 'rests', 'dayoff.ask', { first: on(a), last: on(b) })).id as string, answer = (id: string, grant: boolean) => t.do(m, 'owner', 'dayoff.answer', { id, grant }), news = async () => ((await t.view(m, 'rests', 'roster')).news ?? []) as Row[], job = async (who = 'rests') => { const x = ((await t.view(m, who, 'work')).work as Row[]).find(x => x.id === 'hoursnew'); return x && [x.n, x.late] }
  const a = await ask(20, 22), b = await ask(1, 1); assert.deepEqual([await news(), await job()], [[], undefined]); await answer(a, true); await answer(b, false)
  assert.deepEqual((await news()).map(r => [r.id, r.kind, r.day, r.last]), [[b, 'off_no', on(1), on(1)], [a, 'off_yes', on(20), on(22)]]); assert.deepEqual([await job(), await job('owner')], [[2, 1], undefined])
  await t.do(m, 'cashier', 'roster.read', { ids: [a] }); assert.equal((await news()).length, 2, 'only their own'); await t.do(m, 'rests', 'roster.read', { ids: [b] }); assert.deepEqual((await news()).map(r => r.id), [a]); assert.deepEqual(await job(), [1, 0])
  // Hours and days off are read together, and the answer itself stays in the plan.
  await t.do(m, 'owner', 'roster.add', { location: w.store, staff: w.who.rests!.staff, day: on(5), begins: '09:00', until: '17:00' }); const all = await news(); assert.deepEqual(all.map(r => r.kind), ['added', 'off_yes']); assert.deepEqual(await job(), [2, 0]); await t.do(m, 'rests', 'roster.read', { ids: all.map(r => r.id) }); assert.deepEqual([await news(), await job()], [[], undefined])
  assert.deepEqual(((await t.view(m, 'rests', 'roster')).off as Row[]).map(r => r.state), ['rejected', 'approved'])
})
