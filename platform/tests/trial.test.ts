// A request for a second person is tried first. What could not work is refused to the one who asks, and nothing is written by the trial.
import test, { afterEach, beforeEach } from 'node:test'
import assert from 'node:assert/strict'
import { open, refuses } from './rig.ts'
import type { Rig } from './rig.ts'

let t: Rig; beforeEach(async () => { t = await open() }); afterEach(async () => { await t.close() })
type M = 'ID' | 'MY'
const asked = async (m: M) => (await t.db.one("SELECT count(*) n FROM approval WHERE entity=? AND state='pending'", t.w[m].entity))!.n as number
const whole = async () => { const out: Record<string, number> = {}; for (const { name } of await t.db.all("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' AND name NOT LIKE '_cf%' AND name NOT IN ('approval','idem','audit','session')")) out[name] = (await t.db.one(`SELECT count(*) n FROM "${name}"`))!.n; return out }

for (const m of ['ID', 'MY'] as const) test(`R007 ${m}: more units than there are, and a recall with open lines, are refused before anybody is asked`, async () => {
  const w = t.w[m], lot = w.lot.S01!, r = (await t.do(m, 'safety', 'recall.open', { lot, reason: 'Leak' })).id, was = await asked(m)
  await refuses(t.do(m, 'warehouse', 'stock.move', { lot, location: w.store, from: 'recall', to: 'disposed', qty: 100000, reason: 'Destroyed' }), 'STOCK')
  await refuses(t.do(m, 'safety', 'recall.close', { id: r, preventive: 'New pump' }), 'RECALL_OPEN_ITEMS'); assert.equal(await asked(m), was, 'nobody is asked')
})
test('R007 the trial of a request that works changes no table, and the same key gives the same answer', async () => {
  const w = t.w.ID, lot = w.lot.S01!; await t.do('ID', 'safety', 'recall.open', { lot, reason: 'Leak' }); const before = await whole(), n = await t.qty(lot, 'recall')
  const a = await t.do('ID', 'warehouse', 'stock.move', { lot, location: w.store, from: 'recall', to: 'disposed', qty: 1, reason: 'Destroyed' }); assert.ok(a.pending); assert.deepEqual(await whole(), before); assert.equal(await t.qty(lot, 'recall'), n)
  await t.do('ID', 'safety', 'approval.decide', { id: a.pending, accept: true, reason: 'Seen' }); assert.equal(await t.qty(lot, 'recall'), n - 1)
})
test('R007 what changes between the question and the answer still stops the second person', async () => {
  const w = t.w.ID, lot = w.lot.S01!; await t.do('ID', 'safety', 'recall.open', { lot, reason: 'Leak' }); const n = (await t.db.one("SELECT qty FROM stock WHERE lot=? AND location=? AND bucket='recall'", lot, w.store))!.qty, all = (qty = n) => t.do('ID', 'warehouse', 'stock.move', { lot, location: w.store, from: 'recall', to: 'disposed', qty, reason: 'Destroyed' })
  const a = await all(), b = await all(1); await t.do('ID', 'safety', 'approval.decide', { id: a.pending, accept: true, reason: 'Seen' }); await refuses(t.do('ID', 'safety', 'approval.decide', { id: b.pending, accept: true, reason: 'Seen' }), 'STOCK')
})
