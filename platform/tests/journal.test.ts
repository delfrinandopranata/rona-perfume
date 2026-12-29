// Journal articles from the draft to the correction, in both countries.
import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { open, refuses } from './rig.ts'
import type { Rig } from './rig.ts'
import { DAY } from '../server/core.ts'
import * as pub from '../server/public.ts'

let t: Rig
type M = 'ID' | 'MY'
const both: M[] = ['ID', 'MY'], fixed = { correction_id: 'Takaran diperbaiki', correction_ms: 'Sukatan dibetulkan', correction_en: 'The amount was corrected' }
before(async () => { t = await open() })
after(async () => { await t.close() })
const iso = (n: number) => new Date(t.now + n * DAY + 8 * 3600000).toISOString().slice(0, 10)
const row = async (id: string) => (await t.db.one('SELECT * FROM doc WHERE id=?', id))!
const piece = (slug: string, m: M, more: object = {}) => ({ slug, type: 'story', title_id: 'Judul', title_ms: 'Tajuk', title_en: 'Title', body_id: 'Dua mililiter', body_ms: 'Dua mililiter', body_en: 'Two millilitres', markets: [m], embargo: iso(-1), expires: iso(90), ...more })
const save = async (m: M, data: object, id?: string) => t.do(m, 'marketing', 'doc.save', { kind: 'article', data, ...(id ? { id, rev: (await row(id)).rev } : {}) })
const move = async (m: M, who: string, id: string, to: string) => t.do(m, who, 'doc.move', { id, rev: (await row(id)).rev, to, reason: 'Read' })
const approve = async (m: M, id: string) => { await move(m, 'marketing', id, 'review'); return move(m, 'editor', id, 'approved') }
const shown = async (m: M, slug: string) => (await pub.journal(t.env, m, t.now)).items.find((a: any) => a.slug === slug) as any

test('R113 a public article whose text changes says what was corrected, in three languages', async () => {
  for (const m of both) {
    const { id } = await save(m, piece('fix', m)); await approve(m, id); assert.equal((await shown(m, 'fix')).corrections, null)
    t.now += 60000; await save(m, piece('fix', m, { body_en: 'Three millilitres' }), id); await refuses(move(m, 'marketing', id, 'review'), 'CORRECTION')
    await refuses(save(m, piece('fix', m, { body_en: 'Three millilitres', correction_en: 'Fixed' }), id), 'CORRECTION_LANGS')
    await save(m, piece('fix', m, { body_en: 'Three millilitres', ...fixed }), id); await approve(m, id); assert.deepEqual((await shown(m, 'fix')).corrections, Object.values(fixed))
    // The note of the last correction does not speak for the next one, and a longer run changes no words.
    t.now += 60000; await save(m, piece('fix', m, { body_en: 'Four millilitres', ...fixed }), id); await refuses(move(m, 'marketing', id, 'review'), 'CORRECTION'); await save(m, piece('fix', m, { body_en: 'Three millilitres', ...fixed, expires: iso(120) }), id); await approve(m, id)
  }
})
test('R113 an article that nobody could read yet changes without a correction', async () => {
  for (const m of both) { const { id } = await save(m, piece('soon', m, { embargo: iso(5) })); await approve(m, id); t.now += 60000; await save(m, piece('soon', m, { embargo: iso(5), body_en: 'New words' }), id); assert.equal((await approve(m, id)).state, 'approved') }
})
test('R113 the correction passes the same claim screen as the article', async () => {
  for (const m of both) { const { id } = await save(m, piece('claim', m, { ...fixed, correction_en: 'It heals stress after all' })); await move(m, 'marketing', id, 'review'); await refuses(move(m, 'editor', id, 'approved'), 'CLAIM_REFUSED') }
})
test('R113 an article under embargo carries its first public day, and stands above what was approved before that day', async () => {
  for (const m of both) {
    const a = await save(m, piece('embargo', m, { embargo: iso(3) })); await approve(m, a.id); t.now += DAY; const b = await save(m, piece('between', m)); await approve(m, b.id)
    const was = t.now; t.now += 3 * DAY; try { const x = await shown(m, 'embargo'), slugs = (await pub.journal(t.env, m, t.now)).items.map((i: any) => i.slug); assert.equal(new Date(x.updated + (m === 'ID' ? 7 : 8) * 3600000).toISOString(), iso(-1) + 'T00:00:00.000Z'); assert(slugs.indexOf('embargo') < slugs.indexOf('between')) } finally { t.now = was }
  }
})
test('R113 a correction written before in one language is still shown and kept', async () => {
  const { id } = await save('ID', piece('old', 'ID')); await approve('ID', id); await t.db.batch([t.db.q("UPDATE doc SET data=json_set(json_remove(data,'$.correction_id','$.correction_ms','$.correction_en'),'$.correction','Fixed') WHERE id=?", id)])
  assert.deepEqual((await shown('ID', 'old')).corrections, ['Fixed', 'Fixed', 'Fixed']); const d = (await t.view('ID', 'marketing', 'doc', { id })).data; assert.deepEqual([d.correction, d.correction_id, d.correction_ms, d.correction_en], [undefined, 'Fixed', 'Fixed', 'Fixed'])
})
