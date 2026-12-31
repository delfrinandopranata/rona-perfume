// Things in a store that are broken.
import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { open, refuses } from './rig.ts'
import { staff } from '../tools/seed.ts'
import { DAY, localDay } from '../server/core.ts'
import type { Rig } from './rig.ts'
import type { Row } from '../server/core.ts'

let t: Rig
before(async () => { t = await open() }); after(async () => { await t.close() })
for (const m of ['ID', 'MY'] as const) test(`${m}: a broken thing is reported, arranged and repaired`, async () => {
  const w = t.w[m], was = t.now, other = t.w[m === 'ID' ? 'MY' : 'ID'], tz = m === 'ID' ? 'Asia/Jakarta' : 'Asia/Kuala_Lumpur', see = (who = 'manager', at = w.store) => t.view(m, who, 'faults', { at }), add = (thing: string, stops = false, who = 'cashier', location = w.store) => t.do(m, who, 'fault.add', { location, thing, wrong: 'Stopped this morning', stops })
  const on = (n: number) => localDay(tz, was + n * DAY), plan = (id: string, ready: string, who = 'manager', repair = 'Electrician') => t.do(m, who, 'fault.plan', { id, repair, ready }), later = async (n: number) => { t.now = was + n * DAY; await t.db.batch([t.db.q('UPDATE session SET expires=?', t.now + 400 * DAY)]) }
  const a = await add('Lamp')
  try {
    await later(1); const b = await add('Till printer', true); let x = await see(); assert.deepEqual((x.items as Row[]).map(r => [r.thing, r.stops]), [['Till printer', 1], ['Lamp', 0]]); assert.equal(x.leading, true); assert.equal((await see('cashier')).leading, false); assert.equal((x.places as Row[]).find(l => l.id === w.store)!.n, 2)
    await refuses(plan(a.id, on(0)), 'FAULT_DAY'); await refuses(plan(a.id, on(2), 'cashier'), 'FORBIDDEN'); await plan(a.id, on(1)); await plan(a.id, on(2), 'manager', 'Mall technician')
    await later(4); x = await see(); const lamp = (x.items as Row[]).find(r => r.id === a.id)!; assert.deepEqual([lamp.repair, lamp.ready, lamp.ready < x.day], ['Mall technician', on(2), true])
    await t.do(m, 'cashier', 'fault.fixed', { id: a.id }); await refuses(t.do(m, 'manager', 'fault.fixed', { id: a.id }), 'FAULT_GONE'); await refuses(plan(a.id, on(9)), 'FAULT_GONE'); x = await see(); assert.deepEqual((x.items as Row[]).map(r => [r.id, r.days]), [[b.id, null], [a.id, 4]]); assert.equal((x.places as Row[]).find(l => l.id === w.store)!.n, 1)
    // What is still broken stays, however old. What was repaired goes after a year.
    await later(370); assert.deepEqual(((await see()).items as Row[]).map(r => r.id), [b.id]); await add('Door'); assert.equal((await t.db.one('SELECT count(*) n FROM fault WHERE entity=?', w.entity))!.n, 2)
    await refuses(add(' '), 'INPUT'); await refuses(add('x', false, 'finance'), 'FORBIDDEN'); await refuses(see('finance'), 'FORBIDDEN'); await refuses(add('x', false, 'owner', other.store), 'LOCATION'); await refuses(see('owner', other.store), 'LOCATION'); await refuses(t.do(m === 'ID' ? 'MY' : 'ID', 'owner', 'fault.fixed', { id: b.id }), 'FAULT_GONE')
  } finally { t.now = was }
})
test('each person sees and changes the broken things of their own stores only', async () => {
  const w = t.w.ID; w.who.far = await staff(t.env, w.entity, 'id.far', [['manager', w.second!]], t.now); const a = await t.do('ID', 'cashier', 'fault.add', { location: w.store, thing: 'Shelf', wrong: 'Loose', stops: false })
  const x = await t.view('ID', 'far', 'faults', {}); assert.deepEqual((x.places as Row[]).map(l => [l.id, l.n]), [[w.second, 0]]); assert.deepEqual(x.items, []); await refuses(t.view('ID', 'far', 'faults', { at: w.store }), 'LOCATION')
  await refuses(t.do('ID', 'far', 'fault.fixed', { id: a.id }), 'LOCATION'); await refuses(t.do('ID', 'far', 'fault.plan', { id: a.id, repair: 'x', ready: '2099-01-01' }), 'LOCATION'); await refuses(t.do('ID', 'far', 'fault.add', { location: w.store, thing: 'x', wrong: 'x', stops: false }), 'LOCATION')
})
