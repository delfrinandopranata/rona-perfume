// Broken, missing and outdated units stand on a list that nobody has to open. The start page says so until somebody decides.
import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { open } from './rig.ts'
import type { Rig } from './rig.ts'
import { staff } from '../tools/seed.ts'
import { DAY } from '../server/core.ts'
import type { Row } from '../server/core.ts'

let t: Rig; before(async () => { t = await open() }); after(async () => { await t.close() })
for (const m of ['ID', 'MY'] as const) test(`${m}: units that can't be sold wait on the start page until somebody decides`, async () => {
  const w = t.w[m], lot = w.lot.S01!, job = async (who = 'manager') => { const x = ((await t.view(m, who, 'work')).work as Row[]).find(x => x.id === 'setaside'); return x ? [x.n, x.late] : [0, 0] }
  const list = async (who = 'manager') => ((await t.view(m, who, 'aside')).items as Row[]).filter(r => !['recall', 'return', 'check', 'held'].includes(r.next)).length, same = async () => { for (const who of ['manager', 'warehouse']) assert.equal((await job(who))[0], await list(who), who) }
  const move = (from: string, to: string, qty = 1, id = lot) => t.do(m, 'warehouse', 'stock.move', { lot: id, location: w.store, from, to, qty, reason: 'Dropped' }), [n, late] = await job(); await same()
  await move('available', 'damaged', 2); assert.deepEqual(await job(), [n + 1, late]); for (const who of ['cashier', 'safety', 'finance']) assert.deepEqual(await job(who), [0, 0], who); await same()
  await move('damaged', 'disposed', 1); assert.equal((await job())[0], n + 1, 'one is left'); await move('damaged', 'disposed', 1); assert.equal((await job())[0], n)
  // A count that finds too few leaves a unit missing.
  const other = w.lot.S02!, book = (await t.db.one("SELECT qty FROM stock WHERE lot=? AND location=? AND bucket='available'", other, w.store))!.qty, k = await t.do(m, 'warehouse', 'count.submit', { location: w.store, lot: other, counted: book - 1 }); await t.do(m, 'manager', 'count.approve', { id: k.id, accept: true, reason: 'Counted twice' }); assert.equal((await job())[0], n + 1); await same(); await move('exception', 'disposed', 1, other); assert.equal((await job())[0], n)
  // In its last 30 days a lot leaves the shelf, and after its last day it is late.
  const ends = (days: number) => t.db.batch([t.db.q('UPDATE lot SET expiry=? WHERE id=?', Date.now() + days * DAY, lot)]), places = (await t.db.all("SELECT location FROM stock WHERE lot=? AND bucket='available' AND qty>0", lot)).filter(r => r.location === w.store).length; assert.equal(places, 1)
  await ends(31); assert.deepEqual(await job(), [n, late]); await ends(29); assert.deepEqual(await job(), [n + 1, late]); await same(); await ends(-1); assert.deepEqual(await job(), [n + 1, late + 1]); await ends(400)
  // A lot on hold, in the first check or recalled is the work of safety already.
  await move('available', 'damaged'); await t.do(m, 'safety', 'lot.hold', { id: lot, reason: 'Label' }); assert.equal((await job())[0], n + 1, 'the broken one still has to go'); await same(); await t.do(m, 'safety', 'recall.open', { lot, reason: 'Leak' }); assert.equal((await job())[0], n); await same()
  if (w.second) { w.who.away = await staff(t.env, w.entity, 'id.away', [['manager', w.second]], t.now); const was = await job('away'); await move('available', 'damaged', 1, other); assert.deepEqual(await job('away'), was, 'another store') }
})
test('goods that left long ago and lots that end much later are not read', async () => {
  const plan = async (sql: string) => (await t.db.all('EXPLAIN QUERY PLAN ' + sql, t.w.ID.entity)).map(x => x.detail).join()
  assert.match(await plan("SELECT 1 FROM stock s INDEXED BY stock_aside WHERE s.entity=? AND s.bucket IN ('damaged','quarantine','exception') AND s.qty>0"), /stock_aside \(entity=\?\)/)
  assert.match(await plan("SELECT 1 FROM lot l INDEXED BY lot_ends WHERE l.entity=? AND l.state='released' AND l.expiry BETWEEN 1 AND 2"), /lot_ends \(entity=\? AND expiry>\? AND expiry<\?\)/)
})
