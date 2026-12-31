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
