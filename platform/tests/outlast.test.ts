// Lots that will not sell out before they get too close to their expiry date.
import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { open, refuses } from './rig.ts'
import { staff } from '../tools/seed.ts'
import type { Rig } from './rig.ts'
import type { Row } from '../server/core.ts'
import { DAY } from '../server/core.ts'

let t: Rig, n = 0
before(async () => { t = await open() }); after(async () => { await t.close() })
type M = 'ID' | 'MY'
const see = (m: M, who = 'buyer') => t.view(m, who, 'outlast'), row = async (m: M, lot: string) => ((await see(m)).items as Row[]).find(r => r.lot === lot)
const ends = (lot: string, days: number) => t.db.batch([t.db.q('UPDATE lot SET expiry=? WHERE id=?', t.now + days * DAY, lot)]), old = (m: M) => t.db.batch([t.db.q('UPDATE lot SET received_at=? WHERE entity=?', t.now - 200 * DAY, t.w[m].entity)])
const sold = async (m: M, sku: string, qty: number, ago: number, returned = 0) => { const id = 'os_' + ++n, w = t.w[m]; await t.db.batch([
  t.db.q("INSERT INTO orders(id,entity,number,channel,origin,location,fulfil,day,currency,total,state,pay,person,at) VALUES(?,?,?,'pos','pos',?,'counter','2026-12-09',?,0,'done','paid','test',?)", 'or' + id, w.entity, 'O-' + id, w.second ?? w.store, m === 'ID' ? 'IDR' : 'MYR', t.now - ago * DAY),
  t.db.q("INSERT INTO order_line(id,entity,order_id,sku,qty,fulfilled,returned,unit,net,snapshot) VALUES(?,?,?,?,?,?,?,1,0,'{}')", 'ol' + id, w.entity, 'or' + id, sku, qty, qty, returned)]) }

for (const m of ['ID', 'MY'] as M[]) test(`${m}: what is left over follows from the pace, the date and the lots that go first`, async () => {
  const w = t.w[m], lot = w.lot.S01!, sku = w.sku.S01!; assert.deepEqual((await see(m)).items, [], 'the example goods last for years'); await old(m)
  const units = (await t.db.one("SELECT sum(qty) n FROM stock WHERE lot=? AND bucket='available'", lot))!.n as number, cost = (await t.db.one('SELECT unit_cost c FROM lot WHERE id=?', lot))!.c as number; assert(units > 5)
  await ends(lot, 60); let x = (await row(m, lot))!; assert.deepEqual([x.left, x.units, x.month, x.value], [units, units, 0, units * cost], 'nobody buys it')
  // Nine kept in 90 days are three in the 30 days that are left. The tenth came back, and an old sale says nothing.
  await sold(m, sku, 10, 20, 1); await sold(m, sku, 50, 100); x = (await row(m, lot))!; assert.deepEqual([x.left, x.month], [units - 3, 3]); assert.equal((await see(m)).units, units - 3); assert.equal((await see(m)).value, (units - 3) * cost)
  await ends(lot, 29); assert.equal((await row(m, lot))!.left, units, 'its last day on the shelf is over'); await ends(lot, 366); assert.equal(await row(m, lot), undefined, 'more than a year')
  // The lot that ends first takes the sales. The next one only gets what is left of them.
  const next = (await t.do(m, 'warehouse', 'lot.receive', { location: w.warehouse, sku, code: 'OS-' + ++n, ownership: 'own', unit_cost: 1000, expiry: '2028-12-31', good: 10, damaged: 0 })).id as string
  await ends(lot, 60); await ends(next, 90); assert.equal(await row(m, next), undefined, 'not released, so not for sale'); await t.approve(m, 'studio', 'safety', 'lotfile', next, { batch: 'X', quality: 'pass', retention_sample: 'Shelf A', packaging_copy: 'Edition 1', documents: ['Synthetic certificate'] }); await t.do(m, 'safety', 'lot.release', { id: next, reason: 'Checked' })
  assert.deepEqual([(await row(m, lot))!.left, (await row(m, next))!.left], [units - 3, 7], 'six sell by then, three of them from the first lot'); assert.deepEqual((await row(m, next))!.places.map((p: Row) => p.units), [10])
  await sold(m, sku, 3000, 5); assert.equal(await row(m, lot), undefined); assert.equal(await row(m, next), undefined)
  const plain = await see(m, 'warehouse'); assert.equal(plain.value, undefined); assert(!JSON.stringify(plain).includes('unit_cost')); await refuses(see(m, 'cashier'), 'FORBIDDEN')
})
test('a sold set counts for the vials inside it, and a manager of one store does not read company figures', async () => {
  const m = 'ID', w = t.w[m], part = (await t.db.one("SELECT r.kit,r.component,r.units,l.id lot FROM recipe r JOIN lot l ON l.sku=r.component AND l.state='released' JOIN stock s ON s.lot=l.id AND s.bucket='available' AND s.qty>0 WHERE r.entity=? AND r.edition=(SELECT max(edition) FROM recipe q WHERE q.entity=r.entity AND q.kit=r.kit) LIMIT 1", w.entity))!
  await ends(part.lot, 60); const was = (await row(m, part.lot))!; assert.equal(was.month, 0); await sold(m, part.kit, 9, 10); assert.equal((await row(m, part.lot))!.left, was.left - Math.min(was.left, 3 * part.units))
  w.who.away = await staff(t.env, w.entity, 'id.away', [['manager', w.second!]], t.now); await refuses(see(m, 'away'), 'COMPANY_ONLY')
})
