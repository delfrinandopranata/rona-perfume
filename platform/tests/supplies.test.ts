// What a store uses up besides its goods, and what the start page says about it and about broken things.
import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { open, refuses } from './rig.ts'
import { staff } from '../tools/seed.ts'
import { DAY, localDay } from '../server/core.ts'
import type { Rig } from './rig.ts'
import type { Row } from '../server/core.ts'

let t: Rig
before(async () => { t = await open() }); after(async () => { await t.close() })
const job = async (m: 'ID' | 'MY', who: string, id: string) => ((await t.view(m, who, 'work')).work as Row[]).find(x => x.id === id)
for (const m of ['ID', 'MY'] as const) test(`${m}: supplies run low, are ordered and arrive`, async () => {
  const w = t.w[m], other = t.w[m === 'ID' ? 'MY' : 'ID'], see = (who = 'manager', at = w.store) => t.view(m, who, 'supplies', { at }), act = (op: string, input: Row, who = 'manager') => t.do(m, who, 'supplies.' + op, input), level = (id: string, to: string, who = 'cashier') => act('level', { id, level: to }, who)
  const bags = await act('add', { location: w.store, thing: 'Bags' }), ribbon = await act('add', { location: w.store, thing: 'Ribbon' }), one = async (id: string) => ((await see()).items as Row[]).find(r => r.id === id)!
  assert.equal(await job(m, 'manager', 'supplies'), undefined); await refuses(act('order', { id: bags.id }), 'SUPPLY_ORDERED')
  await level(bags.id, 'low'); assert.deepEqual((({ n, late }) => ({ n, late }))((await job(m, 'manager', 'supplies'))!), { n: 1, late: 0 }); await level(ribbon.id, 'out'); assert.deepEqual((({ n, late }) => ({ n, late }))((await job(m, 'owner', 'supplies'))!), { n: 2, late: 1 }); assert.equal(await job(m, 'cashier', 'supplies'), undefined)
  let x = await see(); assert.deepEqual((x.items as Row[]).map(r => r.thing), ['Ribbon', 'Bags']); assert.equal((x.places as Row[]).find(l => l.id === w.store)!.n, 2); assert.equal((await see('cashier')).leading, false)
  await act('order', { id: bags.id }); await refuses(act('order', { id: bags.id }), 'SUPPLY_ORDERED'); await level(bags.id, 'out'); assert((await one(bags.id)).ordered_at, 'an order stays when the rest runs out'); assert.equal((await job(m, 'manager', 'supplies'))!.n, 1)
  await level(bags.id, 'enough'); assert.equal((await one(bags.id)).ordered_at, null); await level(bags.id, 'low'); assert.equal((await one(bags.id)).ordered_at, null, 'the next order starts anew')
  await act('drop', { id: ribbon.id }); await refuses(level(ribbon.id, 'low'), 'SUPPLY_GONE'); x = await see(); assert.equal((x.items as Row[]).length, 1)
  await refuses(level(bags.id, 'some'), 'INPUT'); for (const [op, input] of [['add', { location: w.store, thing: 'x' }], ['order', { id: bags.id }], ['drop', { id: bags.id }]] as const) await refuses(act(op, input, 'cashier'), 'FORBIDDEN')
  await refuses(see('finance'), 'FORBIDDEN'); await refuses(act('add', { location: other.store, thing: 'x' }, 'owner'), 'LOCATION'); await refuses(t.do(m === 'ID' ? 'MY' : 'ID', 'owner', 'supplies.drop', { id: bags.id }), 'SUPPLY_GONE')
})
test('the start page names broken things until a repair is arranged, and again when it is late', async () => {
  const w = t.w.MY, was = t.now, day = (n: number) => localDay('Asia/Kuala_Lumpur', was + n * DAY), short = (x: Row | undefined) => x && [x.n, x.late], a = await t.do('MY', 'cashier', 'fault.add', { location: w.store, thing: 'Lamp', wrong: 'Dark', stops: false })
  try {
    assert.deepEqual(short(await job('MY', 'manager', 'fault')), [1, 0]); const b = await t.do('MY', 'cashier', 'fault.add', { location: w.store, thing: 'Till', wrong: 'Dead', stops: true }); assert.deepEqual(short(await job('MY', 'owner', 'fault')), [2, 1])
    for (const x of [a, b]) await t.do('MY', 'manager', 'fault.plan', { id: x.id, repair: 'Electrician', ready: day(1) }); assert.equal(await job('MY', 'manager', 'fault'), undefined)
    await t.do('MY', 'cashier', 'fault.fixed', { id: b.id }); t.now = was + 2 * DAY; await t.db.batch([t.db.q('UPDATE session SET expires=?', t.now + 90 * DAY)]); assert.deepEqual(short(await job('MY', 'manager', 'fault')), [1, 1])
  } finally { t.now = was }
})
test('each person sees and changes the supplies of their own stores only', async () => {
  const w = t.w.ID; w.who.apart = await staff(t.env, w.entity, 'id.apart', [['manager', w.second!]], t.now); const a = await t.do('ID', 'manager', 'supplies.add', { location: w.store, thing: 'Tape' }); await t.do('ID', 'cashier', 'supplies.level', { id: a.id, level: 'out' })
  assert.equal(await job('ID', 'apart', 'supplies'), undefined); const x = await t.view('ID', 'apart', 'supplies', {}); assert.deepEqual((x.places as Row[]).map(l => [l.id, l.n]), [[w.second, 0]]); assert.deepEqual(x.items, []); await refuses(t.view('ID', 'apart', 'supplies', { at: w.store }), 'LOCATION')
  for (const [op, input] of [['level', { id: a.id, level: 'low' }], ['order', { id: a.id }], ['drop', { id: a.id }], ['add', { location: w.store, thing: 'x' }]] as const) await refuses(t.do('ID', 'apart', 'supplies.' + op, input), 'LOCATION')
})
