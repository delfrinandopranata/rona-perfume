// What a trade quote leaves: the same tax and cost as the dispatch it leads to.
import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { open, refuses } from './rig.ts'
import type { Rig } from './rig.ts'
import type { Row } from '../server/core.ts'

let t: Rig
before(async () => { t = await open() }); after(async () => { await t.close() })
for (const m of ['ID', 'MY'] as const) test(`${m}: a quote before approval says what its dispatch will book`, async () => {
  const w = t.w[m], [a, b] = [w.sku.S01!, w.sku.S02!], unit = m === 'ID' ? 300000 : 9001, see = (id: string, who = 'finance') => t.view(m, who, 'trade.leaves', { id }) as Promise<Row>, account = await t.approve(m, 'buyer', 'finance', 'trade_account', '', { legal_name: 'Example Hotel', territories: [m], rights: 'Gifts', credit_limit: 900000000, contact: 'Fictional', expires: '2027-06-01' })
  const data = (more: Row = {}) => ({ account, location: w.store, lines: [`${a}|6|${unit}`], tiers: [], min_units: 1, deposit: 0, lead_days: 7, sample_allowance: 0, artwork: 'A', partial: true, expires: '2027-01-09', ...more }), draft = async (more: Row = {}) => (await t.do(m, 'buyer', 'doc.save', { kind: 'trade_quote', subject: '', data: data(more) })).id as string
  const id = await draft(), x = await see(id), line = x.items[0] as Row, price = ((await t.view(m, 'finance', 'leaves')).items as Row[]).find(r => r.sku === a && r.channel === '*' && r.place === null)!
  assert.deepEqual([line.id, line.qty, line.unit, line.pays, line.shop, line.why], [a, 6, unit, unit * 6, price.pays, null]); assert.equal(line.off, Math.round((price.pays - unit) * 10000 / price.pays)); assert.deepEqual([x.left, x.net, x.open, x.samples], [line.left, line.pays - line.tax, 0, 0]); assert.equal(x.share, line.share); assert.equal(line.each, Math.round(line.left / 6))
  // The dispatch books the same sale, tax and cost.
  const quote = await t.approve(m, 'buyer', 'finance', 'trade_quote', '', data()); await t.do(m, 'buyer', 'trade.accept', { quote, rev: 1, artwork: 'A', evidence: 'Signed' }); await t.do(m, 'warehouse', 'trade.reserve', { quote, keep_days: 30, recipients: [{ address: 'Jalan Contoh 1, Kota Contoh', sku: a, qty: 6 }] })
  const parcel = (await t.view(m, 'finance', 'trade', { quote })).parcels[0].id as string; await t.do(m, 'warehouse', 'trade.dispatch', { parcel, evidence: 'Courier' }); const booked = Object.fromEntries((await t.db.all("SELECT l.account,l.amount FROM journal j JOIN journal_line l ON l.journal=j.id WHERE j.entity=? AND j.ref=?", w.entity, 'trade:' + parcel)).map(r => [r.account, r.amount]))
  assert.deepEqual([-booked['revenue:trade'], 0 - (booked.tax_payable ?? 0), booked.cogs], [line.pays - line.tax, line.tax, line.cost]); await refuses(see(quote), 'TRANSITION')
  // With price steps the lowest one that the quoted units reach counts. A line under cost stands first.
  const cost = line.cost / 6, two = await see(await draft({ lines: [`${a}|50|${unit}`, `${b}|10|${Math.max(1, Math.floor(cost / 2))}`], tiers: [`${a}|20|${unit - 1000}`, `${a}|40|${unit - 2000}`], sample_allowance: 5 }))
  assert.deepEqual((two.items as Row[]).map(r => [r.id, r.unit]), [[b, Math.max(1, Math.floor(cost / 2))], [a, unit - 2000]]); assert.deepEqual([two.loses, two.samples], [1, 5]); assert.equal(two.left, two.items[0].left + two.items[1].left); assert.ok(two.items[0].left < 0)
  // Nothing is guessed for a product that never came in.
  await t.db.batch([t.db.q("UPDATE lot SET state='rejected' WHERE entity=? AND sku=?", w.entity, b)]); const open = await see(await draft({ lines: [`${a}|1|${unit}`, `${b}|1|${unit}`] })); assert.equal(open.open, 1); assert.deepEqual([open.items[1].id, open.items[1].left, open.items[1].why], [b, null, 'cost']); assert.equal(open.left, open.items[0].left)
  for (const who of ['buyer', 'owner']) assert.equal((await see(id, who)).left, x.left); for (const who of ['manager', 'warehouse', 'cashier']) await refuses(see(id, who), 'FORBIDDEN'); await refuses(t.view(m === 'ID' ? 'MY' : 'ID', 'finance', 'trade.leaves', { id }), 'DOC')
})
