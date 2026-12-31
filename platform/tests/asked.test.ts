// A request for a second person can be taken back by whoever sent it, and the same thing is not asked for twice while the first request waits.
import test, { afterEach, beforeEach } from 'node:test'
import assert from 'node:assert/strict'
import { open, refuses } from './rig.ts'
import type { Rig } from './rig.ts'
import { DAY } from '../server/core.ts'

let t: Rig; beforeEach(async () => { t = await open() }); afterEach(async () => { await t.close() })
type M = 'ID' | 'MY'
const price = (m: M, amount: number, reason = 'Clearance', who = 'finance') => t.do(m, who, 'price.set', { sku: t.w[m].sku.S01, amount, reason })
const seen = async (m: M, who: string, id: string) => (await t.view(m, who, 'approvals')).items.find((x: any) => x.id === id)

for (const m of ['ID', 'MY'] as const) test(`R007 ${m}: whoever asked can take the request back, and nobody can answer it then`, async () => {
  const a = await price(m, 3200); assert.ok(a.pending); assert.equal((await seen(m, 'finance', a.pending)).mine, true)
  await refuses(t.do(m, 'owner', 'approval.withdraw', { id: a.pending }), 'NOT_YOURS'); await refuses(t.do(m === 'ID' ? 'MY' : 'ID', 'finance', 'approval.withdraw', { id: a.pending }), 'APPROVAL')
  await t.do(m, 'finance', 'approval.withdraw', { id: a.pending }); for (const who of ['finance', 'owner']) { const x = await seen(m, who, a.pending); assert.deepEqual([x.state, x.can, x.answer], ['withdrawn', false, undefined]) }
  await refuses(t.do(m, 'owner', 'approval.decide', { id: a.pending, accept: true, reason: 'Late' }), 'APPROVAL_CLOSED'); await refuses(t.do(m, 'finance', 'approval.withdraw', { id: a.pending }), 'APPROVAL_CLOSED')
  assert.equal((await t.view(m, 'finance', 'work')).work.find((x: any) => x.id === 'refused'), undefined, 'nobody said no')
  assert.ok((await price(m, 3200)).pending, 'it can be asked for again')
  assert.equal((await t.db.one("SELECT count(*) n FROM audit WHERE op='approval.withdraw' AND correlation=?", a.pending))!.n, 1, 'the trail keeps it with the request')
})
for (const m of ['ID', 'MY'] as const) test(`R007 ${m}: the same thing is asked for once, also in other words or by somebody else`, async () => {
  const a = await price(m, 3200); await refuses(price(m, 3200), 'ASKED'); await refuses(price(m, 3200, 'Old stock'), 'ASKED'); await refuses(price(m, 3200, 'Old stock', 'owner'), 'ASKED')
  assert.ok((await price(m, 3300)).pending, 'another price is another request')
  await t.do(m, 'owner', 'approval.decide', { id: a.pending, accept: false, reason: 'No' }); const b = await price(m, 3200); assert.ok(b.pending, 'an answered request does not stand in the way')
  t.now += 4 * DAY; for (const x of Object.values(t.w[m].who)) (x as any).stepUp = t.now + DAY
  assert.ok((await price(m, 3200)).pending, 'nor does one that ran out')
})
test('R007 two that arrive at the same moment leave one request', async () => {
  const all = await Promise.allSettled([1, 2, 3].map(() => price('ID', 3200))); assert.equal(all.filter(x => x.status === 'fulfilled').length, 1)
  assert.equal((await t.db.one("SELECT count(*) n FROM approval WHERE op='price.set' AND state='pending'"))!.n, 1)
})
