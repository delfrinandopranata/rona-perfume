// The paper of a trade quote: what the buyer reads, and nothing from inside the company.
import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { open, refuses } from './rig.ts'
import type { Rig } from './rig.ts'
import type { Row } from '../server/core.ts'

let t: Rig
before(async () => { t = await open() }); after(async () => { await t.close() })
for (const m of ['ID', 'MY'] as const) test(`${m}: a quote on paper`, async () => {
  const w = t.w[m], sku = w.sku.P01!, other = w.sku.S01!, unit = m === 'ID' ? 300000 : 9000, see = (id: string, who = 'buyer') => t.view(m, who, 'trade.paper', { id }) as Promise<Row>
  const account = await t.approve(m, 'buyer', 'finance', 'trade_account', '', { legal_name: 'Example Hotel', territories: [m], rights: 'SECRET-RIGHTS', credit_limit: 9000000000, contact: 'SECRET-CONTACT', expires: '2027-06-01' })
  const data = { account, location: w.store, lines: [`${sku}|12|${unit}`, `${other}|2|${unit}`], tiers: [`${sku}|10|${unit - 1000}`], min_units: 3, deposit: 5000, lead_days: 7, sample_allowance: 2, artwork: 'EDITION-7', partial: true, expires: '2027-01-09' }
  const id = (await t.do(m, 'buyer', 'doc.save', { kind: 'trade_quote', subject: '', data })).id as string; await refuses(see(id), 'TRANSITION'); await t.do(m, 'buyer', 'doc.move', { id, rev: 1, to: 'review', reason: 'Ready' }); await refuses(see(id), 'TRANSITION'); await t.do(m, 'finance', 'doc.move', { id, rev: 1, to: 'approved', reason: 'SECRET-NOTE' })
  // Twelve units reach the cheaper step. The page and the quote itself come to the same total and tax.
  const x = await see(id), q = ((await t.view(m, 'buyer', 'trade', { quote: id })).quotes as Row[]).find(r => r.id === id)!; assert.equal(x.total, 12 * (unit - 1000) + 2 * unit); assert.deepEqual([x.total, x.tax], [q.total, q.tax])
  assert.deepEqual(x.items.map((r: Row) => [r.id, r.qty, r.unit, r.sum, r.steps.length]), [[sku, 12, unit - 1000, 12 * (unit - 1000), 2], [other, 2, unit, 2 * unit, 1]]); assert.deepEqual(x.items[0].steps, [{ from: 1, unit }, { from: 10, unit: unit - 1000 }])
  assert.deepEqual([x.buyer, x.deposit, x.lead_days, x.min_units, x.samples, x.artwork, x.partial, x.accepted, x.expires], ['Example Hotel', 5000, 7, 3, 2, 'EDITION-7', true, null, q.expires]); assert.ok(x.ref.endsWith('-1') && x.seller.name && x.approved)
  const said = JSON.stringify(x); assert.doesNotMatch(said, /SECRET|cost|credit|margin|evidence|editor|stock/)
  // Accepted: the same paper says when. The tax identity takes over as soon as it is approved.
  await t.do(m, 'buyer', 'trade.accept', { quote: id, rev: 1, artwork: 'EDITION-7', evidence: 'SECRET-PROOF' }); const y = await see(id, 'finance'); assert.equal(y.state, 'accepted'); assert.equal(y.accepted, t.now); assert.doesNotMatch(JSON.stringify(y), /SECRET/)
  await t.db.batch([t.db.q("INSERT INTO doc(id,entity,kind,subject,state,rev,live_rev,data,editor,updated) VALUES(?,?,'tax_profile','','approved',1,1,?,'x',?)", 'dc_tax_' + m, w.entity, JSON.stringify({ legal_name: 'PT Example', tax_id: '0123', street: 'Jalan Contoh 1', city: 'Kota Contoh', postcode: '12345', phone: '+62 0', evidence: ['SECRET-FILE'] }), t.now + 1)]); const z = await see(id); assert.deepEqual(z.seller, { name: 'PT Example', address: 'Jalan Contoh 1, 12345 Kota Contoh', tax_id: '0123', phone: '+62 0' }); assert.doesNotMatch(JSON.stringify(z), /SECRET/)
  for (const who of ['warehouse', 'cashier']) await refuses(see(id, who), 'FORBIDDEN'); await refuses(t.view(m === 'ID' ? 'MY' : 'ID', 'buyer', 'trade.paper', { id }), 'DOC')
  // One that ran out is no offer any more.
  const late = await t.approve(m, 'buyer', 'finance', 'trade_quote', '', data); assert.equal((await see(late)).state, 'approved'); await t.db.batch([t.db.q('UPDATE doc SET expires=? WHERE id=?', t.now, late)]); await refuses(see(late), 'TRANSITION')
})
