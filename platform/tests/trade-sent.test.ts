// The note that goes with goods for a trade customer, and what still has to come.
import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { open, refuses } from './rig.ts'
import { closeMonths, settle } from '../tools/archive.ts'
import type { Rig } from './rig.ts'
import type { Row } from '../server/core.ts'
import { DAY } from '../server/core.ts'

let t: Rig
before(async () => { t = await open(); await t.db.all('UPDATE session SET expires=expires+?', 90 * DAY) }); after(async () => { await t.close() })
for (const m of ['ID', 'MY'] as const) test(`${m}: what left for a trade customer, day by day`, async () => {
  const w = t.w[m], sku = w.sku.S01!, other = w.sku.S02!, unit = m === 'ID' ? 300000 : 9000, start = t.now, see = (id: string, day = '', who = 'warehouse') => t.view(m, who, 'trade.sent', { id, ...(day ? { day } : {}) }) as Promise<Row>
  const account = await t.approve(m, 'buyer', 'finance', 'trade_account', '', { legal_name: 'Example Hotel', territories: [m], rights: 'SECRET-RIGHTS', credit_limit: 9000000000, contact: 'SECRET-CONTACT', expires: '2027-06-01' })
  const id = await t.approve(m, 'buyer', 'finance', 'trade_quote', '', { account, location: w.store, lines: [`${sku}|8|${unit}`, `${other}|2|${unit}`], tiers: [], min_units: 1, deposit: 0, lead_days: 7, sample_allowance: 0, artwork: 'EDITION-7', partial: true, expires: '2027-01-09' })
  await refuses(see(id), 'TRANSITION'); await t.do(m, 'buyer', 'trade.accept', { quote: id, rev: 1, artwork: 'EDITION-7', evidence: 'SECRET-PROOF' }); const none = await see(id); assert.deepEqual([none.days, none.day, none.items], [[], null, []]); assert.deepEqual(none.progress.map((r: Row) => r.left), [8, 2])
  const to = (qty: number, k = sku) => ({ address: 'SECRET Jalan Contoh 12, Kota Contoh 12345', sku: k, qty }); await t.do(m, 'warehouse', 'trade.reserve', { quote: id, recipients: [to(3), to(2), to(2, other), to(1)], keep_days: 30 })
  const open = await t.db.all("SELECT id,sku,qty FROM trade_parcel WHERE quote=? ORDER BY sku=? DESC,qty DESC", id, sku), send = (x: Row) => t.do(m, 'warehouse', 'trade.dispatch', { parcel: x.id, evidence: 'SECRET-WAYBILL' }); assert.deepEqual((await see(id)).days, [], 'reserved goods have not left')
  await send(open[0]!); await send(open[1]!); let x = await see(id); const first = x.day; assert.deepEqual(x.days, [{ day: first, units: 5, parcels: 2 }]); assert.deepEqual(x.items.map((r: Row) => [r.lot, r.qty, r.parcels]), [['S01-A1', 5, 2]]); assert.equal(x.buyer, 'Example Hotel'); assert.ok(x.from.name && x.from.place)
  t.now = start + 2 * DAY; for (const p of Object.values(w.who)) if (p) p.stepUp = t.now + 300000; await send(open.find(p => p.sku === other)!); x = await see(id); assert.deepEqual([x.days.length, x.units, x.items.length], [2, 2, 1]); assert.equal((await see(id, first)).units, 5); await refuses(see(id, '2026-01-01'), 'NOT_FOUND')
  assert.deepEqual(x.progress.map((r: Row) => [r.qty, r.sent, r.back, r.left]), [[8, 5, 0, 3], [2, 2, 0, 0]])
  // What came back has to be sent again.
  await t.do(m, 'warehouse', 'trade.return', { parcel: open[0]!.id, qty: 1, goods: 'sealed', note: 'SECRET-NOTE' }); x = await see(id); assert.deepEqual([x.progress[0].sent, x.progress[0].back, x.progress[0].left], [5, 1, 4])
  assert.equal(x.old, undefined)
  assert.doesNotMatch(JSON.stringify(x), /SECRET|unit_cost|price|credit|value/); await refuses(see(id, '', 'cashier'), 'FORBIDDEN'); await refuses(t.view(m === 'ID' ? 'MY' : 'ID', 'buyer', 'trade.sent', { id }), 'DOC'); t.now = start
})
test('goods that left before the last archive pack still count, and the note says that their day is gone', async () => {
  const r = await open(); try {
    await r.db.all('UPDATE session SET expires=expires+?', 900 * DAY); const on = (n: number) => { r.now += n * DAY; for (const m of ['ID', 'MY'] as const) for (const p of Object.values(r.w[m].who)) if (p) p.stepUp = r.now + 300000 }, w = r.w.ID, sku = w.sku.S01!
    const account = await r.approve('ID', 'buyer', 'finance', 'trade_account', '', { legal_name: 'Example Hotel', territories: ['ID'], rights: 'Own use', credit_limit: 9000000000, contact: 'hotel@example.test', expires: '2028-06-01' })
    const id = await r.approve('ID', 'buyer', 'finance', 'trade_quote', '', { account, location: w.store, lines: [`${sku}|4|300000`], tiers: [], min_units: 1, deposit: 0, lead_days: 7, sample_allowance: 0, artwork: 'EDITION-7', partial: true, expires: '2027-01-09' })
    await r.do('ID', 'buyer', 'trade.accept', { quote: id, rev: 1, artwork: 'EDITION-7', evidence: 'Signed' }); await r.do('ID', 'warehouse', 'trade.reserve', { quote: id, recipients: [{ address: 'Jalan Contoh 12, Kota Contoh 12345', sku, qty: 3 }], keep_days: 30 })
    await r.do('ID', 'warehouse', 'trade.dispatch', { parcel: (await r.db.one('SELECT id FROM trade_parcel WHERE quote=?', id))!.id, evidence: 'WAYBILL-1' }); const see = () => r.view('ID', 'warehouse', 'trade.sent', { id }) as Promise<Row>, was = await see(); assert.equal(was.units, 3)
    for (let i = 0; i < 6; i++) { on(31); await r.sale('ID', w.sku.S02!, 1) } on(40); await closeMonths(r); await r.shelf(); assert.ok((await settle(r, 'ID', 3)).n > 0)
    const x = await see(); assert.deepEqual([x.day, x.days, x.items, x.old], [null, [], [], 3]); assert.deepEqual(x.progress, was.progress)
  } finally { await r.close() }
})
