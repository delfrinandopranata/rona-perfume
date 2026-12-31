// Checking a store point by point.
import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { open, refuses } from './rig.ts'
import { DAY } from '../server/core.ts'
import type { Rig } from './rig.ts'
import type { Row } from '../server/core.ts'

let t: Rig
before(async () => { t = await open(); await t.db.batch([t.db.q('UPDATE session SET expires=?', t.now + 500 * DAY)]) }); after(async () => { await t.close() })
for (const m of ['ID', 'MY'] as const) test(`${m}: every point is answered, and the next check shows what was wrong`, async () => {
  const w = t.w[m], other = t.w[m === 'ID' ? 'MY' : 'ID'], was = t.now, see = (who = 'manager', at = w.store) => t.view(m, who, 'inspect', { at }), add = (point: string, who = 'owner') => t.do(m, who, 'inspect.add', { point }), save = (marks: Row[], who = 'manager', location = w.store) => t.do(m, who, 'inspect.save', { location, marks }), good = (id: string) => ({ id, fine: true }), poor = (id: string, note?: string) => ({ id, fine: false, ...(note ? { note } : {}) })
  try {
    let x = await see(); assert.deepEqual([x.points, x.past, x.everyone], [[], [], false]); assert.equal((await see('owner')).everyone, true)
    const glass = (await add('Clean display')).id as string; t.now++; const tester = (await add('All testers there')).id as string
    // Every point once, and words where something is wrong.
    await refuses(save([good(glass)]), 'INSPECT_CHANGED'); await refuses(save([good(glass), good(glass)]), 'INSPECT_CHANGED'); await refuses(save([good(glass), good('cp_none')]), 'INSPECT_CHANGED'); await refuses(save([good(glass), poor(tester)]), 'INSPECT_NOTE'); await refuses(save([]), 'INPUT'); assert.deepEqual((await see()).past, [])
    const r = await save([poor(tester, 'Two are empty'), good(glass)]); assert.deepEqual([r.fine, r.of], [1, 2]); x = await see(); assert.deepEqual((x.points as Row[]).map(q => [q.id, q.last]), [[glass, null], [tester, 'Two are empty']]); assert.deepEqual([x.past.length, x.past[0].fine, x.past[0].points, x.past[0].poor], [1, 1, 2, [{ id: tester, point: 'All testers there', note: 'Two are empty' }]])
    // The newest check decides what is shown as the last time, and an old check keeps the words of a point that is gone.
    t.now += DAY; await save([good(glass), good(tester)], 'owner'); x = await see(); assert((x.points as Row[]).every(q => q.last === null)); assert.deepEqual((x.past as Row[]).map(k => k.fine), [2, 1]); await t.do(m, 'owner', 'inspect.drop', { id: tester }); await refuses(t.do(m, 'owner', 'inspect.drop', { id: tester }), 'INSPECT_GONE'); x = await see(); assert.equal(x.points.length, 1); assert.equal(x.past[1].poor[0].point, 'All testers there')
    await refuses(add('x', 'cashier'), 'FORBIDDEN'); for (const go of [() => add('x', 'manager'), () => t.do(m, 'manager', 'inspect.drop', { id: glass })]) await refuses(go(), 'COMPANY_ONLY'); await refuses(t.do(m === 'ID' ? 'MY' : 'ID', 'owner', 'inspect.drop', { id: glass }), 'INSPECT_GONE')
    await refuses(see('cashier'), 'FORBIDDEN'); await refuses(see('manager', other.store), 'LOCATION'); await refuses(save([good(glass)], 'owner', other.store), 'LOCATION'); await refuses(save([good(glass)], 'cashier'), 'FORBIDDEN'); if (w.second) { await refuses(save([good(glass)], 'manager', w.second), 'LOCATION'); assert.deepEqual((await see('owner', w.second)).past, []) }
    // After a year the oldest checks go.
    t.now = was + 366 * DAY; await save([good(glass)]); assert.deepEqual(((await see()).past as Row[]).map(k => k.points), [1, 2]); for (let n = 1; n < 40; n++) await add('Point ' + n); await refuses(add('One more'), 'INSPECT_MANY')
  } finally { t.now = was }
})

for (const m of ['ID', 'MY'] as const) test(`${m}: what a check found is put right by whoever works in the store`, async () => {
  const w = t.w[m], was = t.now, ids: string[] = []; t.now += 400 * DAY; for (const x of Object.values(t.w[m].who) as Row[]) x.stepUp = t.now + DAY
  const list = async (who = 'cashier', at = w.store) => (await t.view(m, who, 'chores', { at })).fix as Row[], right = (point: string, done = true, who = 'cashier', location = w.store) => t.do(m, who, 'inspect.right', { location, point, done }), points = async () => (await t.view(m, 'manager', 'inspect', { at: w.store })).points as Row[], waits = async (who = 'cashier') => ((await t.view(m, who, 'console')).work as Row[]).find(x => x.id === 'putright')
  try {
    for (const q of await points()) await t.do(m, 'owner', 'inspect.drop', { id: q.id }); for (const point of ['Glass', 'Testers', 'Lights']) { ids.push((await t.do(m, 'owner', 'inspect.add', { point })).id as string); t.now++ }
    const [glass, testers, lights] = ids as [string, string, string], save = (...bad: string[]) => t.do(m, 'manager', 'inspect.save', { location: w.store, marks: ids.map(id => ({ id, fine: !bad.includes(id), ...(bad.includes(id) ? { note: 'Wrong ' + id } : {}) })) })
    assert.equal(await waits(), undefined); await save(glass, testers); assert.deepEqual((await list()).map(f => [f.id, f.note, f.times, f.righted]), [[glass, 'Wrong ' + glass, 1, null], [testers, 'Wrong ' + testers, 1, null]]); for (const who of ['cashier', 'adviser', 'manager', 'owner']) { const j = await waits(who); assert.deepEqual([j?.n, j?.late], [2, 0], who) }
    // The first one who says so stands, a wrong tap is taken back, and what is in order is not on the list.
    const at = t.now; await right(glass); t.now += 1000; await right(glass, true, 'manager'); assert.deepEqual((await list()).map(f => [f.id, f.righted]), [[testers, null], [glass, at]]); assert.equal((await waits())?.n, 1); let q = (await points()).find(x => x.id === glass)!; assert.equal(q.right.at, at); assert.equal(q.last, 'Wrong ' + glass)
    await right(glass, false); assert.equal((await waits())?.n, 2); await right(glass); await refuses(right(lights), 'INSPECT_NEWER')
    // After a day it leaves the list of the store. Found again, it counts as the second time, also when it was put right in between.
    t.now += DAY + 1; assert.deepEqual((await list()).map(f => f.id), [testers]); await save(glass, lights); assert.deepEqual((await list()).map(f => [f.id, f.times, f.righted]), [[glass, 2, null], [lights, 1, null]]); { const j = await waits(); assert.deepEqual([j?.n, j?.late], [2, 1]) } q = (await points()).find(x => x.id === testers)!; assert.deepEqual([q.last, q.right, q.times], [null, null, 0]); await refuses(right(testers), 'INSPECT_NEWER')
    await save(); assert.deepEqual(await list(), []); assert.equal(await waits(), undefined); await save(glass); assert.equal((await list())[0]!.times, 1)
    // Each store has its own list.
    await refuses(right(glass, true, 'owner', t.w[m === 'ID' ? 'MY' : 'ID'].store), 'LOCATION'); await refuses(right(glass, true, 'finance'), 'FORBIDDEN'); if (w.second) { assert.deepEqual(await list('owner', w.second), []); await refuses(right(glass, true, 'cashier', w.second), 'LOCATION'); await refuses(right(glass, true, 'owner', w.second), 'INSPECT_NEWER') }
  } finally { t.now = was }
})
