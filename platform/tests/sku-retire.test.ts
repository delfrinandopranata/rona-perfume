// A product that is no longer made or bought leaves the range once nothing is open for it, and can come back as it was.
import { afterEach, beforeEach, test } from 'node:test'
import assert from 'node:assert/strict'
import { open, refuses } from './rig.ts'
import type { Rig } from './rig.ts'
import * as pub from '../server/public.ts'
import { DAY } from '../server/core.ts'

let t: Rig; beforeEach(async () => { t = await open() }); afterEach(async () => { await t.close() })
type M = 'ID' | 'MY'
const left = async (m: M, id: string) => Object.fromEntries((await t.view(m, 'buyer', 'skuleft', { id })).items.map((x: any) => [x.what, x.n]))
const retire = (m: M, id: string, who = 'buyer') => t.do(m, who, 'sku.retire', { id, reason: 'No longer made' })
/** Everything of this product has been sold or thrown away, and no set or shop uses it. */
const clear = (m: M, id: string) => t.db.batch([t.db.q("UPDATE stock SET qty=0 WHERE entity=?1 AND lot IN (SELECT id FROM lot WHERE entity=?1 AND sku=?2)", t.w[m].entity, id), t.db.q('UPDATE listing SET sku=NULL WHERE entity=? AND sku=?', t.w[m].entity, id)])
const shown = async (m: M, id: string) => JSON.stringify(await pub.catalogue(t.env, m, t.now)).includes(id)

for (const m of ['ID', 'MY'] as const) test(`R018 ${m}: a product leaves the range only when nothing is open, and comes back with its files and prices`, async () => {
  const k = t.w[m].sku.S01!, before = await left(m, k); assert(before.stock > 0); await refuses(retire(m, k), 'SKU_BUSY'); await refuses(retire(m, k, 'cashier'), 'FORBIDDEN'); assert(await shown(m, k))
  await clear(m, k); assert.deepEqual(await left(m, k), {}); await retire(m, k); await refuses(retire(m, k), 'SKU_RETIRED')
  await t.db.batch([t.db.q("DELETE FROM shop_page WHERE 1")]).catch(() => {}); assert.equal(await shown(m, k), false); assert.equal((await t.view(m, 'finance', 'prices')).items.some((x: any) => x.id === k), false)
  await refuses(t.do(m, 'warehouse', 'lot.receive', { location: t.w[m].store, sku: k, code: 'LATE', ownership: 'own', unit_cost: 1, expiry: '2031-01-01', good: 1, damaged: 0 }), 'SKU_RETIRED')
  // Its market file needs no renewal while it is out.
  await t.db.batch([t.db.q("UPDATE doc SET expires=? WHERE entity=? AND subject=? AND kind=?", t.now + 5 * DAY, t.w[m].entity, k, 'dossier.' + m)]); const renew = async () => (await t.view(m, 'safety', 'compliance')).renewals.some((x: any) => x.subject === k), job = async () => (await t.view(m, 'safety', 'work')).work.find((x: any) => x.id === 'renew')?.n ?? 0, n = await job(); assert.equal(await renew(), false)
  await t.do(m, 'owner', 'sku.restore', { id: k, reason: 'Made again' }); await refuses(t.do(m, 'owner', 'sku.restore', { id: k, reason: 'x' }), 'SKU_ACTIVE'); assert.equal(await renew(), true); assert.equal(await job(), n + 1); assert((await t.view(m, 'finance', 'prices')).items.find((x: any) => x.id === k).live, 'the price is still there')
})
test('R018 each kind of open work keeps a product in the range', async () => {
  const w = t.w.ID, k = w.sku.S01!; await t.web('ID', [{ sku: k, qty: 1 }]); assert.equal((await left('ID', k)).order, 1)
  const v = w.sku.V01!; assert.equal((await left('ID', v)).set, 1, 'a set is packed with this vial')
  const supplier = (await t.view('ID', 'buyer', 'purchasing')).suppliers.find((x: any) => x.state === 'approved').id, p = w.sku.P01!, had = (await left('ID', p)).po ?? 0; await t.do('ID', 'buyer', 'po.save', { supplier, lines: [{ sku: p, ordered: 3, unit_cost: 5 }] }); assert.equal((await left('ID', p)).po, had + 1)
  const s = await t.sale('ID', k), line = (await t.db.one('SELECT id FROM order_line WHERE order_id=?', s.id ?? s.order))!.id; await t.db.batch([t.db.q("INSERT INTO rma(id,entity,order_id,line,qty,reason,seal,state,value,due,at) VALUES('rm_x',?,?,?,1,'x','sealed','requested',1,1,?)", w.entity, s.id ?? s.order, line, t.now)]); assert.equal((await left('ID', k)).return, 1)
  const account = await t.approve('ID', 'buyer', 'finance', 'trade_account', 'acc', { legal_name: 'Fictional Trade', territories: ['ID'], rights: 'x', credit_limit: 99000000, contact: 'x', expires: '2030-01-01' })
  await t.approve('ID', 'buyer', 'finance', 'trade_quote', 'q1', { account, location: w.store, lines: [`${k}|30|300000`], min_units: 5, deposit: 0, lead_days: 1, sample_allowance: 0, artwork: 'A', partial: true, expires: '2030-01-01' }); assert.equal((await left('ID', k)).quote, 1)
  await refuses(t.do('ID', 'buyer', 'sku.retire', { id: t.w.MY.sku.S01!, reason: 'x' }), 'SKU')
})
