// Fragrance development from the brief to the released batch, in both countries.
import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { open, refuses } from './rig.ts'
import type { Rig } from './rig.ts'

let t: Rig
type M = 'ID' | 'MY'
const both: M[] = ['ID', 'MY']
before(async () => { t = await open() })
after(async () => { await t.close() })
const row = async (id: string) => (await t.db.one('SELECT * FROM doc WHERE id=?', id))!
const save = async (m: M, who: string, kind: string, subject: string, data: object, id?: string) => t.do(m, who, 'doc.save', { kind, subject, data, ...(id ? { id, rev: (await row(id)).rev } : {}) })
const move = async (m: M, who: string, id: string, to: string) => t.do(m, who, 'doc.move', { id, rev: (await row(id)).rev, to, reason: 'Checked' })
const brief = { audience: 'Commuters', format: '30 ml', cost_target: 100, manufacturer: 'Lab', checkpoints: ['First'], evaluation: 'passed' }
const bom = { components: ['bottle|1|100|10000'], carton: 'A', packaging_reviewed: 'A', freight: 5 }
const spec = { reference: 'V-1', supplier: 'Lab', safety_evidence: ['Statement 1'], markets: ['ID'] }
const file = { batch: 'B', quality: 'pass', retention_sample: 'Shelf', packaging_copy: '1', documents: ['Synthetic'] }, papers = { packaging: 'match', lot_evidence: 'x', provenance: 'y', expiry_checked: true }

test('R021 R023 the approved version stays in force and readable while a new one is written, and after that one is turned down', async () => {
  for (const m of both) for (const [kind, who, subject, data, change, field] of [['brief', 'studio2', t.w[m].scent.pagi, brief, { evaluation: 'failed', format: 'NEW' }, 'format'], ['bom', 'studio2', t.w[m].sku.S01, bom, { carton: 'B' }, 'carton']] as const) {
    const id = await t.approve(m, 'studio', who, kind, subject!, data); assert.equal((await t.view(m, 'studio', 'doc', { id })).live, undefined, 'the version shown is the one in force')
    const read = async () => { const d = await t.view(m, 'studio', 'doc', { id }); return [d.data[field], d.live?.rev, d.live?.data[field]] }, was = (data as any)[field], now = (change as any)[field]
    await save(m, 'studio', kind, subject!, { ...data, ...change }, id); assert.deepEqual(await read(), [now, 1, was]); await move(m, 'studio', id, 'review'); await move(m, who, id, 'rejected'); assert.deepEqual(await read(), [now, 1, was])
    if (kind === 'brief') { const seen = await t.view(m, 'owner', 'doc', { id }); assert.equal(seen.live.data.manufacturer, 'Lab') }
    await move(m, who, id, 'retired'); assert.equal((await t.view(m, 'studio', 'doc', { id })).live, undefined)
  }
})
test('R023 one list of components is in force for each product', async () => {
  for (const m of both) {
    const sku = t.w[m].sku.V01!, a = await t.approve(m, 'studio', 'studio2', 'bom', sku, bom), b = await t.approve(m, 'studio', 'studio2', 'bom', sku, { ...bom, freight: 9 }); assert.deepEqual([(await row(a)).state, (await row(b)).state], ['retired', 'approved'])
    await save(m, 'studio', 'bom', sku, { ...bom, freight: 7 }, b); await t.approve(m, 'studio', 'studio2', 'bom', sku, { ...bom, freight: 8 }); assert.equal((await row(b)).live_rev, null, 'a version being rewritten gives way too')
  }
})
test('R021 R022 R023 R024 a paper of development says what it is about', async () => {
  for (const m of both) for (const [who, kind, data] of [['studio', 'brief', brief], ['studio', 'spec', spec], ['studio', 'bom', bom], ['studio', 'lotfile', file], ['buyer', 'authenticity', papers]] as const) await refuses(save(m, who, kind, '', data), 'SUBJECT')
})
test('R022 a specification is approved with safety evidence only', async () => {
  for (const m of both) { const { id } = await save(m, 'studio', 'spec', t.w[m].scent.pagi!, { ...spec, safety_evidence: [] }); await move(m, 'studio', id, 'review'); await refuses(move(m, 'studio2', id, 'approved'), 'EVIDENCE') }
})
test('R024 a failed result stops a batch at once, and it stays stopped while that result stands', async () => {
  for (const m of both) for (const [who, kind, lot, sku, good, bad] of [['studio', 'lotfile', t.w[m].lot.S01!, t.w[m].sku.S01!, file, { quality: 'fail' }], ['buyer', 'authenticity', t.w[m].lot.P01!, t.w[m].sku.P01!, papers, { packaging: 'mismatch' }]] as const) {
    const state = async () => (await t.db.one('SELECT state FROM lot WHERE id=?', lot))!.state; assert.equal(await state(), 'released'); assert(await t.free(sku) > 0)
    const { id } = await save(m, who, kind, lot, { ...good, ...bad }); assert.equal(await state(), 'held'); assert.equal(await t.free(sku), 0); await refuses(t.do(m, 'safety', 'lot.release', { id: lot, reason: 'The old paper is fine' }), 'QUALITY_FAILED')
    await save(m, who, kind, lot, good, id); await t.do(m, 'safety', 'lot.release', { id: lot, reason: 'Tested again' }); assert.equal(await state(), 'released')
  }
})
