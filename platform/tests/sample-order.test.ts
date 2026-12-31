// A sample that goes with an order belongs to that order: the number is checked, a recall leads to the buyer, and a later purchase counts as one after a sample.
import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { open, refuses } from './rig.ts'
import type { Rig } from './rig.ts'
import type { Row } from '../server/core.ts'

let t: Rig
before(async () => { t = await open() }); after(async () => { await t.close() })
for (const m of ['ID', 'MY'] as const) test(`[R091 R088] ${m}: a sample given with an order names a real order and leads to it`, async () => {
  const w = t.w[m], number = async (id: string) => (await t.db.one('SELECT number FROM orders WHERE id=?', id))!.number as string, sale = await t.sale(m, w.sku.S01!, 1), mine = await number(sale.id)
  const give = (order: string | undefined, sku = w.sku.V01!, ref = 'visit-' + (order ?? '').trim()) => t.do(m, 'adviser', 'sample.give', { location: w.store, sku, ref, subject: ref, ...(order ? { order } : {}) })
  // Each company counts its own orders, so the number of the other country has to be one that this country has not reached.
  const far = m === 'ID' ? 'MY' : 'ID', other = m === 'ID' ? 'R-900001' : 'R-900002'; await t.db.batch([t.db.q('UPDATE orders SET number=? WHERE id=?', other, (await t.sale(far, t.w[far].sku.S01!, 1)).id)])
  await refuses(give('NOPE-1'), 'ORDER'); await refuses(give(other), 'ORDER'); await give(' ' + mine.toLowerCase() + ' '); await give(undefined, w.sku.V01!, 'visit-plain')
  const s = await t.db.all('SELECT ref,subject FROM sample_event WHERE entity=? ORDER BY ref', w.entity); assert.deepEqual(s.map(x => x.ref).sort(), [mine, 'visit-plain'].sort())
  await refuses(give(mine), 'DUPLICATE')
  const lot = (await t.db.one("SELECT lot FROM sample_event WHERE entity=? AND ref=?", w.entity, mine))!.lot as string, r = await t.do(m, 'safety', 'recall.open', { lot, reason: 'Wrong oil' }), items = (await t.view(m, 'safety', 'recall', { id: r.id })).items as Row[], of = (ref: string) => items.find(i => i.visit === ref)!
  assert.deepEqual([of(mine).number, of(mine).order_id], [mine, sale.id]); assert.equal(of('visit-plain').number, null)
})
test('[R088] a buyer who got a sample with an earlier order counts as sampled, and that earlier order does not', async () => {
  const w = t.w.ID, buy = async () => { const a = await t.web('ID', [{ sku: w.sku.S02 ?? w.sku.S01!, qty: 1 }], {}, { name: 'Sari', contact: 'sari@example.test', contact_kind: 'email' }); await t.db.batch([t.db.q("UPDATE orders SET state='done',pay='paid' WHERE id=?", a.o.id), t.db.q('UPDATE order_line SET fulfilled=qty WHERE order_id=?', a.o.id)]); return (await t.db.one('SELECT id,number,customer FROM orders WHERE id=?', a.o.id))! }
  const one = await buy(), two = await buy(); await t.db.batch([t.db.q('UPDATE orders SET customer=? WHERE id=?', one.customer, two.id)]); const units = async () => ((await t.view('ID', 'finance', 'margin')).cohort as Row[]).find(g => g.id === 'sampled' || g.name === 'sampled' || g.key === 'sampled')?.units ?? 0
  assert.equal(await units(), 0); await t.do('ID', 'adviser', 'sample.give', { location: w.store, sku: w.sku.V02!, ref: 'v', subject: 'v', order: one.number }); assert.equal(await units(), 1)
})
