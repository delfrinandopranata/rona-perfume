// A change whose answer got lost can be asked about. The reply is final: saved once, or never.
import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { open, refuses } from './rig.ts'
import type { Rig } from './rig.ts'
import { key } from '../tools/seed.ts'
import { settle } from '../server/bus.ts'

let t: Rig
before(async () => { t = await open() })
after(async () => { await t.close() })
const drop = (reason: string) => ({ shift: '', kind: 'paid_in', amount: 100, reason })
const shift = async () => (await t.view('ID', 'cashier', 'till')).shift?.id ?? (await t.do('ID', 'cashier', 'shift.open', { till: t.w.ID.till, float: 0 })).id

test('R054 a saved change is reported with its own result, as often as it is asked', async () => {
  const k = key(), i = { ...drop('Float'), shift: await shift() }, r = await t.do('ID', 'cashier', 'shift.cash', i, k), who = t.w.ID.who.cashier
  for (let n = 0; n < 2; n++) { const s = await settle(t.env, who, 'shift.cash', k, t.now); assert.equal(s.saved, true); assert.deepEqual(s.result, JSON.parse(JSON.stringify(r))) }
  assert.equal((await t.do('ID', 'cashier', 'shift.cash', i, k)).replay, true)
})
test('R054 a change reported as not saved can no longer arrive late', async () => {
  const k = key(), i = { ...drop('Late'), shift: await shift() }, who = t.w.ID.who.cashier, rows = async () => (await t.db.one("SELECT count(*) n FROM audit WHERE op='shift.cash' AND reason='Late'"))!.n
  for (let n = 0; n < 2; n++) assert.deepEqual(await settle(t.env, who, 'shift.cash', k, t.now), { saved: false })
  await refuses(t.do('ID', 'cashier', 'shift.cash', i, k), 'STOPPED'); assert.equal(await rows(), 0)
  await t.do('ID', 'cashier', 'shift.cash', i); assert.equal(await rows(), 1)
})
test('R054 asking while the change is on its way gives one outcome, and the two agree', async () => {
  for (let n = 0; n < 8; n++) {
    const k = key(), i = { ...drop('Race ' + n), shift: await shift() }, [did, said] = await Promise.allSettled([t.do('ID', 'cashier', 'shift.cash', i, k), settle(t.env, t.w.ID.who.cashier, 'shift.cash', k, t.now)])
    assert.equal(said.status, 'fulfilled'); assert.equal((said as PromiseFulfilledResult<any>).value.saved, did.status === 'fulfilled')
  }
})
test('R054 nobody can ask about, or stop, the change of someone else', async () => {
  const k = key(), i = { ...drop('Mine'), shift: await shift() }; assert.deepEqual(await settle(t.env, t.w.ID.who.manager, 'shift.cash', k, t.now), { saved: false })
  await t.do('ID', 'cashier', 'shift.cash', i, k); assert.deepEqual(await settle(t.env, t.w.ID.who.manager, 'shift.cash', k, t.now), { saved: false })
  await refuses(settle(t.env, t.w.ID.who.cashier, 'no.such', k, t.now), 'UNKNOWN_COMMAND'); await refuses(settle(t.env, t.w.ID.who.cashier, 'shift.cash', 'x', t.now), 'IDEMPOTENCY_KEY')
})
