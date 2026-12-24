// Market dossiers, sales holds, purchase orders and supplier returns, on a real D1 engine.
import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { open, refuses } from './rig.ts'
import type { Rig } from './rig.ts'

let t: Rig
before(async () => { t = await open() })
after(async () => { await t.close() })
const stock = (sku: string, extra: object) => t.do('ID', 'warehouse', 'lot.receive', { location: t.w.ID.store, sku, code: 'PT-' + Math.random().toString(36).slice(2, 8), good: 2, damaged: 0, ...extra })

test('R032 suspending the current dossier stops sales even when an older one was approved', async () => {
  const w = t.w.ID, sku = w.sku.S03 ?? w.sku.S02, old = (await t.db.one("SELECT * FROM doc WHERE entity=? AND kind='dossier.ID' AND subject=? AND state='approved'", w.entity, sku))!
  const next = await t.approve('ID', 'studio', 'safety', 'dossier.ID', sku, JSON.parse(old.data))
  const approved = async () => (await t.db.all("SELECT id FROM doc WHERE entity=? AND kind='dossier.ID' AND subject=? AND state='approved'", w.entity, sku)).map(d => d.id)
  assert.deepEqual(await approved(), [next]); assert(await t.db.one("SELECT 1 FROM doc_rev WHERE id=? AND state='retired'", old.id)); assert((await t.web('ID', [{ sku, qty: 1 }])).o.id)
  await t.do('ID', 'safety', 'doc.move', { id: next, rev: (await t.db.one('SELECT rev FROM doc WHERE id=?', next))!.rev, to: 'suspended', reason: 'Label recalled' })
  await refuses(t.web('ID', [{ sku, qty: 1 }]), 'NOT_AVAILABLE')
})

test('R032 a sales hold must name something that exists', async () => {
  const hold = (scope: string, target: string) => t.do('ID', 'safety', 'switch.set', { scope, target, state: 'held', reason: 'Check' })
  await refuses(hold('sku', 'sk_typo'), 'TARGET'); await refuses(hold('house', 'ho_typo'), 'TARGET'); await refuses(hold('sku', t.w.MY.sku.S01), 'TARGET'); await refuses(hold('capability', 'sale'), 'TARGET')
  await hold('capability', 'messaging'); await hold('sku', t.w.ID.sku.S01); await refuses(t.web('ID', [{ sku: t.w.ID.sku.S01, qty: 1 }]), 'NOT_AVAILABLE')
})

test('R026 a purchase order the supplier will not finish is closed and leaves reorder advice', async () => {
  const w = t.w.ID, sku = w.sku.P01, po = await t.do('ID', 'buyer', 'po.save', { supplier: w.doc['supplier.ember'], lines: [{ sku, ordered: 12, unit_cost: 400000 }] })
  const got = { ownership: 'purchased', po: po.id }, incoming = async () => (await t.view('ID', 'buyer', 'reorder')).items.find((x: any) => x.sku === sku && x.location === w.store).incoming
  await stock(sku, got); const before = await incoming()
  await refuses(t.do('ID', 'cashier', 'po.close', { id: po.id, reason: 'Out of stock' }), 'FORBIDDEN')
  assert.deepEqual(await t.do('ID', 'buyer', 'po.close', { id: po.id, reason: 'Out of stock' }), { id: po.id, state: 'closed', short: 10 })
  assert.equal(before - await incoming(), 10); await refuses(stock(sku, got), 'PO'); await refuses(t.do('ID', 'buyer', 'po.close', { id: po.id, reason: 'Again' }), 'PO')
  const none = await t.do('ID', 'buyer', 'po.save', { supplier: w.doc['supplier.ember'], lines: [{ sku, ordered: 3, unit_cost: 1 }] })
  assert.equal((await t.do('ID', 'buyer', 'po.close', { id: none.id, reason: 'Wrong supplier' })).state, 'cancelled')
})

test('R028 goods are owed to, and go back to, a supplier that exists', async () => {
  const w = t.w.ID
  await refuses(stock(w.sku.P01, { ownership: 'consignment', supplier: 'dc_typo', unit_cost: 1000 }), 'SUPPLIER')
  assert((await stock(w.sku.P01, { ownership: 'consignment', supplier: w.doc['supplier.ember'], unit_cost: 1000 })).id)
  await refuses(t.do('ID', 'warehouse', 'stock.move', { lot: w.lot.S02, location: w.store, from: 'available', to: 'supplier_return', qty: 1, reason: 'Back' }), 'OWNERSHIP')
})

test('every journal balances and no stock is negative', () => t.balanced())
test('R036 a recount replaces only the waiting count of the same person', async () => {
  const w = t.w.ID, count = (who: string, counted: number) => t.do('ID', who, 'count.submit', { location: w.store, lot: w.lot.S01, counted }), open = async () => (await t.db.all("SELECT counted FROM stock_count WHERE lot=? AND state='open' ORDER BY counted", w.lot.S01)).map(x => x.counted)
  await count('warehouse', 1); await count('manager', 2); assert.deepEqual(await open(), [1, 2]); await count('warehouse', 3); assert.deepEqual(await open(), [2, 3])
})
