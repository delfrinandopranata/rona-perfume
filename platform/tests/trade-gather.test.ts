// What to take from the shelf for the trade parcels of one place, all quotes together.
import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { open, refuses } from './rig.ts'
import type { Rig } from './rig.ts'
import type { Row } from '../server/core.ts'
import { DAY } from '../server/core.ts'

let t: Rig
before(async () => { t = await open(); await t.db.all('UPDATE session SET expires=expires+?', 90 * DAY) }); after(async () => { await t.close() })
for (const m of ['ID', 'MY'] as const) test(`${m}: goods for all trade parcels that are ready to leave a place`, async () => {
  const w = t.w[m], sku = w.sku.S01!, other = w.sku.S02!, unit = m === 'ID' ? 300000 : 9000, start = t.now, see = (who = 'warehouse', p: Record<string, string> = {}) => t.view(m, who, 'trade.gather', p) as Promise<Row>, none = await see(); assert.deepEqual([none.places, none.place, none.lots, none.quotes], [[], null, [], []])
  const quote = async (name: string) => { const account = await t.approve(m, 'buyer', 'finance', 'trade_account', '', { legal_name: name, territories: [m], rights: 'SECRET-RIGHTS', credit_limit: 9000000000, contact: 'SECRET-CONTACT', expires: '2027-06-01' }), id = await t.approve(m, 'buyer', 'finance', 'trade_quote', '', { account, location: w.store, lines: [`${sku}|9|${unit}`, `${other}|3|${unit}`], tiers: [], min_units: 1, deposit: 0, lead_days: 7, sample_allowance: 0, artwork: 'EDITION-7', partial: true, expires: '2027-01-09' }); await t.do(m, 'buyer', 'trade.accept', { quote: id, rev: 1, artwork: 'EDITION-7', evidence: 'SECRET-PROOF' }); return id }
  const a = await quote('Alpha Hotel'), b = await quote('Beta Bank'), to = (qty: number, k = sku, address = 'SECRET Jalan Contoh 12, Kota Contoh 12345') => ({ address, sku: k, qty })
  await t.do(m, 'warehouse', 'trade.reserve', { quote: a, recipients: [to(2), to(1), to(2, other)], keep_days: 30 }); await t.do(m, 'warehouse', 'trade.reserve', { quote: b, recipients: [to(3), to(1, sku, '?')], keep_days: 2 })
  let x = await see(); assert.equal(x.place, w.store); assert.deepEqual([x.units, x.parcels, x.stuck], [8, 4, 1], 'a parcel without a usable address is not gathered')
  assert.deepEqual(x.lots.map((l: Row) => [l.code, l.lot, l.qty, l.parcels, l.for.map((f: Row) => [f.buyer, f.qty])]), [['S01', 'S01-A1', 6, 3, [['Alpha Hotel', 3], ['Beta Bank', 3]]], ['S02', x.lots[1].lot, 2, 1, [['Alpha Hotel', 2]]]])
  // The buyer whose addresses are removed first comes first.
  assert.deepEqual(x.quotes.map((q: Row) => [q.buyer, q.units, q.parcels, q.stuck, q.soon]), [['Beta Bank', 3, 1, 1, true], ['Alpha Hotel', 5, 3, 0, false]]); assert.doesNotMatch(JSON.stringify(x), /SECRET|unit_cost|price|recipient/)
  // What left is not gathered again.
  const gone = await t.db.one('SELECT id FROM trade_parcel WHERE quote=? AND sku=? AND qty=2', a, sku); await t.do(m, 'warehouse', 'trade.dispatch', { parcel: gone!.id, evidence: 'SECRET-WAYBILL' }); x = await see(); assert.deepEqual([x.units, x.lots[0].qty], [6, 4])
  // Goods on hold and addresses past their day can't be sent, so they are not gathered either.
  const lot = x.lots[1].id; await t.db.batch([t.db.q("UPDATE lot SET state='held' WHERE id=?", lot)]); x = await see(); assert.deepEqual([x.units, x.stuck, x.lots.length], [4, 2, 1]); await t.db.batch([t.db.q("UPDATE lot SET state='released' WHERE id=?", lot)])
  t.now = start + 3 * DAY; x = await see(); assert.deepEqual([x.units, x.stuck, x.quotes.find((q: Row) => q.buyer === 'Beta Bank').until], [3, 2, null]); t.now = start
  // Another store, another country and people outside this work see nothing of it.
  const boss = w.who.manager!, was = boss.grants; boss.grants = [{ role: 'manager', location: w.warehouse }] as typeof was; assert.deepEqual((await see('manager')).places, []); await refuses(see('manager', { place: w.store }), 'NOT_FOUND'); boss.grants = was
  await refuses(see('cashier'), 'FORBIDDEN'); await refuses(t.view(m === 'ID' ? 'MY' : 'ID', 'buyer', 'trade.gather', { place: w.store }), 'NOT_FOUND')
})
