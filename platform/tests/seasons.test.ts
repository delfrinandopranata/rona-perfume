// Gift seasons from the plan to the last day, and the audience of a campaign, in both countries.
import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { open, refuses } from './rig.ts'
import type { Rig } from './rig.ts'
import { DAY } from '../server/core.ts'

let t: Rig
type M = 'ID' | 'MY'
const both: M[] = ['ID', 'MY']
before(async () => { t = await open() })
after(async () => { await t.close() })
const iso = (n: number) => new Date(t.now + n * DAY + 8 * 3600000).toISOString().slice(0, 10)
const plan = (m: M, more: object = {}) => ({ event: 'Hari Raya', event_day: iso(60), cutoff: iso(40), promise: iso(50), promise_note_id: 'Tiba sebelum hari raya', promise_note_ms: 'Tiba sebelum hari raya', promise_note_en: 'Before the holiday', pack_capacity: 200, imagery: t.w[m].doc.media, fallback: 'Collect in the store', ...more })
const shifted = { promise_note_id: 'Digeser ke setelah hari raya', promise_note_ms: 'Dianjak ke selepas hari raya', promise_note_en: 'Moved to after the holiday' }
const save = (m: M, more: object = {}) => t.do(m, 'marketing', 'doc.save', { kind: 'season', data: plan(m, more) })
const move = async (m: M, who: string, id: string, to: string) => t.do(m, who, 'doc.move', { id, rev: (await t.db.one('SELECT rev FROM doc WHERE id=?', id))!.rev, to, reason: 'Checked' })
const approve = async (m: M, more: object = {}) => { const { id } = await save(m, more); await move(m, 'marketing', id, 'review'); return (await move(m, 'owner', id, 'approved')).state }

test('R107 orders for a season close before its gifts are promised and before the event', async () => {
  for (const m of both) {
    await refuses(save(m, { cutoff: iso(51) }), 'SEASON_DAYS'); await refuses(save(m, { cutoff: iso(61), promise: iso(62) }), 'SEASON_DAYS'); await refuses(save(m, { promise: iso(61) }), 'PROMISE_LATE')
    assert.equal(await approve(m), 'approved'); assert.equal(await approve(m, { promise: iso(61), ...shifted }), 'approved')
  }
})
test('R107 a plan typed wrong before this check can still be stopped', async () => {
  const { id } = await save('ID'); await t.db.batch([t.db.q("UPDATE doc SET data=json_set(data,'$.cutoff',?) WHERE id=?", iso(70), id)])
  await refuses(move('ID', 'marketing', id, 'review'), 'SEASON_DAYS'); assert.equal((await move('ID', 'marketing', id, 'retired')).state, 'retired')
})
test('R107 a promise moved after a late approval lies ahead, not in the past', async () => {
  for (const m of both) {
    const late = { cutoff: iso(-10), ...shifted }
    await refuses(approve(m, { ...late, promise: iso(-5) }), 'PROMISE_NOT_UPDATED'); assert.equal(await approve(m, { ...late, promise: iso(3) }), 'approved')
  }
})
test('R107 the picture of a season may be used in this country until the event', async () => {
  for (const m of both) {
    const w = t.w[m], old = (await t.db.one('SELECT data,subject FROM doc WHERE id=?', w.doc.media))!, media = (more: object) => t.approve(m, 'marketing', 'editor', 'media', old.subject, { ...JSON.parse(old.data), ...more })
    const short = await media({ expires: iso(59) }); await refuses(approve(m, { imagery: short }), 'IMAGERY'); assert.equal(await approve(m, { imagery: short, event_day: iso(59) }), 'approved')
    const other = await media({ markets: [m === 'ID' ? 'MY' : 'ID'] }); await refuses(approve(m, { imagery: other }), 'IMAGERY')
    const offered = (await t.view(m, 'marketing', 'choices')).pictures.map((p: any) => p.id); assert(offered.includes(short)); assert(!offered.includes(other))
  }
})
test('R107 a season names a product of this seller', async () => {
  for (const m of both) { await refuses(save(m, { sku: 'sk_typo' }), 'SKU'); await refuses(save(m, { sku: t.w[m === 'ID' ? 'MY' : 'ID'].sku.S01 }), 'SKU'); assert((await save(m, { sku: t.w[m].sku.S01 })).id) }
})
test('R107 customers read the promise in three languages, and each says that the day moved', async () => {
  for (const m of both) { await refuses(save(m, { promise_note_ms: '' }), 'INPUT'); await refuses(save(m, { promise: iso(61), ...shifted, promise_note_ms: 'Selepas hari raya' }), 'PROMISE_LATE') }
})
test('R107 a season whose words the shop would leave out is not approved', async () => {
  for (const m of both) for (const words of [{ event: 'Heals stress' }, { promise_note_id: 'Mengobati sakit kepala' }, { promise_note_en: 'Lasts all day long' }]) { const { id } = await save(m, words); await refuses(move(m, 'marketing', id, 'review'), 'CLAIM_REFUSED'); assert.equal((await move(m, 'marketing', id, 'retired')).state, 'retired') }
})
test('R107 a season written before with one note is still approved and stopped', async () => {
  const { id } = await save('ID'); await t.db.batch([t.db.q("UPDATE doc SET data=json_set(json_remove(data,'$.promise_note_id','$.promise_note_ms','$.promise_note_en'),'$.promise_note','Before the holiday') WHERE id=?", id)])
  await move('ID', 'marketing', id, 'review'); assert.equal((await move('ID', 'owner', id, 'approved')).state, 'approved')
})
test('R115 a campaign says when it counted only part of a large audience', async () => {
  const e = t.w.ID.entity, id = await t.approve('ID', 'marketing', 'finance', 'campaign', '', { audience: 'Members', purpose: 'marketing', channel: 'sms', exclusions: 'None', budget: 0, budget_owner: 'Lead', holdout_bp: 0, starts: iso(-1), expires: iso(20) }), count = () => t.do('ID', 'marketing', 'campaign.prepare', { id })
  const add = (from: number, n: number) => t.db.batch([t.db.q("INSERT INTO customer(id,entity,name,contact_kind,contact_hash,at) SELECT 'cu_se'||value,?1,'X','sms','h'||value,1 FROM (WITH RECURSIVE g(value) AS (SELECT ?2 UNION ALL SELECT value+1 FROM g WHERE value<?3) SELECT CAST(value AS INTEGER) value FROM g)", e, from, from + n - 1), t.db.q("INSERT INTO consent(entity,customer,purpose,channel,state,policy,lang,at) SELECT ?1,'cu_se'||value,'marketing','sms','granted','x',0,1 FROM (WITH RECURSIVE g(value) AS (SELECT ?2 UNION ALL SELECT value+1 FROM g WHERE value<?3) SELECT CAST(value AS INTEGER) value FROM g)", e, from, from + n - 1)])
  await add(1, 3); assert.deepEqual(await count(), { audience: 3, holdout: 0, sent: 0 })
  await add(4, 1998); assert.deepEqual(await count(), { audience: 2000, holdout: 0, sent: 0, more: true })
})
