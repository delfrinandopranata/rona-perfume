// What buyers think of each perfume: the spread in the shop, and the overview for staff.
import test, { afterEach, beforeEach } from 'node:test'
import assert from 'node:assert/strict'
import { open, refuses } from './rig.ts'
import type { Rig } from './rig.ts'
import * as pub from '../server/public.ts'
import type { Row } from '../server/core.ts'

let t: Rig; beforeEach(async () => { t = await open() }); afterEach(() => t.close())
/** A review as the shop stores it. Who may write one is tested in customer-more.test.ts. */
const say = async (m: 'ID' | 'MY', slug: string, rating: number, state: string) => { const e = t.w[m].entity, s = (await t.db.one('SELECT id FROM scent WHERE entity=? AND slug=?', e, slug))!.id, n = Math.random().toString(36).slice(2); await t.db.batch([t.db.q("INSERT INTO doc(id,entity,kind,subject,state,rev,live_rev,data,expires,editor,reviewer,updated) VALUES(?,?,'review',?,?,1,NULL,?,NULL,'customer',NULL,?)", 'rv_' + n, e, s, state, JSON.stringify({ rating, text: 'Example words', lang: 2, order: 'o' }), t.now)]) }

for (const m of ['ID', 'MY'] as const) test(`[R047] ${m}: the shop counts approved ratings, and staff see every one that stands`, async () => {
  const other = m === 'ID' ? 'MY' : 'ID', shop = () => pub.reviews(t.env, m, 'pagi') as Promise<Row>, staff = async (who = 'care') => (await t.view(m, who, 'rated')).items as Row[]
  assert.deepEqual((await shop()).spread, [0, 0, 0, 0, 0]); assert.deepEqual(await staff(), [])
  for (const [r, s] of [[5, 'approved'], [5, 'approved'], [4, 'approved'], [1, 'rejected'], [2, 'review'], [1, 'retired']] as const) await say(m, 'pagi', r, s); await say(m, 'sela', 5, 'approved'); await say(other, 'pagi', 1, 'approved')
  const s = await shop(); assert.deepEqual(s.spread, [0, 0, 0, 1, 2]); assert.equal(s.count, 3); assert.equal(s.average, 4.7)
  const [low, high] = await staff(); assert.deepEqual([low!.n, low!.average, low!.low, low!.waiting, low!.refused, low!.shown, low!.public], [5, 3.4, 2, 1, 1, 3, 4.7]); assert.deepEqual([high!.n, high!.average, high!.public], [1, 5, 5]); assert.equal((await staff()).length, 2)
  assert(!JSON.stringify(await staff()).includes('Example words')); for (const who of ['marketing', 'manager']) assert.equal((await staff(who)).length, 2); for (const who of ['cashier', 'warehouse']) await refuses(staff(who), 'FORBIDDEN')
})
