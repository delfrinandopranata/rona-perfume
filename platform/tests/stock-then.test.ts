// The stock at the end of a month that is over, worked out from today's shelves and the moves since.
import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { closeMonths, settle } from '../tools/archive.ts'
import { open, refuses } from './rig.ts'
import type { Rig } from './rig.ts'
import type { Row } from '../server/core.ts'
import { DAY, dayIn } from '../server/core.ts'

let t: Rig
// The clock only runs forward here, as in life: moves are numbered in the order in which they happen.
before(async () => { t = await open(); await t.db.all('UPDATE session SET expires=expires+?', 900 * DAY) }); after(async () => { await t.close() })
for (const m of ['ID', 'MY'] as const) test(`${m}: a past month end shows what stood on the shelves then`, async () => {
  const w = t.w[m], start = t.now, go = (to: number) => { t.now = to; for (const p of Object.values(w.who)) if (p) p.stepUp = to + 300000 }, now = () => t.view(m, 'finance', 'worth'), ym = dayIn(m, start).slice(0, 7), see = (of = ym, who = 'finance') => t.view(m, who, 'stockthen', { ym: of })
  const own = (x: Row) => (x.lots as Row[]).filter(l => l.ownership !== 'consignment').map(l => [l.id, l.place, l.units, l.value].join()).sort()
  await refuses(see(), 'INPUT'); for (const bad of ['2026-13', '1999-01', 'x']) await refuses(see(bad), 'INPUT')
  // In this month: a sale, and a returned bottle that nobody has inspected.
  const o = await t.sale(m, w.sku.S01!, 2), line = (await t.view(m, 'manager', 'order', { id: o.id })).lines[0].id, r = await t.do(m, 'manager', 'rma.open', { order: o.id, line, qty: 1, reason: 'Unwanted', seal: 'sealed' }); await t.do(m, 'warehouse', 'rma.receive', { id: r.id, lot: w.lot.S01, location: w.store, seal: 'sealed' })
  const then = await now(); assert.ok(then.uninspected > 0)
  // In the next month everything moves: goods come, go to another place, break and are sold, and the bottle goes back on sale.
  const [y, n] = ym.split('-').map(Number); go(Date.UTC(y!, n!, 2, 6)); await t.do(m, 'manager', 'rma.close', { id: r.id, disposition: 'restock', location: w.store, reason: 'Sealed' })
  await t.do(m, 'warehouse', 'lot.receive', { sku: w.sku.P01, code: 'LATER-1', supplier: w.doc['supplier.ember'], ownership: 'purchased', unit_cost: 1000, location: w.store, good: 3, damaged: 0, expiry: new Date(t.now + 400 * DAY).toISOString().slice(0, 10) })
  await t.do(m, 'warehouse', 'transfer.send', { lot: w.lot.S02, from: w.store, to: w.warehouse, qty: 4 }); await t.do(m, 'warehouse', 'stock.move', { lot: w.lot.S02, location: w.store, from: 'available', to: 'damaged', qty: 1, reason: 'Dropped' }); await t.do(m, 'warehouse', 'stock.move', { lot: w.lot.S02, location: w.store, from: 'damaged', to: 'disposed', qty: 1, reason: 'Dropped' }); await t.sale(m, w.sku.S01!, 1)
  const later = await now(), x = await see(); assert.notDeepEqual(own(later), own(then)); assert.deepEqual(own(x), own(then), 'the same lots, places, units and values as on that day'); assert.equal(x.value, then.total + then.uninspected); assert.equal(x.waiting, then.uninspected); assert.equal(x.books, then.books); assert.equal(x.off, 0)
  assert.equal(x.theirs.value, then.theirs.value); assert.equal((x.places as Row[]).reduce((a, p) => a + p.value, 0), x.value); assert.equal(x.months[0], ym); assert.equal(x.months.length, 12); await refuses(see(dayIn(m, t.now).slice(0, 7)), 'INPUT')
  // Without a month it is the last one that is over.
  assert.equal((await t.view(m, 'owner', 'stockthen', {})).ym, ym); for (const who of ['manager', 'buyer', 'cashier']) await refuses(see(ym, who), 'FORBIDDEN')
  // Moves that lie in the archive can't be taken back.
  await t.db.batch([t.db.q("INSERT INTO archive_mark(entity,kind,upto,n,at) VALUES(?,'movement',(SELECT max(seq) FROM movement),1,?)", w.entity, t.now)]); const far = await see(); assert.equal(far.away, true); assert.equal(far.lots, undefined)
})
test('a month end stays the same or says that it is gone once older moves are in the second database', async () => {
  const r = await open(); try {
    await r.db.all('UPDATE session SET expires=expires+?', 900 * DAY); const on = (n: number) => { r.now += n * DAY; for (const m of ['ID', 'MY'] as const) for (const p of Object.values(r.w[m].who)) if (p) p.stepUp = r.now + 300000 }, months = (await r.view('ID', 'finance', 'stockthen', {})).months as string[]
    for (let i = 0; i < 6; i++) { on(31); await r.sale('ID', r.w.ID.sku.S01!, 1) } on(40)
    const all = async () => Object.fromEntries(await Promise.all(((await r.view('ID', 'finance', 'stockthen', {})).months as string[]).map(async ym => [ym, await r.view('ID', 'finance', 'stockthen', { ym })]))) as Record<string, Row>
    const was = await all(), past = Object.keys(was).filter(ym => ym > months[0]!); assert.ok(new Set(past.map(ym => was[ym]!.units)).size > 4, 'the months differ')
    await closeMonths(r); await r.shelf(); assert.ok((await settle(r, 'ID', 3)).n > 0); const now = await all(), gone = past.filter(ym => now[ym]!.away)
    for (const ym of past) if (!now[ym]!.away) assert.deepEqual(now[ym], was[ym], ym); assert.ok(gone.length > 0 && gone.length < past.length, gone.join()); assert.ok(gone.every(ym => past.filter(x => !gone.includes(x)).every(x => x > ym)), 'only the oldest are gone')
    // Nothing has moved since the last pack: the newest month end is still today's stock.
    await r.db.batch([r.db.q("UPDATE archive_mark SET upto=(SELECT max(seq)+1 FROM movement) WHERE kind='movement'")]); assert.deepEqual((await r.view('ID', 'finance', 'stockthen', {})).lots, was[past.sort().at(-1)!]!.lots)
  } finally { await r.close() }
})
