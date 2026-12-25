// Independent tests of purchase order versions, consignment terms and digital gift value, from the wording of R026, R028 and R099.
import { assert, check, http, cookieFor, key, race, refused } from '../lib/platform.ts'
import type { Rig, Row } from '../lib/platform.ts'
import { DAY } from '../../../platform/server/core.ts'

type M = 'ID' | 'MY'
const iso = (n: number) => new Date(n).toISOString().slice(0, 10)
const receive = (r: Rig, po: string, good: number) => r.do('ID', 'warehouse', 'lot.receive', { location: r.w.ID.store, sku: r.w.ID.sku.P01, code: 'T-' + crypto.randomUUID().slice(0, 6), po, ownership: 'purchased', expiry: '2028-01-01', good, damaged: 0 })
check('R026.3 R026.1', 'a new version never loses a carton that arrives at the same moment and stays with its seller', async r => {
  const line = { sku: r.w.ID.sku.P01, ordered: 12, unit_cost: 400000, min_units: 6, schedule: [{ day: '2027-01-10', units: 12 }] }, supplier = r.w.ID.doc['supplier.ember'], po = await r.do('ID', 'buyer', 'po.save', { supplier, lines: [line] })
  const next = (rev: number, ordered: number, who = 'buyer', m: M = 'ID') => r.do(m, who, 'po.save', { id: po.id, rev, supplier, reason: 'Supplier changed the amount', lines: [{ ...line, ordered, schedule: [] }] })
  await refused(next(1, 8, 'cashier')); await refused(next(1, 8, 'buyer', 'MY')); await receive(r, po.id, 5)
  const both = await race([next(1, 8), next(1, 9)]); assert.equal(both.won.length, 1, 'one of two edits of the same version wins')
  await race([next(2, 6), receive(r, po.id, 3)]); const l = (await r.db.one('SELECT ordered,received FROM po_line WHERE po=?', po.id))!, kept = (await r.db.one('SELECT sum(s.qty) n FROM stock s JOIN lot l ON l.id=s.lot WHERE l.po=?', po.id))!.n
  assert.equal(l.received, kept); assert(l.received <= Math.max(l.ordered, 8)); await refused(next(3, 1)); const revs = await r.db.all('SELECT rev,body FROM po_rev WHERE po=? ORDER BY rev', po.id) as Row[]; assert.equal(JSON.parse(revs[0].body).lines[0].ordered, 12, 'the first version still reads as it was agreed'); await r.balanced()
})
check('R028.2 R028.1', 'terms of one seller never apply to another, and an unapproved agreement changes nothing', async r => {
  const deal = { commission_basis: 'share', commission_bp: 2500, return_days: 10, evidence: ['Signed'], expires: iso(r.now + 300 * DAY) }, w = r.w.MY, supplier = w.doc['supplier.ember'], take = (code: string) => r.do('MY', 'warehouse', 'lot.receive', { location: w.store, sku: w.sku.P01, code, supplier, ownership: 'consignment', unit_cost: 5000, expiry: '2028-01-01', good: 4, damaged: 0 })
  await r.approve('ID', 'buyer', 'finance', 'consignment', r.w.ID.doc['supplier.ember'], deal); const draft = await r.do('MY', 'buyer', 'doc.save', { kind: 'consignment', subject: supplier, data: deal }); assert(draft.id)
  const a = await take('C-1'), at = async (id: string) => (await r.db.one('SELECT commission_bp,return_by FROM lot WHERE id=?', id))!; assert.equal((await at(a.id)).commission_bp, null); await refused(r.do('MY', 'buyer', 'doc.move', { id: draft.id, rev: 1, to: 'approved', reason: 'Self' }))
  await r.approve('MY', 'buyer', 'finance', 'consignment', supplier, deal); const b = await at((await take('C-2')).id); assert.equal(b.commission_bp, 2500); assert.equal(b.return_by, r.now + 10 * DAY)
})
const value = async (r: Rig) => {
  await r.approve('ID', 'finance', 'owner', 'digital_value', '', { legal_treatment: 'Synthetic', accounting_treatment: 'Liability', refund_rule: 'Unused goes back', amounts: [{ amount: 500000 }], valid_days: 30, evidence: ['Memo'], expires: iso(r.now + 300 * DAY) })
  const shift = (await r.do('ID', 'cashier', 'shift.open', { till: r.w.ID.till, float: 1000000 })).id as string, sell = async () => { const g = await r.do('ID', 'cashier', 'gift_value.sell', { shift, amount: 500000, kind: 'cash' }); return { id: g.id as string, code: (await r.view('ID', 'cashier', 'gift_code', { id: g.id })).code as string } }
  const lines = [{ sku: r.w.ID.sku.S01, qty: 1 }], price = (await r.view('ID', 'cashier', 'price', { lines: JSON.stringify(lines) })).total as number
  return { shift, sell, price, buy: (code: string, m = price) => r.do('ID', 'cashier', 'pos.sale', { shift, lines, expect: price, tenders: [{ kind: 'gift_value', amount: m, code }, ...(m < price ? [{ kind: 'cash', amount: price - m }] : [])] }), left: async (code: string) => (await r.do('ID', 'cashier', 'gift_value.check', { code })).balance as number }
}
check('R099.3', 'gift value cannot be spent and taken back at once, used by another seller, or used after it ends', async r => {
  const v = await value(r), g = await v.sell(), back = () => r.dual('ID', 'cashier', 'manager', 'gift_value.cancel', { id: g.id, shift: v.shift, reason: 'Changed mind' })
  const out = await race([v.buy(g.code), back()]); assert.equal(out.won.length, 1, 'only one of the two happens'); await r.balanced(); assert.equal(await r.account('ID', 'gift_liability') + await v.left(g.code), 0)
  const h = await v.sell(), my = (await r.do('MY', 'cashier', 'shift.open', { till: r.w.MY.till, float: 0 })).id; assert(my); await refused(r.do('MY', 'cashier', 'gift_value.check', { code: h.code })); await refused(r.view('ID', 'manager', 'gift_code', { id: h.id }))
  assert.equal((await r.db.one('SELECT expires n FROM gift_value WHERE id=?', h.id))!.n, r.now + 30 * DAY); await r.db.batch([r.db.q('UPDATE gift_value SET expires=? WHERE id=?', r.now - 1, h.id)]); await refused(v.buy(h.code)); assert.equal(await v.left(h.code), 500000, 'the money is still owed')
})
check('R099.3 R008.4', 'no store, log or answer keeps a gift code, and the drawer counts the money', async r => {
  const v = await value(r), before = (await r.db.one('SELECT COALESCE(sum(amount),0) n FROM tender WHERE shift=? AND kind=?', v.shift, 'cash'))!.n, g = await v.sell(), part = 100000; assert.equal((await r.db.one('SELECT sum(amount) n FROM tender WHERE shift=? AND kind=?', v.shift, 'cash'))!.n, before + 500000)
  await v.buy(g.code, part); assert.equal(await v.left(g.code), 400000); const flat = (s: string) => s.replace(/[^A-Za-z0-9]/g, '').toUpperCase()
  for (const { name } of await r.db.all("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE '\\_%' ESCAPE '\\' AND name NOT LIKE 'sqlite%'") as Row[]) assert(!flat(JSON.stringify(await r.db.all(`SELECT * FROM "${name}"`))).includes(flat(g.code)), name + ' holds the code')
  const cookie = await cookieFor(r, 'ID', 'cashier'), res = await http(r, 'POST', '/api/v1/staff/do/gift_value.check', { cookie, body: { code: 'WRONG-CODE-0000' }, headers: { 'idempotency-key': key() } }); assert.notEqual(res.status, 200); assert(!res.text.includes('WRONG')); await r.balanced()
})
check('R099.3', 'a cancelled sale puts gift value back on the gift and never into cash', async r => {
  const v = await value(r), g = await v.sell(), s = await v.buy(g.code), o = s.id, l = (await r.db.one('SELECT * FROM order_line WHERE order_id=?', o))!, lot = (await r.db.one('SELECT lot FROM hold WHERE order_id=?', o))!.lot, t = (await r.db.one("SELECT * FROM tender WHERE order_id=? AND kind='gift_value'", o))!
  const rma = await r.do('ID', 'cashier', 'rma.open', { order: o, line: l.id, qty: 1, reason: 'Unwanted', seal: 'sealed' }); await r.do('ID', 'warehouse', 'rma.receive', { id: rma.id, lot, location: r.w.ID.store, seal: 'sealed' }); await r.do('ID', 'manager', 'rma.close', { id: rma.id, location: r.w.ID.store, reason: 'Checked', disposition: 'restock' })
  const held = await v.left(g.code), cash = await r.account('ID', 'cash'); assert.equal(held, 500000 - v.price); assert.equal(t.amount, v.price)
  const q = await r.dual('ID', 'cashier', 'manager', 'refund.request', { order: o, tender: t.id, amount: v.price, reason: 'Returned', rma: rma.id }).catch(async e => { throw new Error('refund.request: ' + e.code) }); await r.do('ID', 'manager', 'refund.confirm', { id: q.id, outcome: 'confirmed' })
  assert.equal(await v.left(g.code), 500000); assert.equal(await r.account('ID', 'cash'), cash); await r.balanced()
})
