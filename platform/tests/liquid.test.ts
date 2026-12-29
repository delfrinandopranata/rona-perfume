// A refill sells no product line, but it uses up liquid. What to buy counts it, or the liquid runs out unseen.
import test, { afterEach, beforeEach } from 'node:test'
import assert from 'node:assert/strict'
import { open } from './rig.ts'
import type { Rig } from './rig.ts'
import type { Row } from '../server/core.ts'
import { DAY } from '../server/core.ts'

let t: Rig; beforeEach(async () => { t = await open() }); afterEach(async () => { await t.close() })
const iso = (n: number) => new Date(t.now + n * DAY + 8 * 3600000).toISOString().slice(0, 10)
for (const m of ['ID', 'MY'] as const) test(`R036 R103 ${m}: liquid that refills use up is on the list to buy, for the store that poured it`, async () => {
  const w = t.w[m], row = async () => ((await t.view(m, 'buyer', 'reorder')).items as Row[]).find(x => x.sku === w.sku.R01 && x.location === w.store)
  const lot = (await t.do(m, 'warehouse', 'lot.receive', { location: w.store, sku: w.sku.R01, code: 'LIQ-' + m, ownership: 'own', unit_cost: 3, expiry: iso(700), good: 100, damaged: 0 })).id
  await t.approve(m, 'studio', 'safety', 'lotfile', lot, { batch: 'B', quality: 'pass', retention_sample: 'S', packaging_copy: '1', documents: ['x'] }); await t.do(m, 'safety', 'lot.release', { id: lot, reason: 'Complete' })
  await t.approve(m, 'manager', 'safety', 'refill', w.sku.S01!, { market: m, manufacturer_ok: true, process: 'x', safety_ok: true, location: w.store, evidence: ['x'], expires: iso(300) })
  const fill = async (loss_ul: number) => { const d = await t.do(m, 'adviser', 'doc.save', { kind: 'refill_job', data: { sku: w.sku.S01, bottle_brand: 'own', bottle_ml: 30, condition: 'good', owner_confirmed: true, source_lot: lot, bottle_lot: 'E', measured_ul: 30000, loss_ul, inspection: 'pass' } }); await t.do(m, 'adviser', 'refill.finish', { job: d.id, rev: 1, location: w.store, pass: true, reason: 'Inspected' }); return d.id as string }
  const was = (await row())!; assert.deepEqual([was.free, was.demand, was.suggest], [100, 0, 0], 'enough while nobody refills')
  const first = await fill(0); await fill(500); let r = (await row())!
  assert.deepEqual([r.kind, r.free, r.demand, r.suggest], ['refill', 39, 61, 22], '30 ml and 31 ml with what was spilt, for four weeks'); assert.ok(((await t.view(m, 'buyer', 'reorder')).items as Row[]).every(x => x.sku !== w.sku.R01 || x.location === w.store || !x.demand), 'no other place poured any')
  await t.do(m, 'adviser', 'doc.move', { id: first, rev: 1, to: 'closed', reason: 'Collected' }); assert.equal((await row())!.demand, 61, 'a collected bottle still counts, once')
  const po = await t.do(m, 'buyer', 'po.save', { supplier: w.doc['supplier.ember'], lines: [{ sku: w.sku.R01, ordered: 20, unit_cost: 3 }] }); r = (await row())!; assert.deepEqual([r.incoming, r.suggest], [20, 2], 'what is on order is taken off'); assert.ok(po.id)
  t.now += 29 * DAY; assert.equal((await row())!.demand, 0, 'refills of longer ago no longer count')
})
