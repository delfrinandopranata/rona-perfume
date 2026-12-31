// The waiting line of a busy store.
import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { open, refuses } from './rig.ts'
import { DAY } from '../server/core.ts'
import type { Rig } from './rig.ts'
import type { Row } from '../server/core.ts'

const MIN = 60000
let t: Rig
before(async () => { t = await open(); await t.db.batch([t.db.q('UPDATE session SET expires=?', t.now + 90 * DAY)]) }); after(async () => { await t.close() })
for (const m of ['ID', 'MY'] as const) test(`${m}: guests get a number, and whoever is free calls the next one`, async () => {
  const w = t.w[m], was = t.now, join = async (who = 'cashier', location = w.store, want = 'advice', party = 1) => (await t.do(m, who, 'queue.join', { location, want, party })).id as string, move = (id: string, to: string, who = 'cashier') => t.do(m, who, 'queue.move', { id, to }), see = (who = 'cashier', at = w.store) => t.view(m, who, 'queue', { at }), states = async () => ((await see()).items as Row[]).map(r => [r.n, r.state])
  // Noon, so that a few minutes never reach the next day.
  t.now = Math.floor(was / DAY) * DAY + DAY + 5 * 3600000; for (const x of Object.values(w.who) as Row[]) x.stepUp = t.now + 90 * DAY
  try {
    let x = await see(); assert.deepEqual([x.items, x.usual, x.days], [[], null, undefined]); const both = await Promise.all([join(), join('adviser', w.store, 'gift', 3)]); x = await see(); assert.deepEqual((x.items as Row[]).map(r => r.n), [1, 2], 'two devices at once get two numbers')
    const first = (x.items as Row[])[0]!.id, second = both.find(id => id !== first)!; t.now += 6 * MIN; await move(first, 'called'); await refuses(move(first, 'called', 'adviser'), 'QUEUE_MOVED'); x = await see(); assert.equal(x.usual, 6); assert(x.items[0].by); assert.deepEqual(await states(), [[1, 'called'], [2, 'waiting']])
    // Nobody is helped before being called, and a wrong tap brings a guest back with the same number.
    await refuses(move(second, 'served'), 'QUEUE_MOVED'); await move(first, 'served'); await move(first, 'waiting'); x = await see(); assert.deepEqual([x.items[0].state, x.items[0].by, x.items[0].called_at, x.items[0].ended_at, x.usual], ['waiting', null, null, null, null]); t.now += 4 * MIN; await move(first, 'called'); await move(first, 'served'); await move(second, 'left'); await refuses(move(second, 'left'), 'QUEUE_MOVED'); assert.deepEqual(await states(), [[1, 'served'], [2, 'left']]); const third = await join(); assert.deepEqual((await states())[2], [3, 'waiting'])
    const now = ((await t.view(m, 'manager', 'storesnow')).items as Row[]).find(r => r.id === w.store)!; assert.equal(now.waiting, 1)
    // The next day starts at one. Who was never called has left, and only a lead sees the days before.
    t.now += DAY; await refuses(move(third, 'called'), 'QUEUE_GONE'); assert.deepEqual(await states(), []); await join(); assert.deepEqual(await states(), [[1, 'waiting']]); assert.equal((await see()).days, undefined); const [d] = (await see('manager')).days as Row[]; assert.deepEqual([d!.n, d!.gone, d!.wait], [3, 2, 10]); t.now += 28 * DAY; await join(); assert.equal((await see('manager')).days.length, 1); assert.equal((await t.db.one('SELECT count(*) n FROM waiting WHERE entity=?', w.entity))!.n, 2)
    await refuses(join('finance'), 'FORBIDDEN'); await refuses(see('finance'), 'FORBIDDEN'); await refuses(join('cashier', w.store, 'advice', 7), 'INPUT'); await refuses(join('owner', t.w[m === 'ID' ? 'MY' : 'ID'].store), 'LOCATION'); if (w.second) { await refuses(join('cashier', w.second), 'LOCATION'); await refuses(see('cashier', w.second), 'LOCATION'); const far = await join('owner', w.second); assert.equal((await see('owner', w.second)).items[0].n, 1); await refuses(move(far, 'called'), 'LOCATION') }
  } finally { t.now = was }
})
