// A recall says where its units are now, and a lot is on one running recall at a time.
import test, { afterEach, beforeEach } from 'node:test'
import assert from 'node:assert/strict'
import { open, refuses } from './rig.ts'
import type { Rig } from './rig.ts'

let t: Rig; beforeEach(async () => { t = await open() }); afterEach(async () => { await t.close() })
type M = 'ID' | 'MY'
const recall = (m: M, lot: string) => t.do(m, 'safety', 'recall.open', { lot, reason: 'Leak' })
const now = async (m: M, id: string) => (await t.view(m, 'safety', 'recall', { id })).now
const held = async (m: M, id: string) => (await t.view(m, 'safety', 'recalls')).items.find((r: any) => r.id === id).held
const decide = async (m: M, id: string) => { for (const i of (await t.view(m, 'safety', 'recall', { id })).items) if (i.state === 'open' || !i.decision) await t.do(m, 'safety', 'recall.resolve', { recall: id, kind: i.kind, target: i.target, decision: 'To be destroyed', state: 'resolved' }) }

for (const m of ['ID', 'MY'] as const) test(`R091 R092 ${m}: a recall counts what is still held, destroyed and sent back since it began, also after it is closed`, async () => {
  const w = t.w[m], lot = w.lot.S01!, at = (from: string, to: string, qty: number) => ({ lot, location: w.store, from, to, qty, reason: 'Checked' })
  await t.do(m, 'warehouse', 'stock.move', at('available', 'damaged', 2)); await t.do(m, 'warehouse', 'stock.move', at('damaged', 'disposed', 1)); t.now += 1000
  const n = (await t.db.one("SELECT sum(qty) n FROM stock WHERE lot=? AND bucket IN ('available','damaged','tester','quarantine')", lot))!.n as number, r = (await recall(m, lot)).id
  let x = await now(m, r); assert.deepEqual([x.held, x.destroyed, x.returned], [n, 0, 0], 'a unit broken before the recall is not part of it'); assert.equal(x.rows.reduce((a: number, y: any) => a + y.qty, 0), n); assert.deepEqual(x.rows.filter((y: any) => y.location === w.store).map((y: any) => y.bucket).sort(), ['damaged', 'recall'])
  // Only goods from a supplier can go back.
  await t.db.batch([t.db.q("UPDATE lot SET ownership='consignment' WHERE id=?", lot)]); await t.dual(m, 'warehouse', 'safety', 'stock.move', at('recall', 'disposed', 2)); await t.dual(m, 'warehouse', 'safety', 'stock.move', at('recall', 'supplier_return', 1))
  await decide(m, r); const c = await t.do(m, 'safety', 'recall.close', { id: r, preventive: 'New pump' }); await t.do(m, 'owner', 'approval.decide', { id: c.pending, accept: true, reason: 'Agreed' })
  x = await now(m, r); assert.deepEqual([x.held, x.destroyed, x.returned], [n - 3, 2, 1]); assert.equal(await held(m, r), n - 3)
})
test('R091 a set that holds the recalled vial counts with it', async () => {
  const w = t.w.ID, r = (await recall('ID', w.lot.V01!)).id, x = await now('ID', r), lots = new Set(x.rows.map((y: any) => y.lot)); assert.ok(lots.has(w.lot.V01)); assert.ok(lots.has(w.lot.D01), 'the assembled set')
  assert.equal(await held('ID', r), x.held)
})
test('R091 a lot that a running recall covers can not be recalled again, so nobody is on two lists', async () => {
  const w = t.w.ID, r = (await recall('ID', w.lot.V01!)).id; await refuses(recall('ID', w.lot.V01!), 'RECALLED'); await refuses(recall('ID', w.lot.D01!), 'RECALLED')
  await recall('ID', w.lot.S01!); await t.db.batch([t.db.q("UPDATE recall SET state='closed' WHERE id=?", r)]); await recall('ID', w.lot.V01!)
  const both = await Promise.allSettled([recall('ID', w.lot.S02!), recall('ID', w.lot.S02!)]); assert.equal(both.filter(b => b.status === 'fulfilled').length, 1); assert.equal((await t.db.one('SELECT count(*) n FROM recall WHERE lot=?', w.lot.S02!))!.n, 1)
})
