// A payment that was put on the wrong order is taken off again: it waits for its own order, and the wrong one asks for its money once more.
import test, { afterEach, beforeEach } from 'node:test'
import assert from 'node:assert/strict'
import { open, refuses } from './rig.ts'
import type { Rig } from './rig.ts'
import { DAY } from '../server/core.ts'
import type { Row } from '../server/core.ts'
import { sweep } from '../server/jobs.ts'

let t: Rig; beforeEach(async () => { t = await open() }); afterEach(() => t.close())
type M = 'ID' | 'MY'
const orderOf = async (id: string) => (await t.db.one('SELECT * FROM orders WHERE id=?', id))!, off = (m: M, id: string, who = 'finance') => t.do(m, who, 'tender.release', { id, reason: 'Belongs to another order' }), place = (m: M, qty = 1) => t.web(m, [{ sku: t.w[m].sku.S01, qty }])
const waits = async (m: M) => ((await t.view(m, 'finance', 'tenders')).review as Row[]).map(r => [r.id, r.note, r.order_id]), match = (m: M, id: string, order: string) => t.do(m, 'controller', 'tender.match', { id, order, reason: 'On the bank statement' })

for (const m of ['ID', 'MY'] as const) test(`[R058] ${m}: a payment on the wrong order moves to the right one, and can be moved as often as needed`, async () => {
  const a = await place(m), b = await place(m), at = async () => [await t.account(m, 'deposits'), await t.account(m, 'unallocated'), await t.account(m, 'clearing:transfer')], was = await at(), moved = async () => (await at()).map((n, i) => n - was[i]!), n = a.q.total
  const p = await t.pay(m, a.o.id, n); assert.deepEqual(await moved(), [-n, 0, n]); await off(m, p.id); assert.deepEqual(await moved(), [0, -n, n]); assert.equal((await orderOf(a.o.id)).pay, 'unpaid'); assert.deepEqual(await waits(m), [[p.id, 'released', null]]); await refuses(off(m, p.id), 'TENDER')
  const go = async (o: Row) => { await match(m, p.id, o.o.id); assert.equal((await orderOf(o.o.id)).pay, 'paid'); assert.deepEqual(await moved(), [-n, 0, n]) }; await go(b); await off(m, p.id); await go(a); await off(m, p.id); await go(b)
  assert.deepEqual([(await orderOf(a.o.id)).pay, (await orderOf(b.o.id)).pay], ['unpaid', 'paid']); await t.balanced(); await t.pick(m, b.o.id)
})
test('[R058] the order that lost its payment keeps its goods for one more day, and then lets go of them', async () => {
  const a = await place('ID'), p = await t.pay('ID', a.o.id, a.q.total); await t.db.q('UPDATE orders SET expires=? WHERE id=?', t.now - 5, a.o.id).run(); await off('ID', p.id); assert.equal((await orderOf(a.o.id)).expires, t.now + DAY); await sweep(t.env, t.now); assert.equal((await orderOf(a.o.id)).state, 'open')
  const b = await place('ID'), q = await t.pay('ID', b.o.id, b.q.total); await t.db.q('UPDATE orders SET expires=? WHERE id=?', t.now + 3 * DAY, b.o.id).run(); await off('ID', q.id); assert.equal((await orderOf(b.o.id)).expires, t.now + 3 * DAY)
})
test('[R058] one of two payments is taken off, and a second one that still waits keeps the order in review', async () => {
  const a = await place('ID'), x = await t.pay('ID', a.o.id, 1000), y = await t.pay('ID', a.o.id, a.q.total - 1000); await off('ID', y.id); assert.equal((await orderOf(a.o.id)).pay, 'part'); await match('ID', y.id, a.o.id); const late = await t.pay('ID', a.o.id, 500); assert.equal(late.state, 'review')
  await off('ID', x.id); assert.equal((await orderOf(a.o.id)).pay, 'review'); await match('ID', x.id, a.o.id); assert.equal((await orderOf(a.o.id)).pay, 'paid')
})
test('[R058] a cancelled order that was never paid by its customer owes nobody anything', async () => {
  const a = await place('ID'), p = await t.pay('ID', a.o.id, a.q.total); await t.do('ID', 'manager', 'order.cancel', { id: a.o.id, reason: 'Customer asked' }); assert.equal((await orderOf(a.o.id)).owing, a.q.total); await off('ID', p.id); const o = await orderOf(a.o.id); assert.deepEqual([o.owing, o.owing_at, o.state, o.pay], [0, null, 'cancelled', 'unpaid'])
})
test('[R058] it stays once goods went out, units were taken off or money went back, and cash stays in its drawer', async () => {
  const sale = await t.sale('ID', t.w.ID.sku.S01), cash = (await t.db.one('SELECT id FROM tender WHERE order_id=?', sale.id))!.id; await refuses(off('ID', cash), 'TENDER_KEPT')
  const a = await place('ID', 2), p = await t.pay('ID', a.o.id, a.q.total), line = (await t.db.one('SELECT id FROM order_line WHERE order_id=?', a.o.id))!.id; await t.do('ID', 'manager', 'order.cancel_units', { id: a.o.id, line, qty: 1, reason: 'Customer asked' }); await refuses(off('ID', p.id), 'TENDER_KEPT')
  const b = await place('ID'), q = await t.pay('ID', b.o.id, b.q.total); await t.do('ID', 'manager', 'order.cancel', { id: b.o.id, reason: 'Customer asked' }); await t.dual('ID', 'finance', 'controller', 'refund.request', { order: b.o.id, tender: q.id, amount: 1000, reason: 'Cancelled' }); await refuses(off('ID', q.id), 'TENDER_KEPT')
})
test('[R058] only finance of the company takes one off', async () => {
  const a = await place('ID'), p = await t.pay('ID', a.o.id, a.q.total); for (const who of ['cashier', 'manager', 'owner']) await refuses(off('ID', p.id, who), 'FORBIDDEN'); await refuses(off('MY', p.id), 'TENDER'); await refuses(t.do('ID', 'finance', 'tender.release', { id: p.id, reason: ' ' }), 'INPUT')
})
