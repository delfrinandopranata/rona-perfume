// An order of supplies that was noted by mistake, or that never comes, is taken back, and the thing is needed again.
import test, { afterEach, beforeEach } from 'node:test'
import assert from 'node:assert/strict'
import { open, refuses } from './rig.ts'
import { staff } from '../tools/seed.ts'
import type { Rig } from './rig.ts'
import type { Row } from '../server/core.ts'

let t: Rig; beforeEach(async () => { t = await open() }); afterEach(() => t.close())
type M = 'ID' | 'MY'
const act = (m: M, op: string, input: Row, who = 'manager') => t.do(m, who, 'supplies.' + op, input), job = async (m: M) => ((await t.view(m, 'manager', 'work')).work as Row[]).find(x => x.id === 'supplies')?.n
const bags = async (m: M) => { const { id } = await act(m, 'add', { location: t.w[m].store, thing: 'Bags' }); await act(m, 'level', { id, level: 'out' }, 'cashier'); return id as string }
for (const m of ['ID', 'MY'] as const) test(`${m}: an order is taken back, and the thing is needed again`, async () => {
  const id = await bags(m); await refuses(act(m, 'unorder', { id }), 'SUPPLY_UNORDERED'); await act(m, 'order', { id }); assert.equal(await job(m), undefined); await act(m, 'unorder', { id }); assert.equal(await job(m), 1)
  const r = ((await t.view(m, 'manager', 'supplies', { at: t.w[m].store })).items as Row[]).find(r => r.id === id)!; assert.deepEqual([r.level, r.ordered_at, r.ordered_by], ['out', null, null]); await refuses(act(m, 'unorder', { id }), 'SUPPLY_UNORDERED'); await act(m, 'order', { id })
})
test('only who leads the store takes an order back', async () => {
  const w = t.w.ID, id = await bags('ID'); await act('ID', 'order', { id }); w.who.far = await staff(t.env, w.entity, 'id.far', [['manager', w.second!]], t.now)
  await refuses(act('ID', 'unorder', { id }, 'cashier'), 'FORBIDDEN'); await refuses(act('ID', 'unorder', { id }, 'far'), 'LOCATION'); await refuses(act('MY', 'unorder', { id }, 'owner'), 'SUPPLY_GONE')
})
