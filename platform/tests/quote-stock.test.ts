// Whether a trade quote can be filled: its own place, other buyers, other places and orders to suppliers.
import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { open, refuses } from './rig.ts'
import type { Rig } from './rig.ts'
import { DAY, dayIn } from '../server/core.ts'
import type { Row } from '../server/core.ts'
import { dayOf } from '../server/quote-stock.ts'

let t: Rig
before(async () => { t = await open() }); after(async () => { await t.close() })
test('the day by which enough has come', () => {
  const o = (received: number, ...s: [string, number][]) => ({ received, schedule: JSON.stringify(s.map(([day, units]) => ({ day, units }))) }), two = o(0, ['2027-01-05', 10], ['2027-01-20', 10])
  assert.deepEqual([dayOf([two], 5), dayOf([two], 11), dayOf([two], 21), dayOf([], 1)], ['2027-01-05', '2027-01-20', null, null])
  // The first ten came, so the next ones come on the later day. Another order can come before it.
  assert.equal(dayOf([o(10, ['2027-01-20', 10], ['2027-01-05', 10])], 1), '2027-01-20'); assert.equal(dayOf([o(10, ['2027-01-05', 10], ['2027-01-20', 10]), o(0, ['2027-01-08', 3])], 3), '2027-01-08'); assert.equal(dayOf([o(4, ['2027-01-05', 10])], 7), null)
})
for (const m of ['ID', 'MY'] as const) test(`${m}: a quote against the stock`, async () => {
  const w = t.w[m], sku = w.sku.P01!, unit = m === 'ID' ? 300000 : 9001, see = (id: string, who = 'buyer') => t.view(m, who, 'trade.stock', { id }) as Promise<Row>, one = async (id: string) => (await see(id)).items[0] as Row, set = (sql: string, ...a: unknown[]) => t.db.batch([t.db.q(sql, ...a)])
  const account = await t.approve(m, 'buyer', 'finance', 'trade_account', '', { legal_name: 'Example Hotel', territories: [m], rights: 'Gifts', credit_limit: 9000000000, contact: 'Fictional', expires: '2027-06-01' }), data = (qty: number) => ({ account, location: w.store, lines: [`${sku}|${qty}|${unit}`], min_units: 1, deposit: 0, lead_days: 7, sample_allowance: 0, artwork: 'A', partial: true, expires: '2027-01-09' }), draft = async (qty: number) => (await t.do(m, 'buyer', 'doc.save', { kind: 'trade_quote', subject: '', data: data(qty) })).id as string
  await set('DELETE FROM allocation WHERE entity=? AND sku=?', w.entity, sku); const free = async (at: string) => (await t.db.one('SELECT sum(qty) n FROM free_stock WHERE entity=? AND sku=? AND location=?', w.entity, sku, at))?.n as number ?? 0, elsewhere = async () => (await t.db.one("SELECT COALESCE(sum(f.qty),0) n FROM free_stock f JOIN location l ON l.id=f.location AND l.state='active' WHERE f.entity=? AND f.sku=? AND f.location<>?", w.entity, sku, w.store))!.n as number
  const here = await free(w.store), away = await elsewhere(), old = (await t.db.one("SELECT COALESCE(sum(l.ordered-l.received),0) n FROM po p JOIN po_line l ON l.po=p.id WHERE p.entity=? AND p.state='open' AND l.sku=?", w.entity, sku))!.n as number; assert.ok(here > 4)
  const fits = await draft(here), x = await see(fits); assert.deepEqual([x.short, x.items[0].here, x.items[0].away, x.items[0].lacks, x.items[0].way], [0, here, away, 0, null])
  // One more than all there is: it has to be bought, unless a supplier brings it. The day is the one on which enough has come.
  const big = await draft(here + away + 1); assert.deepEqual((({ lacks, way, buy }) => [lacks, way, buy])(await one(big)), old ? [away + 1, 'wait', 0] : [away + 1, 'buy', 1])
  const day = dayIn(m, t.now + 12 * DAY); await set("UPDATE po SET state='closed' WHERE entity=? AND state='open'", w.entity); assert.equal((await one(big)).way, 'buy'); await t.do(m, 'buyer', 'po.save', { supplier: w.doc['supplier.ember'], lines: [{ sku, ordered: 5, unit_cost: 1000, schedule: [{ day, units: 5 }] }] }); assert.deepEqual((({ way, day, due, buy }) => [way, day, due, buy])(await one(big)), ['wait', day, 5, 0]); assert.equal((await one(await draft(here + away + 7))).buy, 2)
  // Units set aside for a marketplace are not free.
  await set("INSERT INTO allocation(entity,sku,location,slice,target,confirmed,updated) VALUES(?,?,?,'shopee',1,1,?)", w.entity, sku, w.store, t.now); assert.deepEqual([(await one(fits)).here, (await one(fits)).lacks], [here - 1, 1]); await set('DELETE FROM allocation WHERE entity=? AND sku=?', w.entity, sku)
  // A buyer who accepted goes first. Reserving moves the units from needed to done, and changes nothing for the other quote.
  const taken = await t.approve(m, 'buyer', 'finance', 'trade_quote', '', data(3)); assert.equal((await one(fits)).others, 0); await t.do(m, 'buyer', 'trade.accept', { quote: taken, rev: 1, artwork: 'A', evidence: 'Signed' }); assert.deepEqual((({ others, lacks }) => [others, lacks])(await one(fits)), [3, 3]); assert.equal((await one(taken)).lacks, 0)
  await t.do(m, 'warehouse', 'trade.reserve', { quote: taken, keep_days: 30, recipients: [{ address: 'Jalan Contoh 1, Kota Contoh', sku, qty: 2 }, { address: '', sku, qty: 1 }] }); assert.deepEqual((({ others, here, lacks }) => [others, here, lacks])(await one(fits)), [1, here - 2, 3]); assert.deepEqual([(await one(taken)).wants, (await see(taken)).done], [1, false])
  // The warehouse reads an accepted quote only. Nobody else reads it at all.
  assert.equal((await see(taken, 'warehouse')).short, 0); await refuses(see(fits, 'warehouse'), 'FORBIDDEN'); await refuses(see(fits, 'cashier'), 'FORBIDDEN'); for (const who of ['manager', 'finance', 'owner']) assert.equal((await see(fits, who)).short, 1)
  await set('UPDATE doc SET expires=? WHERE id=?', t.now - 1, fits); await refuses(see(fits), 'TRANSITION')
})
