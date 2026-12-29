// What each trade customer bought: the sums agree with the parcels, returns are taken off, and a customer who stopped is named.
import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { open, refuses } from './rig.ts'
import type { Rig } from './rig.ts'
import { DAY, dayIn } from '../server/core.ts'
import type { Row } from '../server/core.ts'

let t: Rig
type M = 'ID' | 'MY'
before(async () => { t = await open() }); after(async () => { await t.close() })
for (const m of ['ID', 'MY'] as M[]) test(`${m}: sales by customer, 90 days against the 90 before, without tax`, async () => {
  const w = t.w[m], u = m === 'ID' ? 300000 : 9001, day = (d: number) => dayIn(m, t.now + d * DAY), see = (who = 'finance') => t.view(m, who, 'trade.buyers') as Promise<Row>, was = await see()
  const customer = async (name: string) => { const account = await t.approve(m, 'buyer', 'finance', 'trade_account', '', { legal_name: name, territories: [m], rights: 'Gifts', credit_limit: 900000000, contact: 'Fictional', expires: '2027-06-01' }), quote = await t.approve(m, 'buyer', 'finance', 'trade_quote', '', { account, location: w.store, lines: [`${w.sku.S01}|8|${u}`], min_units: 1, deposit: 0, lead_days: 7, sample_allowance: 0, artwork: 'A', partial: true, expires: '2027-01-09' }); await t.do(m, 'buyer', 'trade.accept', { quote, rev: 1, artwork: 'A', evidence: 'Signed' }); return { account, quote } }
  const parcels = async (quote: string) => (await t.view(m, 'finance', 'trade', { quote })).parcels as Row[]
  /** Moves the entry in the books, as if the goods had left then. */
  const send = async (quote: string, qty: number, ago: number) => { const had = (await parcels(quote)).map(p => p.id); await t.do(m, 'warehouse', 'trade.reserve', { quote, keep_days: 30, recipients: [{ address: 'Jalan Contoh 1, Kota Contoh', sku: w.sku.S01, qty }] }); const id = (await parcels(quote)).find(p => !had.includes(p.id))!.id as string; await t.do(m, 'warehouse', 'trade.dispatch', { parcel: id, evidence: 'Courier' }); if (ago) { await t.db.batch([t.db.q('DROP TRIGGER IF EXISTS journal_keep')]); await t.db.batch([t.db.q('UPDATE journal SET day=? WHERE ref=?', day(-ago), 'trade:' + id)]) } return id }
  const a = await customer('Example Hotel ' + m), b = await customer('Example Office ' + m), none = await customer('Example Club ' + m), of = async (id: string) => ((await see()).items as Row[]).find(x => x.id === id)!
  await send(a.quote, 2, 400); await send(a.quote, 1, 179); const last = await send(a.quote, 3, 0); await send(b.quote, 2, 90)
  const net = async (ref: string) => 0 - (await t.db.one("SELECT sum(l.amount) n FROM journal j JOIN journal_line l ON l.journal=j.id WHERE j.entity=? AND j.ref=? AND l.account='revenue:trade'", w.entity, ref))!.n, three = await net('trade:' + last)
  let x = await of(a.account); assert.deepEqual([x.units, x.now, x.last, x.top.units], [4, three, day(0), 4], 'what left over a year ago is not in it'); assert.equal(x.net, x.now + x.was); assert.ok(x.was > 0 && x.margin < x.net)
  await t.do(m, 'warehouse', 'trade.return', { parcel: last, qty: 1, goods: 'sealed', note: 'Private note' }); x = await of(a.account); assert.equal(x.units, 3); assert.ok(x.now < three && x.now > 0)
  const y = await of(b.account); assert.deepEqual([y.now, y.units, y.last], [0, 2, day(-90)]); assert.ok(y.was > 0); const z = await of(none.account); assert.deepEqual([z.net, z.last, z.top], [0, null, null])
  const all = await see(); assert.equal(all.quiet - was.quiet, 1, 'only the one that bought before and stopped'); assert.equal(all.net, (all.items as Row[]).reduce((s, i) => s + i.net, 0)); assert(!JSON.stringify(all).includes('Private'))
  assert.deepEqual((await see('buyer')).items, all.items); await refuses(see('manager'), 'COMPANY_ONLY'); for (const who of ['warehouse', 'cashier', 'marketing']) await refuses(see(who), 'FORBIDDEN')
})
