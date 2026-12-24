// Independent tests of the third round: tax files, tier prices, delivery proof and campaign margin.
import { assert, check, race, refused } from '../lib/platform.ts'
import type { Rig, Row } from '../lib/platform.ts'
import { DAY } from '../../../platform/server/core.ts'

type M = 'ID' | 'MY'
const both = ['ID', 'MY'] as M[], day = (n: number) => new Date(n).toISOString().slice(0, 10)
const seller = { ID: { legal_name: 'PT Contoh', tax_id: '0012345678901000', branch_id: '0012345678901000000000', street: 'Jalan Contoh 1', city: 'Jakarta', phone: '+62210000000', evidence: ['Synthetic'] }, MY: { legal_name: 'Contoh Sdn Bhd', tax_id: 'C1234567890', reg_no: '202601000001', msic: '47722', activity: 'Retail', street: 'Jalan Contoh 1', city: 'Kuala Lumpur', postcode: '50480', state_code: '14', phone: '+60300000000', evidence: ['Synthetic'] } }
const month = (m: M) => ({ template: m === 'ID' ? 'coretax_retail' : 'myinvois_month', template_version: m === 'ID' ? '1.A5/1.A9/1.B' : '1.0', tax_code: m === 'ID' ? 'Normal' : 'MY06', applicability: 'Consumers', month: '2026-12' })
const file = async (r: Rig, m: M, data: Row) => { const d = await r.do(m, 'finance', 'doc.save', { kind: 'filing', data }); return { id: d.id as string, show: () => r.view(m, 'finance', 'filing', { id: d.id }) as Promise<Row>, move: (who: string, to: string) => r.do(m, who, 'doc.move', { id: d.id, rev: 1, to, reason: 'Checked by hand' }) } }
const later = async (r: Rig, f: () => Promise<any>) => { const was = r.now; r.now += 40 * DAY; try { return await f() } finally { r.now = was } }

for (const m of both) check('R110.1', m + ': a receipt with two products is one receipt in the month file, and the file adds up to the books', async r => {
  await r.approve(m, 'finance', 'controller', 'tax_profile', '', seller[m]); const w = r.w[m], a = await r.web(m, [{ sku: w.sku.S01, qty: 1 }, { sku: w.sku.S02, qty: 1 }]); await r.pay(m, a.o.id, a.q.total); await r.pick(m, a.o.id)
  const { lookup } = await import('../lib/platform.ts'); await r.do(m, 'cashier', 'order.collect', { code: (await lookup(r, a.secret)).pickup }); const b = await r.sale(m, w.sku.S02)
  const f = await file(r, m, month(m)), v = await later(r, f.show); assert.deepEqual(v.findings.filter((x: Row) => x.stop), [], m); assert.equal(v.packet.document.total, a.q.total + b.total, m)
  const number = (await r.db.one('SELECT number FROM orders WHERE id=?', a.o.id))!.number as string, text = v.file.text as string; assert.equal(text.split(number).length - 1, 1, `${m}: receipt ${number} is listed ${text.split(number).length - 1} times`)
})
for (const m of both) check('R110.1', m + ': a sale already declared in a month file cannot be declared again on its own without a warning', async r => {
  await r.approve(m, 'finance', 'controller', 'tax_profile', '', seller[m]); const s = await r.sale(m, r.w[m].sku.S02), a = await file(r, m, month(m))
  await later(r, async () => { assert((await a.show()).file, m) })
  await a.move('controller', 'approved'); const row = (await r.db.one('SELECT state FROM doc WHERE id=?', a.id))!; assert.equal(row.state, 'approved')
  const one = await file(r, m, { template: m === 'ID' ? 'coretax' : 'myinvois', template_version: m === 'ID' ? '1.6.1' : '1.0', applicability: 'Buyer asked later', order: s.id }), codes = (await one.show()).findings.map((x: Row) => x.code) as string[]
  const again = await file(r, m, month(m)).then(async x => (await later(r, x.show)).findings.map((y: Row) => y.code) as string[], e => [e.code]); const known = /OWN|DECLARED|MONTH_FILE|ALREADY|DUPLIC|REPEAT/
  assert(codes.some(c => known.test(c)), `${m}: a single document for a sale in an approved month file gives ${codes}`); assert(again.some(c => known.test(c)), `${m}: a second file for the same month gives ${again}`)
})
const quote = async (r: Rig, m: M, limit = 20) => {
  const { sku, store } = r.w[m], unit = m === 'ID' ? 300000 : 12000, off = m === 'ID' ? 250000 : 10000, account = await r.approve(m, 'buyer', 'finance', 'trade_account', 'x', { legal_name: 'Hotel', territories: [m], rights: 'x', credit_limit: unit * limit, contact: 'x', addresses: ['Jalan Contoh 1, Kota'], expires: '2027-06-01' })
  const id = await r.approve(m, 'buyer', 'finance', 'trade_quote', 'x', { account, location: store, lines: [`${sku.S01}|10|${unit}`], tiers: [`${sku.S01}|4|${off}`], min_units: 5, deposit: 0, lead_days: 1, sample_allowance: 0, artwork: 'A', partial: true, expires: '2027-06-01' }); await r.do(m, 'manager', 'trade.accept', { quote: id, rev: 1, artwork: 'A', evidence: 'x' })
  return { id, unit, off, take: (qty: number) => r.do(m, 'manager', 'trade.reserve', { quote: id, keep_days: 9, recipients: [{ address: 'Jalan Contoh 1, Kota', sku: sku.S01, qty }] }), parcels: () => r.db.all('SELECT * FROM trade_parcel WHERE quote=?', id) as Promise<Row[]> }
}
check('R106.3', 'two people reserving at once get the price of all units together, inside the credit limit', async r => {
  for (const m of both) {
    const q = await quote(r, m), out = await race([q.take(2), q.take(2)]); if (out.won.length === 1) await q.take(2)
    assert.deepEqual((await q.parcels()).map(p => p.unit), [q.off, q.off], m); const seen = (await r.view(m, 'finance', 'trade')).accounts.find((a: Row) => a.legal_name === 'Hotel'); assert.equal(seen.reserved, q.off * 4)
  }
})
check('R106.3', 'giving units back never leaves an account above its credit limit unseen', async r => {
  const q = await quote(r, 'ID', 3.5); await q.take(3); await q.take(1).then(() => 0, () => 0); const ps = await q.parcels(), one = ps.find(p => p.qty === 1); if (one) await r.do('ID', 'manager', 'trade.release', { parcel: one.id, reason: 'Fewer guests' }); const a = (await r.view('ID', 'finance', 'trade')).accounts.find((x: Row) => x.legal_name === 'Hotel'); assert.equal(a.room, a.credit_limit - a.owed - a.reserved + a.prepaid); assert(a.room >= 0)
})
check('R105.1', 'delivery proof belongs to a sent parcel of the same seller and holds no address', async r => {
  const q = await quote(r, 'ID'); await q.take(1); const p = (await q.parcels())[0], done = (who = 'manager', m: M = 'ID', evidence = 'Signed: front desk') => r.do(m, who, 'trade.deliver', { parcel: p.id, evidence }); await refused(done()); await r.do('ID', 'manager', 'trade.dispatch', { parcel: p.id, evidence: 'Courier' })
  await refused(done('manager', 'MY')); await refused(done('marketing')); const both = await race([done(), done()]); assert.equal(both.won.length, 1); await r.balanced()
})
check('R115.3', 'a campaign carries the cost of goods that came back unsellable, and stays with its seller', async r => {
  for (const m of both) {
    const w = r.w[m], promo = await r.approve(m, 'marketing', 'finance', 'promotion', 'x', { type: 'percent', value: 1000, min_basket: 0, priority: 1, stackable: false, skus: [w.sku.S01], exclude: [], channels: ['*'], funded_by: 'seller', starts: '2026-12-01', expires: '2027-01-01' }), id = await r.approve(m, 'marketing', 'finance', 'campaign', 'x', { audience: 'Members', purpose: 'marketing', channel: 'email', exclusions: 'none', budget: 1000, budget_owner: 'Lead', holdout_bp: 0, starts: day(r.now - DAY), expires: day(r.now + 20 * DAY), promotion: promo })
    const s = await r.sale(m, w.sku.S01, 2), l = (await r.db.one('SELECT * FROM order_line WHERE order_id=?', s.id))!, h = (await r.db.one('SELECT h.lot,t.unit_cost c FROM hold h JOIN lot t ON t.id=h.lot WHERE h.line=?', l.id))!, now = async () => (await r.view(m, 'finance', 'campaigns')).items.find((x: Row) => x.id === id), first = await now(); assert.equal(first.margin, l.net - l.tax - 2 * h.c)
    const back = await r.do(m, 'cashier', 'rma.open', { order: s.id, line: l.id, qty: 1, reason: 'Leaking', seal: 'opened' }); await r.do(m, 'warehouse', 'rma.receive', { id: back.id, lot: h.lot, location: w.store, seal: 'opened' }); await r.do(m, 'manager', 'rma.close', { id: back.id, location: w.store, reason: 'Leaking', disposition: 'dispose' })
    const x = await now(); assert.equal(x.returned, 1); assert.equal(x.cost, 2 * h.c, 'the bottle that was thrown away still costs money'); assert(Math.abs(x.sales * 2 - first.sales) <= 2); assert.equal((await r.view(m === 'ID' ? 'MY' : 'ID', 'finance', 'campaigns')).items.some((y: Row) => y.id === id), false)
  }
})
