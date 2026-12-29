// The next weeks day by day. Each role reads what its own pages show, and nothing that is past, far off or not approved.
import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { open, refuses } from './rig.ts'
import type { Rig } from './rig.ts'
import type { Row } from '../server/core.ts'
import { DAY, dayIn } from '../server/core.ts'

let t: Rig
before(async () => { t = await open() }); after(async () => { await t.close() })
for (const m of ['ID', 'MY'] as const) test(`${m}: what starts, ends and arrives, for each role`, async () => {
  const w = t.w[m], on = (n: number) => dayIn(m, t.now + n * DAY), see = async (who: string, days = '28') => (await t.view(m, who, 'ahead', { days })).items as Row[], of = (l: Row[], ...k: string[]) => l.filter(x => k.includes(x.of) || k.includes(x.kind))
  const promo = async (name: string, from: number, to: number, approve = true) => {
    const d = await t.do(m, 'marketing', 'doc.save', { kind: 'promotion', subject: name, data: { type: 'percent', value: 1000, min_basket: 0, priority: 1, stackable: false, skus: [], exclude: [], channels: ['web'], funded_by: 'seller', starts: on(from), expires: on(to) } }); await t.do(m, 'marketing', 'doc.move', { id: d.id, rev: 1, to: 'review', reason: 'Ready' })
    if (approve) await t.do(m, 'finance', 'doc.move', { id: d.id, rev: 1, to: 'approved', reason: 'Checked' }); return d.id as string
  }
  const near = await promo('near', 3, 10), long = await promo('long', -5, 40), draft = await promo('draft', 4, 6, false)
  const a = await see('marketing'), days = (id: string, l = a) => l.filter(x => x.id === id).map(x => [x.day, x.what])
  assert.deepEqual(days(near), [[on(3), 'starts'], [on(10), 'ends']]); assert.deepEqual(days(long), [], 'began before and ends later than four weeks'); assert.deepEqual(days(draft), [], 'not approved')
  assert.deepEqual(days(long, await see('marketing', '56')), [[on(40), 'ends']]); assert.deepEqual([...a].map(x => x.day), a.map(x => x.day).sort())
  // One price is an entry of its own, and a list that starts on one day is one entry.
  await t.do(m, 'finance', 'price.set', { sku: w.sku.S01, amount: m === 'ID' ? 401000 : 12500, starts: t.now + 5 * DAY, ends: t.now + 9 * DAY, reason: 'Fair' })
  await t.do(m, 'finance', 'price.load', { starts: t.now + 6 * DAY, reason: 'New list', rows: ['S01', 'S02'].map(k => ({ sku: w.sku[k], amount: m === 'ID' ? 500000 : 15000 })) })
  const p = of(await see('finance'), 'price'); assert.deepEqual(p.map(x => [x.day, x.what, x.n]), [[on(5), 'starts', 1], [on(6), 'starts', 2], [dayIn(m, t.now + 9 * DAY - 1), 'ends', 1]]); assert(p[0].name && p[0].amount)
  assert.equal(of(await see('cashier'), 'price', 'promotion', 'po', 'bill').length, 0, 'a cashier reads no prices to come and no orders')
  // Goods that were ordered count until they are here.
  const po = await t.do(m, 'buyer', 'po.save', { supplier: w.doc['supplier.ember'], lines: [{ sku: w.sku.P01, ordered: 10, unit_cost: 1000, schedule: [{ day: on(7), units: 6 }, { day: on(50), units: 4 }] }] }), due = of(await see('warehouse'), 'po'); assert.deepEqual(due.map(x => [x.id, x.day, x.units]), [[po.id, on(7), 6]]); assert(due[0].supplier && !('unit_cost' in due[0]) && !('amount' in due[0]))
  // The last day on sale is 30 days before the date on the bottle. Only stores the person works in are counted.
  await t.db.batch([t.db.q('UPDATE lot SET expiry=? WHERE id=?', t.now + 41 * DAY, w.lot.S01)]); const lot = of(await see('manager'), 'lot').find(x => x.id === w.lot.S01)!; assert.deepEqual([lot.day, lot.what], [on(11), 'lastsale']); assert(lot.units > 0)
  assert.equal(of(await see('finance'), 'lot').length, 0); assert(!JSON.stringify(await t.view(m === 'ID' ? 'MY' : 'ID', 'owner', 'ahead')).includes(near), 'the other country keeps its own')
  await refuses(t.view(m, 'owner', 'ahead', { days: '400' }), 'INPUT')
})
