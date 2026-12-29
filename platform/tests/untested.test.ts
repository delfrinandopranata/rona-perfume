// Which scents a store has ready to sell that nobody can smell there.
import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { open, refuses } from './rig.ts'
import { staff } from '../tools/seed.ts'
import type { Rig } from './rig.ts'
import type { Row } from '../server/core.ts'

let t: Rig
before(async () => { t = await open() }); after(async () => { await t.close() })
for (const m of ['ID', 'MY'] as const) test(`${m}: a scent leaves the list with its tester and comes back without it`, async () => {
  const w = t.w[m], see = async (who = 'adviser') => (await t.view(m, who, 'untested')).items as Row[], pagi = (rows: Row[]) => rows.find(x => x.id === `${w.store}:${w.scent.pagi}`)
  const a = await see(), x = pagi(a)!; assert(x.name && x.store && x.units > 0); assert.equal((x.lots as Row[]).reduce((n, l) => n + l.units, 0), x.units); assert(x.lots.some((l: Row) => l.id === w.lot.S01)); assert(!a.some(i => i.id.endsWith(w.scent.trio)), 'a kit has no tester'); assert(a.every(i => !i.id.startsWith(w.warehouse)), 'nobody smells anything in a warehouse')
  const id = (await t.do(m, 'adviser', 'tester.open', { location: w.store, lot: w.lot.S01, check_days: 30 })).id; assert.equal(pagi(await see()), undefined); assert.equal((await see()).length, a.length - 1, 'only this scent')
  await t.do(m, 'adviser', 'tester.close', { id, outcome: 'Empty' }); assert.equal(pagi(await see())!.units, x.units - 1)
  // A tester of a lot on hold has to come off the shelf, so the bottles of the good lot have none again.
  const bad = (await t.do(m, 'warehouse', 'lot.receive', { location: w.store, sku: w.sku.S01, code: 'UT-1', ownership: 'own', unit_cost: 1001, expiry: '2028-06-01', good: 3, damaged: 0 })).id as string; assert.equal(pagi(await see())!.units, x.units - 1, 'not released yet')
  await t.approve(m, 'studio', 'safety', 'lotfile', bad, { batch: 'B', quality: 'pass', retention_sample: 'S', packaging_copy: '1', documents: ['x'] }); await t.do(m, 'safety', 'lot.release', { id: bad, reason: 'Complete' }); assert.equal(pagi(await see())!.units, x.units + 2)
  await t.do(m, 'manager', 'tester.open', { location: w.store, lot: bad, check_days: 30 }); assert.equal(pagi(await see()), undefined); await t.do(m, 'safety', 'lot.hold', { id: bad, reason: 'Complaint' }); const y = pagi(await see())!; assert.equal(y.units, x.units - 1); assert(!y.lots.some((l: Row) => l.id === bad))
  await refuses(t.view(m, 'care', 'untested'), 'FORBIDDEN')
})
test('a store sees only its own shelves', async () => {
  const w = t.w.ID; w.who.away = await staff(t.env, w.entity, 'id.away', [['adviser', w.second!]], t.now); assert(((await t.view('ID', 'away', 'untested')).items as Row[]).every(x => x.location === w.second))
})
