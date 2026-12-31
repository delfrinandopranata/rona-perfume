// What the order page tells a customer about goods and money on their way back.
import test, { afterEach, beforeEach } from 'node:test'
import assert from 'node:assert/strict'
import { open } from './rig.ts'
import type { Rig } from './rig.ts'
import * as pub from '../server/public.ts'
import type { Row } from '../server/core.ts'

let t: Rig; beforeEach(async () => { t = await open() }); afterEach(() => t.close())
const see = (secret: string) => pub.lookup(t.env, { secret }, '1.2.3.4', t.now) as Promise<Row>, DAY = 86400000

for (const m of ['ID', 'MY'] as const) {
  test(`[R089] ${m}: a customer follows each return and its refund, and reads nothing that staff wrote`, async () => {
    const buy = async (n: string) => { const w = await t.web(m, [{ sku: t.w[m].sku.S01!, qty: 2 }], {}, { contact: n + '@example.test', contact_kind: 'email', name: n }); await t.pay(m, w.o.id, w.q.total); await t.pick(m, w.o.id); await t.do(m, 'cashier', 'order.collect', { code: (await see(w.secret)).pickup }); return w }
    const w = await buy('ayu'), other = await buy('bima'); assert.deepEqual([(await see(w.secret)).returns, (await see(w.secret)).refunds], [[], []])
    const l = (await t.db.one('SELECT id FROM order_line WHERE order_id=?', w.o.id))!.id, lot = (await t.db.one("SELECT lot FROM hold WHERE order_id=? AND state='done'", w.o.id))!.lot, tender = (await t.db.one('SELECT id FROM tender WHERE order_id=?', w.o.id))!.id
    const a = await t.do(m, 'cashier', 'rma.open', { order: w.o.id, line: l, qty: 2, reason: 'Staff words', seal: 'sealed', window_days: 7 }), at = t.now
    assert.deepEqual((await see(w.secret)).returns, [{ name: 'Pagi', ml: 30, qty: 2, state: 'waiting', due: at + 7 * DAY, refunds: [] }])
    // One of two came back. The other one is still awaited.
    await t.do(m, 'cashier', 'rma.receive', { id: a.id, lot, location: t.w[m].store, seal: 'sealed', qty: 1 }); const rows = async () => ((await see(w.secret)).returns as Row[]).map(r => [r.state, r.qty, (r.refunds as Row[]).map(({ at: asked, ...f }) => { assert(Number.isSafeInteger(asked)); return f })]).sort()
    assert.deepEqual(await rows(), [['received', 1, []], ['waiting', 1, []]])
    // Asked for is not paid. A failed transfer is tried again, so only the one that counts shows.
    const value = (await t.db.one('SELECT value FROM rma WHERE id=?', a.id))!.value as number, ask = () => t.dual(m, 'care', 'finance', 'refund.request', { order: w.o.id, tender, amount: value, rma: a.id, reason: 'Staff words' }), first = await ask()
    assert.deepEqual((await rows())[0], ['received', 1, [{ amount: value, day: null }]]); await t.do(m, 'finance', 'refund.confirm', { id: first.id, outcome: 'failed', reason: 'Wrong account' }); assert.deepEqual((await rows())[0], ['received', 1, []])
    const second = await ask(); await t.do(m, 'finance', 'refund.confirm', { id: second.id, outcome: 'confirmed', reference: 'BACK-0001' }); const day = (await t.db.one('SELECT day FROM refund WHERE id=?', second.id))!.day; assert.deepEqual((await rows())[0], ['received', 1, [{ amount: value, day }]])
    const rest = (await t.db.one("SELECT id FROM rma WHERE order_id=? AND state='requested'", w.o.id))!.id; await t.do(m, 'manager', 'rma.refuse', { id: rest, reason: 'Staff words' }); assert.deepEqual((await rows())[1], ['refused', 1, []])
    // Another bottle was sold in its place, so the page names that order.
    const swap = await t.sale(m, t.w[m].sku.S02!, 1, { exchange: a.id }), number = (await t.db.one('SELECT number FROM orders WHERE id=?', swap.id))!.number; assert.deepEqual(((await see(w.secret)).returns as Row[]).map(r => r.swap).filter(Boolean), [number])
    const all = JSON.stringify(await see(w.secret)); assert(!/Staff words|BACK-0001|Wrong account/.test(all)); assert.deepEqual((await see(w.secret)).refunds, []); assert.deepEqual((await see(other.secret)).returns, [])
  })
  test(`[R089] ${m}: a refund without a return stands on its own`, async () => {
    const w = await t.web(m, [{ sku: t.w[m].sku.S01!, qty: 1 }]); await t.pay(m, w.o.id, w.q.total); const tender = (await t.db.one('SELECT id FROM tender WHERE order_id=?', w.o.id))!.id
    await t.db.batch([t.db.q("INSERT INTO refund(id,entity,order_id,tender,rma,amount,state,reference,reason,shift,day,at) VALUES('rf_x',?,?,?,NULL,100,'pending',NULL,'Staff words',NULL,'2026-12-01',?)", t.w[m].entity, w.o.id, tender, t.now)])
    assert.deepEqual((await see(w.secret)).refunds, [{ amount: 100, day: null, at: t.now }]); await t.db.batch([t.db.q("UPDATE refund SET state='confirmed' WHERE id='rf_x'")]); assert.deepEqual([(await see(w.secret)).refunds, (await see(w.secret)).returns], [[{ amount: 100, day: '2026-12-01', at: t.now }], []])
  })
}
