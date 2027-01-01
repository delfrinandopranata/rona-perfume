// A sample that was recorded by mistake goes back to the shelf, on the same day and by the same person.
import test, { afterEach, beforeEach } from 'node:test'
import assert from 'node:assert/strict'
import { open, refuses } from './rig.ts'
import type { Rig } from './rig.ts'
import { DAY } from '../server/core.ts'
import type { Row } from '../server/core.ts'

let t: Rig; beforeEach(async () => { t = await open() }); afterEach(() => t.close())
type M = 'ID' | 'MY'
const base = (m: M, i: Row = {}) => ({ location: t.w[m].store, sku: t.w[m].sku.V01!, ref: 'visit-1', ...i })
const give = (m: M, i: Row = {}, who = 'adviser') => t.do(m, who, 'sample.give', { subject: 'visit-1', ...base(m, i) }), undo = (m: M, i: Row = {}, who = 'adviser') => t.do(m, who, 'sample.undo', base(m, i))
const now = async (m: M) => ({
  stock: await t.db.all("SELECT location,lot,bucket,qty FROM stock WHERE entity=? AND lot IN (SELECT id FROM lot WHERE sku=?) AND qty>0 ORDER BY lot,location,bucket", t.w[m].entity, t.w[m].sku.V01!), books: await t.db.all('SELECT l.account,sum(l.amount) n FROM journal_line l JOIN journal j ON j.id=l.journal WHERE j.entity=? GROUP BY l.account ORDER BY l.account', t.w[m].entity), given: (await t.view(m, 'adviser', 'discovery')).given })
const same = (a: Row, b: Row) => { assert.deepEqual(a.stock, b.stock); assert.deepEqual(a.books.filter((l: Row) => l.n), b.books.filter((l: Row) => l.n)); assert.deepEqual(a.given, b.given) }

for (const m of ['ID', 'MY'] as const) test(`[R091] ${m}: stock, cost and the day's limit are as before, and the vial can be given after all`, async () => {
  await t.db.q("INSERT INTO setting(entity,key,value) VALUES(?,'sample_daily_cap','1') ON CONFLICT(entity,key) DO UPDATE SET value=excluded.value", t.w[m].entity).run()
  const was = await now(m); await give(m); await refuses(give(m, { sku: t.w[m].sku.V02! }), 'SAMPLE_CAP'); await undo(m); same(await now(m), was); await refuses(undo(m), 'SAMPLE_GONE')
  await give(m, { sku: t.w[m].sku.V02! }); await undo(m, { sku: t.w[m].sku.V02! }); await give(m); await undo(m); same(await now(m), was)
  const lot = (await t.db.one("SELECT lot FROM movement WHERE entity=? AND reason='giveaway back' LIMIT 1", t.w[m].entity))!.lot; assert(((await t.view(m, 'warehouse', 'lot', { id: lot })).movements as Row[]).some(x => x.why === 'ungive'))
})
test('[R091] a sample that went with an order is found by the number of the order', async () => {
  const sale = await t.sale('ID', t.w.ID.sku.S01!, 1), order = (await t.db.one('SELECT number FROM orders WHERE id=?', sale.id))!.number as string, was = await now('ID'); await give('ID', { order }); await refuses(undo('ID'), 'SAMPLE_GONE'); await undo('ID', { order: ` ${order.toLowerCase()} ` }); same(await now('ID'), was)
  await give('ID', { order }); await refuses(give('ID', { order }), 'DUPLICATE'); await undo('ID', { order }); same(await now('ID'), was)
})
test('[R091] another person, another store, a later day and a lot on hold keep the sample as given', async () => {
  const w = t.w.ID; await give('ID'); await refuses(undo('ID', {}, 'cashier'), 'SAMPLE_GONE'); await refuses(undo('ID', {}, 'finance'), 'FORBIDDEN'); await refuses(undo('ID', { location: w.second }), 'LOCATION'); await refuses(undo('MY'), 'SAMPLE_GONE')
  const lot = (await t.db.one('SELECT lot FROM sample_event WHERE entity=? AND ref=?', w.entity, 'visit-1'))!.lot; await t.db.q("UPDATE lot SET state='held' WHERE id=?", lot).run(); await refuses(undo('ID'), 'LOT_HELD'); await t.db.q("UPDATE lot SET state='released' WHERE id=?", lot).run()
  t.now += DAY; await t.db.q('UPDATE session SET expires=?', t.now + DAY).run(); await refuses(undo('ID'), 'SAMPLE_GONE'); assert.equal((await t.db.one('SELECT count(*) n FROM sample_event WHERE entity=?', w.entity))!.n, 1)
})
