// A customer paid too much and also sent a screenshot. Finance sent the money back and removed the screenshot, and the order stayed "payment being checked" for good: it never ran out, the customer could not cancel it, and its bottles stayed reserved.
import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { open } from './rig.ts'
import type { Rig } from './rig.ts'
import { sweep } from '../server/jobs.ts'
import { disagree } from './days.ts'
import { DAY } from '../server/core.ts'

type M = 'ID' | 'MY'
let t: Rig, n = 0
before(async () => { t = await open() }); after(async () => { await t.close() })
const order = (id: string) => t.db.must('ORDER', 'SELECT state,pay FROM orders WHERE id=?', id), held = async (id: string) => (await t.db.one("SELECT COALESCE(sum(qty),0) n FROM hold WHERE order_id=? AND state='held'", id))!.n
const pays = (m: M, id: string, amount: number, evidence = 'provider_confirmed') => t.do(m, 'cashier', 'tender.record', { order: id, kind: 'transfer', amount, evidence, ...(evidence === 'screenshot' ? {} : { reference: 'DISMISS-' + ++n }) })
const dismiss = (m: M, id: string) => t.do(m, 'finance', 'tender.dismiss', { id, reason: 'No such payment' })

for (const m of ['ID', 'MY'] as const) test(`${m}: once the last doubtful payment is gone, the order waits for its money again and runs out`, async () => {
  const w = t.w[m], free = await t.free(w.sku.S01!), { o, q } = await t.web(m, [{ sku: w.sku.S01!, qty: 1 }])
  const much = await pays(m, o.id, q.total + 1000), shot = await pays(m, o.id, q.total, 'screenshot'); assert.equal((await order(o.id)).pay, 'review')
  await t.dual(m, 'finance', 'controller', 'tender.return', { id: much.id, reference: 'BACK-1' + m, reason: 'Too much' }); assert.equal((await order(o.id)).pay, 'review', 'the screenshot still waits')
  await dismiss(m, shot.id); assert.equal((await order(o.id)).pay, 'unpaid'); assert.deepEqual(await disagree(t, m), [])
  const now = t.now; t.now = now + 8 * DAY; try { await sweep(t.env, t.now, 'NORMAL') } finally { t.now = now }
  assert.equal((await order(o.id)).state, 'expired'); assert.equal(await held(o.id), 0); assert.equal(await t.free(w.sku.S01!), free, 'the bottle is for sale again')
})
test('a payment that was taken off leaves a screenshot, and its dismissal shows what was really paid', async () => {
  const m = 'ID', w = t.w[m], { o, q } = await t.web(m, [{ sku: w.sku.S02!, qty: 1 }]), part = Math.floor(q.total / 2)
  await pays(m, o.id, part); const shot = await pays(m, o.id, 500, 'screenshot'), much = await t.do(m, 'finance', 'tender.record', { kind: 'transfer', amount: 700, evidence: 'provider_confirmed', reference: 'LOOSE-1', location: w.store })
  assert.equal((await order(o.id)).pay, 'part'); await dismiss(m, shot.id); assert.equal((await order(o.id)).pay, 'part')
  const again = await pays(m, o.id, 500, 'screenshot'), paid = (await t.db.one("SELECT id FROM tender WHERE order_id=? AND state='confirmed'", o.id))!; await t.do(m, 'finance', 'tender.release', { id: paid.id, reason: 'Another order' }); assert.equal((await order(o.id)).pay, 'review')
  await dismiss(m, again.id); assert.equal((await order(o.id)).pay, 'unpaid'); assert.deepEqual(await disagree(t, m), []); assert.ok(much.id)
})
test('a screenshot without an order is dismissed as before', async () => {
  const m = 'MY', loose = await t.do(m, 'finance', 'tender.record', { kind: 'transfer', amount: 900, evidence: 'screenshot', location: t.w[m].store }); await dismiss(m, loose.id); assert.equal(await t.db.one('SELECT 1 FROM tender WHERE id=?', loose.id), null)
})
