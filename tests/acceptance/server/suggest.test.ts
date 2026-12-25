// What to buy: only what the whole company lacks, and from whom each product was last bought.
import { DAY } from '../../../platform/server/core.ts'
import { assert, check, refusal } from '../lib/platform.ts'
import type { Rig, Row } from '../lib/platform.ts'

type M = 'ID' | 'MY'
let n = 0
const seller = (r: Rig, m: M, name: string, expires = '2027-11-01') => { const house = r.w[m].house.ember; return r.approve(m, 'buyer', 'finance', 'supplier', house, { legal_name: name, house, markets: [m], channels: ['*'], contact: 'Fictional', copy_rights: true, evidence: ['Example'], expires }) }
const order = (r: Rig, m: M, supplier: string, sku: string, unit_cost: number, more: Row = {}) => r.do(m, 'buyer', 'po.save', { supplier, terms: 'T' + unit_cost, lines: [{ sku, ordered: 10, min_units: 5, unit_cost, ...more }] })
const bought = async (r: Rig, m: M, skus: string[], who = 'buyer') => (await r.view(m, who, 'bought', { skus: skus.join(',') })).items as Row[]
const asked = async (r: Rig, m: M, sku: string) => ((await r.view(m, 'buyer', 'reorder')).items as Row[]).filter(i => i.sku === sku).reduce((a, i) => a + i.suggest, 0) as number
/** Sells three bottles and leaves none anywhere. */
async function short(r: Rig, m: M, sku: string) { for (let i = 0; i < 3; i++) await r.sale(m, sku); for (const s of await r.db.all("SELECT s.lot,s.location,s.qty FROM stock s JOIN lot l ON l.id=s.lot WHERE l.sku=? AND s.bucket='available' AND s.qty>0", sku)) await r.do(m, 'warehouse', 'stock.move', { lot: s.lot, location: s.location, from: 'available', to: 'damaged', qty: s.qty, reason: 'Water' }); const x = await asked(r, m, sku); assert(x >= 3); return x }
/** Released units in a place. */
async function put(r: Rig, m: M, sku: string, location: string, good: number, release = true) { const l = (await r.do(m, 'warehouse', 'lot.receive', { location, sku, code: 'PUT-' + ++n, ownership: 'purchased', supplier: r.w[m].doc['supplier.ember'], unit_cost: 1000, expiry: '2028-12-31', good, damaged: 0 })).id as string; if (release) await free(r, m, l); return l }
async function free(r: Rig, m: M, lot: string) { await r.approve(m, 'warehouse', 'safety', 'lotfile', lot, { ...JSON.parse((await r.db.one("SELECT data FROM doc WHERE entity=? AND kind='lotfile' LIMIT 1", r.w[m].entity))?.data ?? '{}') }).catch(() => 0); await r.approve(m, 'buyer', 'safety', 'authenticity', lot, { packaging: 'match', lot_evidence: 'x', provenance: 'x', expiry_checked: true }).catch(() => 0); await r.do(m, 'safety', 'lot.release', { id: lot, reason: 'Checked' }) }

for (const m of ['ID', 'MY'] as M[]) {
  const other = m === 'ID' ? 'MY' : 'ID'
  check('R026.3 R025.1', `${m}: a product names the supplier, cost and minimum of its last order that may still be repeated`, async r => {
    const w = r.w[m], sku = w.sku.P01, a = await seller(r, m, 'First'), b = await seller(r, m, 'Second', new Date(r.now + 20 * DAY).toISOString().slice(0, 10)), c = await seller(r, m, 'Third'); await order(r, m, a, sku, 700); await order(r, m, c, sku, 800); await order(r, m, b, sku, 900)
    const [x, ...rest] = await bought(r, m, [sku, sku]); assert.equal(rest.length, 0); assert.deepEqual([x.supplier, x.unit_cost, x.min_units, x.terms], [b, 900, 5, 'T900']); r.now += 25 * DAY; await r.db.batch([r.db.q('UPDATE session SET expires=?', r.now + DAY)]); assert.equal((await bought(r, m, [sku]))[0].supplier, c, 'the approval of the last one ran out')
    await r.do(m, 'finance', 'doc.move', { id: c, rev: 1, to: 'suspended', reason: 'Dispute' }); assert.equal((await bought(r, m, [sku]))[0].supplier, a, 'the next one is suspended'); assert.deepEqual(await bought(r, m, []), []); assert.deepEqual(await bought(r, m, ['sk_none', "x' OR 1=1"]), [])
  })
  check('R006.3 R026.3', `${m}: nobody reads what the other seller bought, and only roles that may know costs see them`, async r => {
    const sku = r.w[m].sku.P01, bad: string[] = []; await order(r, m, r.w[m].doc['supplier.ember'], sku, 777); if ((await bought(r, other, [sku])).length) bad.push('the other seller'); assert.equal((await bought(r, m, [sku])).length, 1)
    for (const who of Object.keys(r.w[m].who)) { let a: Row = {}; const c = await refusal(r.view(m, who, 'bought', { skus: sku }).then((x: Row) => { a = x })); const cost = await refusal(r.view(m, who, 'purchasing').then((x: Row) => { if (!JSON.stringify(x).includes('unit_cost')) throw Object.assign(Error(), { code: 'HIDDEN', status: 1 }) })); if (c === 'ACCEPTED' && JSON.stringify(a).includes('unit_cost') && cost !== 'ACCEPTED') bad.push(who + ' sees the cost') } assert.deepEqual(bad, [])
  })
  check('R036.2', `${m}: free units in a warehouse are used before new ones are bought, once and not twice`, async r => {
    const w = r.w[m], sku = w.sku.P01, need = await short(r, m, sku), depot = (await r.do(m, 'owner', 'location.save', { name: 'Depot', kind: 'warehouse', tz: m === 'ID' ? 'Asia/Jakarta' : 'Asia/Kuala_Lumpur' })).id
    const lot = await put(r, m, sku, depot, need - 1, false); assert.equal(await asked(r, m, sku), 1, 'units that wait for their check in the warehouse'); await free(r, m, lot); assert.equal(await asked(r, m, sku), 1, 'the same units once released'); await r.do(m, 'buyer', 'po.save', { supplier: w.doc['supplier.ember'], lines: [{ sku, ordered: 1, unit_cost: 1000 }] }); assert.equal(await asked(r, m, sku), 0)
    await r.do(m, 'safety', 'lot.hold', { id: lot, reason: 'Leak' }); assert.equal(await asked(r, m, sku), need - 1, 'held units are no supply')
  })
  check('R036.2', `${m}: units on their way from the warehouse to a store count once`, async r => {
    const w = r.w[m], sku = w.sku.P01, need = await short(r, m, sku), depot = (await r.do(m, 'owner', 'location.save', { name: 'Depot', kind: 'warehouse', tz: m === 'ID' ? 'Asia/Jakarta' : 'Asia/Kuala_Lumpur' })).id; await r.do(m, 'owner', 'location.source', { store: w.store, warehouse: depot }); const lot = await put(r, m, sku, depot, need); assert.equal(await asked(r, m, sku), 0)
    const t = await r.do(m, 'warehouse', 'transfer.send', { lot, from: depot, to: w.store, qty: need - 1 }); assert.equal(await asked(r, m, sku), 0, 'on the road'); await r.do(m, 'warehouse', 'transfer.receive', { id: t.id, received: need - 1 }); assert.equal(await asked(r, m, sku), 0, 'arrived'); await r.do(m, 'warehouse', 'stock.move', { lot, location: depot, from: 'available', to: 'damaged', qty: 1, reason: 'Water' }); assert.equal(await asked(r, m, sku), 1)
  })
}
