// What became of the discovery sets: a bottle, a bottle on its way, one that came back, an open credit or a lapsed one.
import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { open, refuses } from './rig.ts'
import type { Rig } from './rig.ts'
import { CREDIT_LIFE, creditCode } from '../server/books.ts'
import { DAY, dayIn } from '../server/core.ts'
import type { Row } from '../server/core.ts'
import { endOf } from '../server/sets.ts'

let t: Rig
before(async () => { t = await open() }); after(async () => { await t.close() })
for (const m of ['ID', 'MY'] as const) test(`${m}: each set counts once, where it stands`, async () => {
  const w = t.w[m], see = (who = 'finance') => t.view(m, who, 'sets') as Promise<Row>, was = await see(), diff = async () => { const x = await see(); return ['sold', 'bottle', 'coming', 'back', 'open', 'lapsed'].map(k => x[k] - was[k]) }
  const set = async () => { const o = await t.sale(m, w.sku.D01); return { ...o, benefit: (await t.db.one('SELECT id FROM benefit WHERE source_order=?', o.id))!.id as string } }
  const use = async (b: string, sku = w.sku.S01) => { const lines = [{ sku, qty: 1 }], credit = await creditCode(t.env, b), shift = (await t.view(m, 'cashier', 'till')).shift.id, q = await t.view(m, 'cashier', 'price', { lines: JSON.stringify(lines), credit }); return { ...(await t.do(m, 'cashier', 'pos.sale', { shift, lines, expect: q.total, credit, tenders: [{ kind: 'cash', amount: q.total }] })), total: q.total } }
  const a = await set(), b = await set(), c = await set(), back = await set(); assert.deepEqual(await diff(), [4, 0, 0, 0, 4, 0])
  const paid = await use(a.benefit); assert.deepEqual(await diff(), [4, 1, 0, 0, 3, 0]); let x = await see(); assert.equal(x.sales - was.sales, paid.total, 'what the customer paid, after the credit')
  await t.sale(m, w.sku.S01); assert.deepEqual(await diff(), [4, 1, 0, 0, 3, 0], 'a bottle without the credit is not tied to a set')
  const scent = (x.scents as Row[]).find(s => s.id === w.scent.pagi)!; assert.ok(scent.n >= 1 && scent.sales >= paid.total)
  assert.equal((x.months as Row[])[0]!.ym, dayIn(m, t.now).slice(0, 7)); for (const list of ['months', 'kits']) for (const k of ['sold', 'bottle', 'open', 'sales']) assert.equal((x[list] as Row[]).reduce((n, r) => n + r[k], 0), x[k])
  // The credit of an old set ran out, and a set from more than a year ago is not in the list.
  await t.db.batch([t.db.q('UPDATE benefit SET expires=? WHERE id=?', t.now - 1, b.benefit)]); assert.deepEqual(await diff(), [4, 1, 0, 0, 2, 1])
  await t.db.batch([t.db.q('UPDATE benefit SET expires=? WHERE id=?', t.now - 366 * DAY + CREDIT_LIFE, b.benefit)]); assert.deepEqual(await diff(), [3, 1, 0, 0, 2, 0])
  // The bottle comes back: the credit stays spent, but no bottle was sold.
  const send = async (o: Row) => { const h = (await t.db.one('SELECT * FROM hold WHERE order_id=?', o.id))!, r = await t.do(m, 'cashier', 'rma.open', { order: o.id, line: h.line, qty: 1, reason: 'Changed mind', seal: 'sealed' }); await t.do(m, 'warehouse', 'rma.receive', { id: r.id, lot: h.lot, location: w.store, seal: 'sealed' }) }
  await send(paid); assert.deepEqual(await diff(), [3, 0, 0, 1, 2, 0]); assert.equal((await see()).sales, was.sales)
  await send(back); assert.deepEqual(await diff(), [2, 0, 0, 1, 1, 0], 'a set that came back was not sold')
  // A bottle bought ten days after its set.
  await t.db.batch([t.db.q('UPDATE benefit SET expires=expires-? WHERE id=?', 10 * DAY, c.benefit)]); await use(c.benefit); x = await see(); assert.equal(x.days, 10); assert.ok(!JSON.stringify(x).includes(c.benefit), 'no credit is named')
  for (const who of ['buyer', 'studio', 'owner']) assert.deepEqual(await see(who), x); await refuses(see('manager'), 'COMPANY_ONLY'); for (const who of ['cashier', 'adviser', 'warehouse', 'care']) await refuses(see(who), 'FORBIDDEN')
})
test('a bottle that waits is neither a sale nor a lapsed credit', () => {
  const on = { state: 'redeemed', qty: 1, fulfilled: 0, returned: 0, cancelled: 0, expires: 5 }
  assert.equal(endOf(on, 9), 'coming'); assert.equal(endOf({ ...on, cancelled: 1 }, 9), 'lapsed'); assert.equal(endOf({ ...on, state: 'granted' }, 5), 'lapsed'); assert.equal(endOf({ ...on, state: 'granted' }, 4), 'open'); assert.equal(endOf({ ...on, state: 'expired' }, 4), 'lapsed')
})
