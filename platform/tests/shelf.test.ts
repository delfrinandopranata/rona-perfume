// Testers, counts, transfers and sets when their lot is stopped halfway, and a set that is taken apart again.
import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { open } from './rig.ts'
import type { Rig } from './rig.ts'
import { run } from '../server/bus.ts'
import { DAY } from '../server/core.ts'
import type { Env, Row } from '../server/core.ts'
import { key } from '../tools/seed.ts'
import { disagree } from './days.ts'

let t: Rig
before(async () => { t = await open() }); after(async () => { await t.close() })
type M = 'ID' | 'MY'
const markets: M[] = ['ID', 'MY'], code = (e: Promise<unknown>) => e.then(() => 'done', (x: Row) => String(x.code)), qty = async (lot: string, at: string, bucket: string) => (await t.db.one('SELECT qty FROM stock WHERE lot=? AND location=? AND bucket=?', lot, at, bucket))?.qty ?? 0
/** A released lot of its own in the store. */
async function lot(m: M, sku: string, good: number, expiry = '2028-06-01') {
  const w = t.w[m], id = (await t.do(m, 'warehouse', 'lot.receive', { location: w.store, sku: w.sku[sku], code: 'SH-' + key().slice(0, 8), ownership: 'own', unit_cost: 1001, expiry, good, damaged: 0 })).id as string
  await t.approve(m, 'studio', 'safety', 'lotfile', id, { batch: 'B', quality: 'pass', retention_sample: 'S', packaging_copy: '1', documents: ['x'] }); await t.do(m, 'safety', 'lot.release', { id, reason: 'Complete' }); return id
}
const day = (n: number) => new Date(t.now + n * DAY).toISOString().slice(0, 10)

test('R039 a tester of a lot that is held or recalled asks to leave the shelf at once', async () => {
  for (const m of markets) for (const op of ['lot.hold', 'recall.open']) {
    const w = t.w[m], id = await lot(m, 'S01', 3), ts = (await t.do(m, 'manager', 'tester.open', { location: w.store, lot: id, check_days: 90 })).id as string
    const row = async () => ((await t.view(m, 'manager', 'discovery')).testers as Row[]).find(x => x.id === ts), n = async () => ((await t.view(m, 'manager', 'work')).work as Row[]).find(x => x.id === 'tester')?.n ?? 0, was = await n()
    assert.equal((await row())!.state, 'released'); await t.do(m, 'safety', op, op === 'lot.hold' ? { id, reason: 'Odd smell' } : { lot: id, reason: 'Leak' }); assert.equal((await row())!.state, op === 'lot.hold' ? 'held' : 'recalled'); assert.equal(await n(), was + 1)
    await t.do(m, 'manager', 'tester.close', { id: ts, outcome: 'Taken off the shelf' }); assert.equal(await n(), was)
  }
})
test('R039 a tester is checked no later than its lot expires', async () => {
  for (const m of markets) {
    const w = t.w[m], id = await lot(m, 'S01', 2, day(50)), ts = (await t.do(m, 'manager', 'tester.open', { location: w.store, lot: id, check_days: 90 })).id, x = (await t.db.one('SELECT x.check_at,l.expiry FROM tester x JOIN lot l ON l.id=x.lot WHERE x.id=?', ts))!
    assert.equal(x.check_at, x.expiry); await t.do(m, 'manager', 'tester.close', { id: ts, outcome: 'Empty' })
  }
})
test('R034 units of a held or recalled lot are not counted onto the shelf again', async () => {
  for (const m of markets) {
    const w = t.w[m], id = await lot(m, 'S02', 4), count = (counted: number) => t.do(m, 'warehouse', 'count.submit', { location: w.store, lot: id, counted }), waits = async () => (await t.db.one("SELECT id FROM stock_count WHERE lot=? AND state='open'", id))?.id
    await count(4); await t.do(m, 'safety', 'lot.hold', { id, reason: 'Odd smell' }); assert.equal(await code(count(4)), 'LOT_HELD')
    // A count from before the hold, taken when nothing stood on the shelf, can only be turned down.
    await t.db.batch([t.db.q("INSERT INTO stock_count(id,entity,location,lot,counted,book,person,state,at) VALUES(?,?,?,?,4,0,'someone','open',?)", 'ct_old' + m, w.entity, w.store, id, t.now)])
    const answer = (accept: boolean) => t.do(m, 'manager', 'count.approve', { id: 'ct_old' + m, accept, reason: 'Seen' }); assert.equal(await code(answer(true)), 'LOT_HELD'); assert.equal(await code(answer(false)), 'done'); assert.equal(await waits(), undefined)
    assert.deepEqual([await qty(id, w.store, 'available'), await qty(id, w.store, 'quarantine')], [0, 4])
  }
})
test('R034 a transfer that arrives while its lot is recalled does not reach the shelf', async () => {
  const w = t.w.ID, id = await lot('ID', 'S01', 5), tr = (await t.do('ID', 'warehouse', 'transfer.send', { lot: id, from: w.store, to: w.warehouse, qty: 3 })).id
  let waiting = true; const DB = new Proxy(t.env.DB, { get: (db, k) => k === 'batch' ? async (q: D1PreparedStatement[]) => { if (waiting) { waiting = false; await t.do('ID', 'safety', 'recall.open', { lot: id, reason: 'Leak' }) } return db.batch(q) } : typeof (db as any)[k] === 'function' ? (db as any)[k].bind(db) : (db as any)[k] })
  const receive = (env: Env) => run(env, w.who.warehouse!, 'transfer.receive', { id: tr, received: 2 }, key(), t.now)
  assert.equal(await code(receive({ ...t.env, DB } as Env)), 'LOT_STATE'); await receive(t.env); assert.deepEqual([await qty(id, w.warehouse, 'available'), await qty(id, w.warehouse, 'recall'), await qty(id, w.warehouse, 'exception')], [0, 2, 1])
})
test('R037 a set taken apart gives back exactly its vials, and the books agree', async () => {
  for (const m of markets) {
    const w = t.w[m], vials = Object.fromEntries((await t.db.all("SELECT r.component,r.units FROM recipe r WHERE r.entity=?1 AND r.kit=?2", w.entity, w.sku.D01)).map(r => [r.component, r.units])), stock = async () => t.db.all(`SELECT l.id,s.bucket,s.qty FROM stock s JOIN lot l ON l.id=s.lot WHERE s.entity=? AND s.location=? AND l.sku IN (SELECT value FROM json_each(?)) AND s.bucket IN ('available','quarantine') AND s.qty>0 ORDER BY 1,2`, w.entity, w.store, JSON.stringify(Object.keys(vials)))
    const before = await stock(), kit = (await t.do(m, 'warehouse', 'kit.assemble', { kit: w.sku.D01, location: w.store, units: 3, code: 'SPLIT-1' })).id, split = (units: number, who = 'warehouse') => t.do(m, who, 'kit.split', { lot: kit, location: w.store, units, reason: 'Season is over' })
    assert.equal(await code(split(4)), 'SHORT'); assert.equal(await code(split(1, 'cashier')), 'FORBIDDEN'); await split(1); await split(2); assert.deepEqual(await stock(), before); assert.equal(await qty(kit, w.store, 'quarantine'), 0); assert.deepEqual(await disagree(t, m), [])
    assert.equal(await code(t.do(m, 'warehouse', 'kit.split', { lot: w.lot.S01, location: w.store, units: 1, reason: 'Not a set' })), 'KIND')
    // Two lots of one vial in one batch: nobody can tell which set holds which, so only the whole batch goes back.
    const first = (await t.db.one("SELECT l.id,l.sku,s.qty FROM stock s JOIN lot l ON l.id=s.lot WHERE s.lot=? AND s.location=? AND s.bucket='available'", w.lot.V01, w.store))!
    if (first.qty > 1) await t.do(m, 'warehouse', 'stock.move', { lot: first.id, location: w.store, from: 'available', to: 'damaged', qty: first.qty - 1, reason: 'Dropped' }); await lot(m, 'V01', 9, '2030-06-01')
    const mixed = await stock(), two = (await t.do(m, 'warehouse', 'kit.assemble', { kit: w.sku.D01, location: w.store, units: 2, code: 'SPLIT-2' })).id, apart = (units: number) => t.do(m, 'warehouse', 'kit.split', { lot: two, location: w.store, units, reason: 'Again' })
    assert.equal(await code(apart(1)), 'SPLIT_MIXED'); await apart(2); assert.deepEqual(await stock(), mixed)
    // Once released the sets leave the shelf, and a vial lot that is held by now goes back to quarantine.
    const three = (await t.do(m, 'warehouse', 'kit.assemble', { kit: w.sku.D01, location: w.store, units: 1, code: 'SPLIT-3' })).id; await t.approve(m, 'studio', 'safety', 'lotfile', three, { batch: 'B', quality: 'pass', retention_sample: 'S', packaging_copy: '1', documents: ['x'] }); await t.do(m, 'safety', 'lot.release', { id: three, reason: 'Complete' })
    await t.do(m, 'safety', 'lot.hold', { id: w.lot.V02, reason: 'Odd smell' }); const q = await qty(w.lot.V02, w.store, 'quarantine'); await t.do(m, 'warehouse', 'kit.split', { lot: three, location: w.store, units: 1, reason: 'Again' }); assert.equal(await qty(w.lot.V02, w.store, 'quarantine'), q + vials[w.sku.V02]); assert.equal(await qty(three, w.store, 'available'), 0); assert.deepEqual(await disagree(t, m), [])
  }
})
