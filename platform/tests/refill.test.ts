// A refilled bottle after it left the store: its record stands, and a recall of the liquid finds its owner.
import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { staff } from '../tools/seed.ts'
import { open, refuses } from './rig.ts'
import type { Rig } from './rig.ts'
import type { Row } from '../server/core.ts'
import { DAY } from '../server/core.ts'

let t: Rig
type M = 'ID' | 'MY'
const both: M[] = ['ID', 'MY'], src: Record<string, string> = {}
const iso = (n: number) => new Date(t.now + n * DAY + 8 * 3600000).toISOString().slice(0, 10)
before(async () => {
  t = await open()
  for (const m of both) {
    const w = t.w[m], x = await t.do(m, 'warehouse', 'lot.receive', { location: w.store, sku: w.sku.R01, code: 'LIQ-' + m, ownership: 'own', unit_cost: 3, expiry: iso(700), good: 400, damaged: 0 }); src[m] = x.id
    await t.approve(m, 'studio', 'safety', 'lotfile', x.id, { batch: 'B', quality: 'pass', retention_sample: 'S', packaging_copy: '1', documents: ['x'] }); await t.do(m, 'safety', 'lot.release', { id: x.id, reason: 'Complete' })
    await t.approve(m, 'manager', 'safety', 'refill', w.sku.S01!, { market: m, manufacturer_ok: true, process: 'x', safety_ok: true, location: w.store, evidence: ['x'], expires: iso(300) })
  }
})
after(async () => { await t.close() })
const job = (m: M, more: object = {}) => ({ sku: t.w[m].sku.S01, bottle_brand: 'own', bottle_ml: 30, condition: 'good', owner_confirmed: true, source_lot: src[m], bottle_lot: 'ENG-1', measured_ul: 30000, loss_ul: 0, inspection: 'pass', ...more })
const save = (m: M, data: object, id?: string, rev?: number) => t.do(m, 'adviser', 'doc.save', { kind: 'refill_job', data, ...(id ? { id, rev } : {}) })
const fill = async (m: M, more: object = {}) => { const d = await save(m, job(m, more)); await t.do(m, 'adviser', 'refill.finish', { job: d.id, rev: 1, location: t.w[m].store, pass: true, reason: 'Inspected' }); return d.id as string }

test('R103 a finished refill record can no longer be rewritten', async () => {
  for (const m of both) {
    const id = await fill(m); await refuses(save(m, job(m, { measured_ul: 100 }), id, 1), 'CLOSED')
    await t.do(m, 'adviser', 'doc.move', { id, rev: 1, to: 'closed', reason: 'Collected' }); await refuses(save(m, job(m, { source_lot: 'other', bottle_lot: 'X' }), id, 1), 'CLOSED')
  }
})
test('R103 the order number on a refill belongs to an order of this company', async () => {
  const there = await t.sale('MY', t.w.MY.sku.S01!), number = async (id: string) => (await t.db.one('SELECT number FROM orders WHERE id=?', id))!.number as string
  await refuses(save('ID', job('ID', { receipt: 'NOPE-1' })), 'ORDER'); await refuses(save('ID', job('ID', { receipt: await number(there.id) })), 'ORDER')
})
test('R103 a refill belongs to the store that has the bottle, and other stores neither see nor count it', async () => {
  const w = t.w.ID, crew = async (name: string, at: string[]) => { w.who[name] = await staff(t.env, w.entity, 'id.' + name, at.map(l => ['manager', l] as ['manager', string]), t.now) }; await crew('away', [w.second!]); await crew('both', [w.store, w.second!])
  const put = (who: string, more: object = {}, id?: string, rev?: number) => t.do('ID', who, 'doc.save', { kind: 'refill_job', data: job('ID', more), ...(id ? { id, rev } : {}) }), sees = async (who: string, id: string) => ((await t.view('ID', who, 'docs', { kind: 'refill_job' })).items as Row[]).some(j => j.id === id), due = async (who: string) => ((await t.view('ID', who, 'work')).work as Row[]).find(j => j.id === 'refill')?.n ?? 0
  const at = async (id: string) => JSON.parse((await t.db.one('SELECT data FROM doc WHERE id=?', id))!.data).location, was = [await due('manager'), await due('away')]
  const d = await put('away', { bottle_lot: 'ENG-2' }); assert.equal(await at(d.id), w.second, 'the only store of who writes it')
  assert.deepEqual([await sees('away', d.id), await sees('manager', d.id), await sees('both', d.id)], [true, false, true]); assert.deepEqual([await due('manager'), await due('away')], [was[0], was[1]! + 1])
  await refuses(t.view('ID', 'manager', 'doc', { id: d.id }), 'FORBIDDEN'); await refuses(put('manager', { location: w.store }, d.id, 1), 'LOCATION'); await refuses(t.do('ID', 'manager', 'doc.move', { id: d.id, rev: 1, to: 'closed', reason: 'x' }), 'LOCATION')
  await refuses(t.do('ID', 'both', 'refill.finish', { job: d.id, rev: 1, location: w.store, pass: true, reason: 'Inspected' }), 'REFILL_STORE')
  await refuses(put('both'), 'REFILL_STORE'); await refuses(put('both', { location: 'lo_nowhere' }), 'LOCATION'); assert.equal(await at((await put('both', { location: w.store })).id), w.store)
  // A record from before this has no store, so every store can still finish it.
  const old = await put('manager', { bottle_lot: 'ENG-3' }); await t.db.batch([t.db.q("UPDATE doc SET data=json_remove(data,'$.location') WHERE id=?", old.id)]); assert.deepEqual([await sees('away', old.id), await sees('manager', old.id)], [true, true]); assert.equal(await due('away'), was[1]! + 2)
  assert.equal((await t.view('ID', 'manager', 'doc', { id: old.id })).data.bottle_lot, 'ENG-3'); await t.do('ID', 'manager', 'refill.finish', { job: old.id, rev: 1, location: w.store, pass: true, reason: 'Inspected' })
})
test('R091 a recall of a liquid names each refilled bottle and leads to the order of its owner', async () => {
  for (const m of both) {
    const sale = await t.sale(m, t.w[m].sku.S01!), number = (await t.db.one('SELECT number FROM orders WHERE id=?', sale.id))!.number as string, known = await fill(m, { receipt: ' ' + number.toLowerCase(), bottle_lot: 'ENG-7' }), unknown = await fill(m, { bottle_lot: 'ENG-8' })
    const r = await t.do(m, 'safety', 'recall.open', { lot: src[m], reason: 'Wrong oil' }), items = (await t.view(m, 'safety', 'recall', { id: r.id })).items as Row[], of = (id: string) => items.find(i => i.target === 'refill:' + id)!
    assert.deepEqual([of(known).number, of(known).order_id, of(known).bottle, of(known).name, of(known).place], [number, sale.id, 'ENG-7', 'Pagi', t.w[m].store]); assert.equal(typeof of(known).at, 'number')
    assert.deepEqual([of(unknown).number, of(unknown).bottle], [null, 'ENG-8'])
  }
})
