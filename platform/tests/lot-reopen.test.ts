// A rejected lot was final. One press on the wrong lot, and goods that were fine could only be destroyed or sent back.
import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { open, refuses } from './rig.ts'
import type { Rig } from './rig.ts'
import type { Row } from '../server/core.ts'

type M = 'ID' | 'MY'
let t: Rig, n = 0
before(async () => { t = await open() }); after(async () => { await t.close() })
const receive = async (m: M, good = 6, damaged = 0) => (await t.do(m, 'warehouse', 'lot.receive', { location: t.w[m].store, sku: t.w[m].sku.S01, code: 'RJ-' + ++n, ownership: 'own', unit_cost: 1000, expiry: '2028-12-31', good, damaged })).id as string
const paper = (m: M, id: string, quality = 'pass') => t.approve(m, 'studio', 'safety', 'lotfile', id, { batch: 'X', quality, retention_sample: 'Shelf A', packaging_copy: 'Edition 1', documents: ['Synthetic certificate'] })
const reject = (m: M, id: string, who = 'safety') => t.do(m, who, 'lot.reject', { id, reason: 'Leaks' }), back = (m: M, id: string, who = 'safety') => t.do(m, who, 'lot.reopen', { id, reason: 'It was the lot beside it' })
const state = async (id: string) => (await t.db.one('SELECT state FROM lot WHERE id=?', id))!.state, job = async (m: M) => (await t.view(m, 'safety', 'work')).work.find((x: Row) => x.id === 'heldlot')?.n ?? 0
const units = async (id: string, bucket: string) => (await t.db.one('SELECT COALESCE(sum(qty),0) n FROM stock WHERE lot=? AND bucket=?', id, bucket))!.n

for (const m of ['ID', 'MY'] as const) test(`${m}: a lot rejected by mistake goes back on hold, and sells only after a release`, async () => {
  const w = t.w[m], id = await receive(m); await paper(m, id); await reject(m, id); const free = await t.free(w.sku.S01!), jobs = await job(m)
  await back(m, id); assert.equal(await state(id), 'held'); assert.equal(await t.free(w.sku.S01!), free, 'nothing is for sale yet'); assert.equal(await units(id, 'quarantine'), 6); assert.equal(await job(m), jobs + 1, 'safety has to decide again')
  const x = await t.view(m, 'safety', 'lot', { id }), name = (await t.db.one('SELECT name FROM staff WHERE id=?', w.who.safety.staff))!.name; assert.deepEqual([x.held_at, x.held_name, x.held_why], [t.now, name, 'It was the lot beside it'])
  await t.do(m, 'safety', 'lot.release', { id, reason: 'Checked' }); assert.equal(await units(id, 'available'), 6); assert.equal(await t.free(w.sku.S01!), free + 6); await t.balanced()
})
test('only safety takes a rejection back, and only of a rejected lot', async () => {
  const id = await receive('ID'); await refuses(back('ID', id), 'LOT_STATE'); await reject('ID', id, 'buyer')
  for (const who of ['buyer', 'warehouse', 'manager', 'cashier']) await refuses(back('ID', id, who), 'FORBIDDEN'); await refuses(back('MY', id), 'LOT')
  await back('ID', id); await refuses(back('ID', id), 'LOT_STATE')
})
test('the release keeps its own checks', async () => {
  const id = await receive('ID'); await reject('ID', id); await back('ID', id); await refuses(t.do('ID', 'safety', 'lot.release', { id, reason: 'Checked' }), 'DOSSIER_INCOMPLETE'); assert.equal(await state(id), 'held')
})
test('a lot with nothing left stays rejected', async () => {
  const id = await receive('ID', 2, 1); await reject('ID', id)
  await t.do('ID', 'warehouse', 'stock.move', { lot: id, location: t.w.ID.store, from: 'quarantine', to: 'disposed', qty: 2, reason: 'Destroyed' }); await t.do('ID', 'warehouse', 'stock.move', { lot: id, location: t.w.ID.store, from: 'damaged', to: 'disposed', qty: 1, reason: 'Destroyed' })
  await refuses(back('ID', id), 'LOT_GONE'); assert.equal(await state(id), 'rejected'); await t.balanced()
})
