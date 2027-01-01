// A sales hold has a day on which somebody looks at it again. That day is announced, and once it comes it is work until the hold is kept with a new day or opened.
import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { open, refuses } from './rig.ts'
import type { Rig } from './rig.ts'
import type { Row } from '../server/core.ts'
import { DAY, dayIn } from '../server/core.ts'

let t: Rig
before(async () => { t = await open() }); after(async () => { await t.close() })
for (const m of ['ID', 'MY'] as const) test(`${m}: a hold comes back on its review day`, async () => {
  const sku = t.w[m].sku.S03, on = (n: number) => dayIn(m, t.now + n * DAY), now = t.now
  const job = async (who: string) => { const x = (await t.view(m, who, 'work')).work.find((x: Row) => x.id === 'holdreview'); return x ? [x.n, x.late, x.href] : null }
  const soon = async (who: string) => (await t.view(m, who, 'ahead', { days: '28' })).items.filter((x: Row) => x.of === 'hold').map((x: Row) => [x.day, x.what, x.scope, x.name, x.channel])
  const hold = (more: Row) => t.do(m, 'manager', 'switch.set', { scope: 'sku', target: sku, state: 'held', reason: 'Label check', ...more })
  await hold({ review_day: on(3) }); const name = (await t.db.one('SELECT s.name FROM sku k JOIN scent s ON s.id=k.scent WHERE k.id=?', sku))!.name
  for (const who of ['owner', 'safety', 'manager', 'finance']) assert.deepEqual(await soon(who), [[on(3), 'review', 'sku', name, '*']], who)
  assert.deepEqual(await soon('cashier'), [], 'a cashier does not open that page'); assert.equal(await job('safety'), null, 'not yet')
  const other = m === 'ID' ? 'MY' : 'ID'; assert(!(await t.view(other, 'owner', 'ahead', {})).items.some((x: Row) => x.of === 'hold' && x.scope === 'sku'), 'the other country keeps its own')
  try {
    t.now = now + 3 * DAY; for (const who of ['owner', 'safety']) assert.deepEqual(await job(who), [1, 0, '/staff/launch'], who + ' on the day'); assert.equal(await job('finance'), null, 'finance can not decide it')
    t.now = now + 4 * DAY; assert.deepEqual(await job('safety'), [1, 1, '/staff/launch'], 'a day later it is late')
  } finally { t.now = now }
  // Kept with a new day: the old day no longer counts.
  const since = (await t.view(m, 'owner', 'launch')).holds.find((h: Row) => h.target === sku).starts; await hold({ review_day: on(20), starts: since })
  try { t.now = now + 4 * DAY; assert.equal(await job('safety'), null); assert.deepEqual((await soon('owner')).map((x: Row) => x[0]), [dayIn(m, now + 20 * DAY)]); assert.equal((await t.view(m, 'owner', 'launch')).holds.find((h: Row) => h.target === sku).starts, since) } finally { t.now = now }
  // Opened: nothing is left to look at.
  await t.dual(m, 'manager', 'owner', 'switch.set', { scope: 'sku', target: sku, state: 'open', reason: 'Label is right', evidence: 'Photo' })
  try { assert.deepEqual(await soon('owner'), []); t.now = now + 30 * DAY; assert.equal(await job('owner'), null) } finally { t.now = now }
  // The page names every channel as '*', also when it says so itself.
  await hold({ channel: '*' }); assert.equal((await t.view(m, 'owner', 'launch')).holds.find((h: Row) => h.target === sku).channel, '*'); await t.dual(m, 'manager', 'owner', 'switch.set', { scope: 'sku', target: sku, channel: '*', state: 'open', reason: 'Label is right' })
  assert(!(await t.view(m, 'owner', 'launch')).holds.some((h: Row) => h.target === sku)); await refuses(hold({ channel: '**' }), 'INPUT'); await refuses(hold({ channel: 'nowhere' }), 'CHANNEL')
  // A hold without a day asks for nothing, and a stop of everything has no name of its own.
  await hold({}); assert.deepEqual(await soon('owner'), []); await t.do(m, 'owner', 'switch.set', { scope: 'capability', target: 'messaging', state: 'held', reason: 'Wrong text', review_day: on(1) })
  assert.deepEqual(await soon('owner'), [[on(1), 'review', 'capability', 'messaging', '*']])
})
