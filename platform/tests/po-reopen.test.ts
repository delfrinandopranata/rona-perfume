// A supplier sends the rest after all, although the order was closed. The order is opened again, so that the goods and the bill stay on it.
import test, { afterEach, beforeEach } from 'node:test'
import assert from 'node:assert/strict'
import { open, refuses } from './rig.ts'
import type { Rig } from './rig.ts'
import type { Row } from '../server/core.ts'
import { DAY, dayIn } from '../server/core.ts'

let t: Rig; beforeEach(async () => { t = await open() }); afterEach(() => t.close())
type M = 'ID' | 'MY'
const order = async (m: M, ordered = 10) => (await t.do(m, 'buyer', 'po.save', { supplier: t.w[m].doc['supplier.ember'], lines: [{ sku: t.w[m].sku.P01, ordered, unit_cost: 1000, min_units: 1, schedule: [{ day: dayIn(m, t.now + 9 * DAY), units: ordered }] }] })).id as string
const come = (m: M, po: string, good: number, code: string) => t.do(m, 'warehouse', 'lot.receive', { location: t.w[m].warehouse, sku: t.w[m].sku.P01, code, po, ownership: 'purchased', expiry: dayIn(m, t.now + 700 * DAY), good, damaged: 0 })
const close = (m: M, id: string) => t.do(m, 'buyer', 'po.close', { id, reason: 'No more comes' }), again = (m: M, id: string, who = 'buyer') => t.do(m, who, 'po.reopen', { id, reason: 'The rest comes after all' })
const see = async (m: M, id: string) => ((await t.view(m, 'buyer', 'purchasing')).orders as Row[]).find(o => o.id === id)!
const incoming = async (m: M) => (await t.db.one("SELECT COALESCE(sum(l.ordered-l.received),0) n FROM po p JOIN po_line l ON l.po=p.id WHERE p.entity=? AND p.state='open'", t.w[m].entity))!.n as number
for (const m of ['ID', 'MY'] as const) test(`${m}: a closed order is opened again and takes the rest`, async () => {
  const id = await order(m); await refuses(again(m, id), 'PO'); await come(m, id, 4, 'RO-1'); const due = await incoming(m); await close(m, id); await refuses(come(m, id, 6, 'RO-2'), 'PO'); assert.equal(await incoming(m), due - 6)
  const was = (await see(m, id)).rev; await again(m, id); assert.equal(await incoming(m), due); const o = await see(m, id); assert.deepEqual([o.state, o.rev], ['open', was + 1]); const last = (await t.db.one('SELECT state,body,reason FROM po_rev WHERE po=? ORDER BY rev DESC LIMIT 1', id))!; assert.deepEqual([last.state, last.reason, JSON.parse(last.body).lines[0].ordered], ['open', 'The rest comes after all', 10])
  await come(m, id, 6, 'RO-2'); assert.equal((await see(m, id)).state, 'closed'); await refuses(again(m, id), 'PO_FULL')
})
test('a cancelled order comes back as it was', async () => { const id = await order('ID'); await close('ID', id); assert.equal((await see('ID', id)).state, 'cancelled'); await again('ID', id, 'manager'); const o = await see('ID', id); assert.deepEqual([o.state, o.lines[0].ordered, o.lines[0].received], ['open', 10, 0]) })
test('no order comes back for a supplier without approval or a product that is no longer sold', async () => {
  const id = await order('ID'), w = t.w.ID; await close('ID', id); await refuses(again('ID', id, 'cashier'), 'FORBIDDEN'); await refuses(again('MY', id), 'PO')
  await t.db.q("UPDATE doc SET expires=? WHERE id=?", t.now - DAY, w.doc['supplier.ember']).run(); await refuses(again('ID', id), 'SUPPLIER_LAPSED'); await t.db.q("UPDATE doc SET expires=? WHERE id=?", t.now + 90 * DAY, w.doc['supplier.ember']).run()
  await t.db.q("UPDATE sku SET state='retired' WHERE id=?", w.sku.P01).run(); await refuses(again('ID', id), 'SKU_RETIRED')
})
test('two people who open it at once do it once', async () => { const id = await order('MY'); await close('MY', id); const out = await Promise.allSettled([again('MY', id), again('MY', id, 'manager')]); assert.equal(out.filter(o => o.status === 'fulfilled').length, 1); assert.equal((await t.db.one("SELECT count(*) n FROM po_rev WHERE po=? AND state='open'", id))!.n, 2) })
