// An order of supplies that does not come is not forgotten: after two weeks the thing is asked for again.
import test, { afterEach, beforeEach } from 'node:test'
import assert from 'node:assert/strict'
import { open, refuses } from './rig.ts'
import { DAY } from '../server/core.ts'
import { WAIT } from '../server/commands/supplies.ts'
import type { Rig } from './rig.ts'
import type { Row } from '../server/core.ts'

let t: Rig; beforeEach(async () => { t = await open() }); afterEach(() => t.close())
type M = 'ID' | 'MY'
const act = (m: M, op: string, input: Row, who = 'manager') => t.do(m, who, 'supplies.' + op, input), job = async (m: M, who = 'manager') => { const x = ((await t.view(m, who, 'work')).work as Row[]).find(x => x.id === 'supplies'); return x && [x.n, x.late] }
const see = async (m: M, id: string) => { const x = await t.view(m, 'manager', 'supplies', { at: t.w[m].store }); return { ...(x.items as Row[]).find(r => r.id === id)!, count: (x.places as Row[]).find(l => l.id === t.w[m].store)!.n } as Row }
const wait = async (ms: number) => { t.now += ms; await t.db.q('UPDATE session SET expires=?', t.now + 90 * DAY).run(); for (const m of ['ID', 'MY'] as const) for (const x of Object.values(t.w[m].who) as Row[]) x.stepUp = t.now + DAY }
for (const m of ['ID', 'MY'] as const) test(`${m}: an order that does not come is listed again after two weeks, until somebody says what became of it`, async () => {
  const { id } = await act(m, 'add', { location: t.w[m].store, thing: 'Bags' }); await act(m, 'level', { id, level: 'low' }, 'cashier'); await act(m, 'order', { id }); await wait(WAIT - 1); let x = await see(m, id); assert.deepEqual([await job(m), x.waited, x.count], [undefined, null, 0]); await refuses(act(m, 'order', { id }), 'SUPPLY_ORDERED')
  await wait(1); x = await see(m, id); assert.deepEqual([await job(m), x.waited, x.count], [[1, 1], WAIT / DAY, 1]); const g = ((await t.view(m, 'owner', 'needs', {})).items as Row[])[0]!.stores[0]; assert.equal(g.waited, WAIT / DAY)
  // Still expected, or ordered once more: the two weeks start again.
  await act(m, 'order', { id }); x = await see(m, id); assert.deepEqual([await job(m), x.waited, x.ordered_at], [undefined, null, t.now]); await wait(WAIT); assert.deepEqual(await job(m, 'owner'), [1, 1]); await act(m, 'bulk', { ids: [id] }, 'owner'); assert.equal(await job(m), undefined); await refuses(act(m, 'bulk', { ids: [id] }, 'owner'), 'SUPPLY_ORDERED')
  await wait(WAIT + DAY); await act(m, 'level', { id, level: 'enough' }, 'cashier'); x = await see(m, id); assert.deepEqual([await job(m), x.waited, x.ordered_at], [undefined, null, null])
})
