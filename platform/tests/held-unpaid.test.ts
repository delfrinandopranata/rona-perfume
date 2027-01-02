// A recall put an order on hold that nobody had paid yet. An order on hold never ran out, so its other bottles stayed reserved long after the last day to pay that the customer was shown.
import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { open } from './rig.ts'
import type { Rig } from './rig.ts'
import { sweep } from '../server/jobs.ts'
import { disagree } from './days.ts'

let t: Rig
before(async () => { t = await open() }); after(async () => { await t.close() })
const order = (id: string) => t.db.must('ORDER', 'SELECT state,pay,expires,owing FROM orders WHERE id=?', id), held = async (id: string) => (await t.db.one("SELECT COALESCE(sum(qty),0) n FROM hold WHERE order_id=? AND state IN ('held','picked')", id))!.n
const at = async (now: number, f: () => Promise<unknown>) => { const was = t.now; t.now = now; try { await f() } finally { t.now = was } }
const units = async (lot: string, bucket: string) => (await t.db.one('SELECT COALESCE(sum(qty),0) n FROM stock WHERE lot=? AND bucket=?', lot, bucket))!.n

for (const m of ['ID', 'MY'] as const) test(`${m}: an unpaid order on hold runs out on its last day, and its good bottles are for sale again`, async () => {
  const w = t.w[m], free = await t.free(w.sku.S01!), both = [{ sku: w.sku.S01!, qty: 1 }, { sku: w.sku.S02!, qty: 1 }], { o } = await t.web(m, both), { o: paid, q } = await t.web(m, both); await t.pay(m, paid.id, q.total)
  await t.do(m, 'safety', 'recall.open', { lot: w.lot.S02!, reason: 'Leak' }); assert.deepEqual([(await order(o.id)).state, (await order(paid.id)).state], ['held', 'held']); const back = await units(w.lot.S02!, 'recall'), end = (await order(o.id)).expires
  await at(end - 1, () => sweep(t.env, t.now, 'NORMAL')); assert.equal((await order(o.id)).state, 'held', 'it still has time')
  await at(end, () => sweep(t.env, t.now, 'NORMAL')); assert.equal((await order(o.id)).state, 'expired'); assert.equal(await held(o.id), 0)
  assert.equal((await order(paid.id)).state, 'held', 'a paid order waits for the store'); assert.equal(await held(paid.id), 2)
  assert.equal(await t.free(w.sku.S01!), free - 1, 'only the paid order keeps its bottle'); assert.equal(await units(w.lot.S02!, 'recall'), back + 1, 'the recalled bottle stays with the recall'); assert.deepEqual(await disagree(t, m), [])
  assert.equal((await t.db.one("SELECT count(*) n FROM audit WHERE op='order.expire' AND object=?", o.id))!.n, 1)
})
test('a part that was paid for an order on hold is owed back once it runs out', async () => {
  const m = 'ID', w = t.w[m], { o } = await t.web(m, [{ sku: w.sku.S03!, qty: 1 }]); await t.pay(m, o.id, 1000); await t.do(m, 'safety', 'recall.open', { lot: w.lot.S03!, reason: 'Leak' }); assert.deepEqual([(await order(o.id)).state, (await order(o.id)).pay], ['held', 'part'])
  await at((await order(o.id)).expires, () => sweep(t.env, t.now, 'NORMAL')); assert.deepEqual([(await order(o.id)).state, (await order(o.id)).owing], ['expired', 1000]); assert.deepEqual(await disagree(t, m), [])
})
