// The paper of a purchase order: what the supplier reads, and nothing from inside the company.
import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { open, refuses } from './rig.ts'
import type { Rig } from './rig.ts'
import { DAY, dayIn } from '../server/core.ts'
import type { Row } from '../server/core.ts'

let t: Rig
before(async () => { t = await open() }); after(async () => { await t.close() })
for (const m of ['ID', 'MY'] as const) test(`${m}: a purchase order on paper`, async () => {
  const w = t.w[m], supplier = w.doc['supplier.ember'], sku = w.sku.P01!, see = (id: string, who = 'buyer') => t.view(m, who, 'purchasing.paper', { id }) as Promise<Row>, on = (n: number) => dayIn(m, t.now + n * DAY)
  const id = (await t.do(m, 'buyer', 'po.save', { supplier, terms: '30 days', lines: [{ sku, ordered: 10, unit_cost: 1100, schedule: [{ day: on(20), units: 4 }, { day: on(9), units: 6 }] }] })).id as string
  const x = await see(id), o = ((await t.view(m, 'buyer', 'purchasing', {})).orders as Row[]).find(r => r.id === id)!; assert.deepEqual([x.number, x.rev, x.changed, x.terms, x.units, x.total, x.lapsed], [o.number, 1, null, '30 days', 10, 11000, false]); assert.equal(x.placed, t.now); assert.ok(x.supplier && x.buyer.name)
  assert.deepEqual(x.items.map((r: Row) => [r.id, r.qty, r.unit, r.sum, r.schedule]), [[sku, 10, 1100, 11000, [{ day: on(9), units: 6 }, { day: on(20), units: 4 }]]])
  // The warehouse comes first, and a place brings its address once somebody wrote one.
  assert.equal(x.places[0].id, w.warehouse); assert.equal(x.places.find((l: Row) => l.id === w.store).street, null); const staff = (await t.db.one('SELECT id FROM staff WHERE entity=? LIMIT 1', w.entity))!.id
  await t.db.batch([t.db.q('INSERT INTO store_place(entity,location,street,near,phone,staff,at) VALUES(?,?,?,NULL,?,?,?)', w.entity, w.store, 'Jalan Contoh 1', '+62 0', staff, t.now)]); assert.equal((await see(id)).places.find((l: Row) => l.id === w.store).street, 'Jalan Contoh 1')
  // A changed order says that it replaces the one before. Its reason stays inside.
  await t.do(m, 'buyer', 'po.save', { id, rev: 1, supplier, terms: '30 days', reason: 'SECRET-REASON', lines: [{ sku, ordered: 12, unit_cost: 1000 }] }); await t.do(m, 'finance', 'po.invoice', { po: id, number: 'SECRET-BILL', amount: 5000 }).catch(() => t.do(m, 'buyer', 'po.invoice', { po: id, number: 'SECRET-BILL', amount: 5000 }))
  const y = await see(id, 'finance'); assert.deepEqual([y.rev, y.changed, y.total, y.items[0].schedule], [2, t.now, 12000, []]); assert.doesNotMatch(JSON.stringify(y), /SECRET|received|house|evidence/)
  for (const who of ['warehouse', 'cashier', 'manager']) await refuses(see(id, who), 'FORBIDDEN'); await refuses(t.view(m === 'ID' ? 'MY' : 'ID', 'buyer', 'purchasing.paper', { id }), 'PO')
  // The end of a supplier's approval is said, and an order given up can't be printed.
  const doc = await t.db.one('SELECT expires FROM doc WHERE id=?', supplier); await t.db.batch([t.db.q('UPDATE doc SET expires=? WHERE id=?', t.now, supplier)]); assert.equal((await see(id)).lapsed, true); await t.db.batch([t.db.q('UPDATE doc SET expires=? WHERE id=?', doc!.expires, supplier)])
  await t.do(m, 'buyer', 'po.close', { id, reason: 'Given up' }); await refuses(see(id), 'TRANSITION')
})
