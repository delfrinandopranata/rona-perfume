// Tasks for one day, given to a store or to one person.
import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { open, refuses } from './rig.ts'
import { DAY, localDay } from '../server/core.ts'
import type { Rig } from './rig.ts'
import type { Row } from '../server/core.ts'

let t: Rig
before(async () => { t = await open(); await t.db.batch([t.db.q('UPDATE session SET expires=?', t.now + 90 * DAY)]) }); after(async () => { await t.close() })
for (const m of ['ID', 'MY'] as const) test(`${m}: a task reaches the right people on its day`, async () => {
  const w = t.w[m], was = t.now, tz = m === 'ID' ? 'Asia/Jakarta' : 'Asia/Kuala_Lumpur', on = (n: number) => localDay(tz, t.now + n * DAY), who = async (n: string) => (await t.db.one('SELECT id FROM staff WHERE entity=? AND handle=?', w.entity, `${m.toLowerCase()}.${n}`))!.id as string, add = async (task: string, due: string, staff?: string, by = 'manager', location = w.store) => (await t.do(m, by, 'errand.add', { location, task, due, ...(staff ? { staff } : {}) })).id as string, see = async (by = 'cashier', at = w.store) => t.view(m, by, 'errands', { at }), waits = async (by = 'cashier') => { const j = ((await t.view(m, by, 'console')).work as Row[]).find(x => x.id === 'errand'); return j ? [j.n, j.late] : null }
  // Noon, so that every clock agrees on the day.
  t.now = Math.floor(was / DAY) * DAY + DAY + 5 * 3600000
  try {
    for (const x of Object.values(w.who) as Row[]) x.stepUp = t.now + 90 * DAY
    const cashier = await who('cashier'), adviser = await who('adviser'); assert.equal(await waits(), null); const all = await add('Put up the display', on(0)); t.now++; const own = await add('Call the florist', on(0), adviser), later = await add('Clean the store room', on(2), cashier)
    // Everybody sees the list. The start page holds what is for everybody and one's own, once the day has come.
    let x = await see(); assert.deepEqual((x.items as Row[]).map(r => [r.id, r.own]), [[all, false], [own, false], [later, true]]); assert.deepEqual([x.leading, x.people], [false, []]); assert((await see('manager')).people.some((p: Row) => p.id === cashier)); assert.deepEqual(await waits(), [1, 0]); assert.deepEqual(await waits('adviser'), [2, 0])
    t.now += 2 * DAY; assert.deepEqual(await waits(), [2, 1]); assert.deepEqual(await waits('adviser'), [2, 2])
    // The first one who ticks it stands, and a wrong tap is taken back.
    await t.do(m, 'cashier', 'errand.done', { id: own, done: true }); const at = t.now; t.now += 1000; await t.do(m, 'adviser', 'errand.done', { id: own, done: true }); x = await see(); const it = (x.items as Row[]).find(r => r.id === own)!; assert.equal(it.done_at, at); assert.equal(it.done_name, (await t.db.one('SELECT name FROM staff WHERE id=?', cashier))!.name); assert.deepEqual(await waits('adviser'), [1, 1]); await refuses(t.do(m, 'manager', 'errand.plan', { id: own, due: on(1) }), 'ERRAND_DONE'); await t.do(m, 'adviser', 'errand.done', { id: own, done: false }); assert.deepEqual(await waits('adviser'), [2, 2])
    // Another day and another person.
    await t.do(m, 'manager', 'errand.plan', { id: own, due: on(0), staff: cashier }); assert.deepEqual(await waits('adviser'), [1, 1]); assert.deepEqual(await waits(), [3, 1]); await t.do(m, 'manager', 'errand.plan', { id: own, due: on(0) }); assert.deepEqual(await waits('adviser'), [2, 1])
    // A task of somebody who has left is everybody's.
    await t.db.batch([t.db.q("UPDATE staff SET state='suspended' WHERE id=?", cashier)]); assert.deepEqual(await waits('adviser'), [3, 1]); await refuses(add('x', on(0), cashier), 'ERRAND_STAFF'); await t.db.batch([t.db.q("UPDATE staff SET state='active' WHERE id=?", cashier)])
    await refuses(add('x', on(-1)), 'ERRAND_DAY'); await refuses(add('x', on(61)), 'ERRAND_DAY'); await refuses(add('x', on(0), undefined, 'cashier'), 'FORBIDDEN'); await refuses(t.do(m, 'cashier', 'errand.drop', { id: all }), 'FORBIDDEN'); await refuses(see('finance'), 'FORBIDDEN'); await refuses(t.do(m === 'ID' ? 'MY' : 'ID', 'owner', 'errand.done', { id: all, done: true }), 'ERRAND_GONE'); if (w.second) { await refuses(add('x', on(0), undefined, 'manager', w.second), 'LOCATION'); await refuses(add('x', on(0), cashier, 'owner', w.second), 'ERRAND_STAFF'); const far = await add('Far', on(0), undefined, 'owner', w.second); await refuses(t.do(m, 'cashier', 'errand.done', { id: far, done: true }), 'LOCATION'); await refuses(see('cashier', w.second), 'LOCATION') }
    await t.do(m, 'manager', 'errand.drop', { id: all }); await refuses(t.do(m, 'cashier', 'errand.done', { id: all, done: true }), 'ERRAND_GONE')
    // What is done leaves the page after a week and the records after a month.
    await t.do(m, 'cashier', 'errand.done', { id: later, done: true }); t.now += 7 * DAY + 1; assert(!((await see()).items as Row[]).some(r => r.id === later)); t.now += 24 * DAY; await add('New', on(0)); assert.equal(await t.db.one('SELECT 1 FROM errand WHERE id=?', later), null)
  } finally { t.now = was }
})
