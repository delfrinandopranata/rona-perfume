// A question about a perfume from somebody who has not bought anything.
import test, { after, before } from 'node:test'
import assert from 'node:assert/strict'
import { open, refuses } from './rig.ts'
import type { Rig } from './rig.ts'
import * as pub from '../server/public.ts'
import { DAY } from '../server/core.ts'
import type { Row } from '../server/core.ts'
import { forgetOld } from '../server/retention.ts'

let t: Rig, n = 0; before(async () => { t = await open() }); after(() => t.close())
const ip = () => '9.9.' + (n >> 8) + '.' + (n++ & 255), key = () => String(n++).padStart(40, 'K')
const ask = (m: 'ID' | 'MY', x: Row = {}, at = ip()) => pub.ask(t.env, { market: m, location: t.w[m].store, slug: 'pagi', note: 'Does it last?', lang: 2, secret: key(), ...x }, at, t.now)
const read = async (...secrets: string[]) => (await pub.answers(t.env, { secrets }, ip(), t.now)).items as (Row | null)[]
const rowOf = async (m: 'ID' | 'MY', note: string) => (await t.db.one("SELECT * FROM doc WHERE entity=? AND kind='care' AND json_extract(data,'$.note')=?", t.w[m].entity, note))!

for (const m of ['ID', 'MY'] as const) test(`[R090] ${m}: a visitor asks a store about a perfume and only the key reads the answer`, async () => {
  const a = key(), other = key(), other_ = m === 'ID' ? 'MY' : 'ID'; assert.equal((await ask(m, { secret: a, note: 'Is it sweet?' })).state, 'open'); assert.equal((await ask(m, { secret: a, note: 'Is it sweet?' }) as Row).replay, true)
  const d = await rowOf(m, 'Pagi: Is it sweet?'), data = JSON.parse(d.data); assert.deepEqual([data.topic, data.location, data.customer, data.order], ['Customer: product', t.w[m].store, undefined, undefined]); assert.equal((await t.db.one("SELECT count(*) n FROM doc WHERE json_extract(data,'$.note')='Pagi: Is it sweet?' AND entity=?", d.entity))!.n, 1)
  assert.deepEqual(await read(a, other), [{ state: 'open', note: 'Pagi: Is it sweet?', answer: '', answered: null }, null]); assert(!JSON.stringify(await t.view(m, 'care', 'docs', { kind: 'care' })).includes(a))
  // The staff see the language that the visitor used, and their answer is there at once.
  for (const lang of [0, 1, 2]) { await ask(m, { lang, note: 'In language ' + lang }); assert.equal((await t.view(m, 'care', 'ready', { id: (await rowOf(m, 'Pagi: In language ' + lang)).id })).lang, lang) }
  await t.do(m, 'care', 'care.answer', { id: d.id, answer: 'No, it is fresh.' }); assert.deepEqual((await read(a))[0], { state: 'working', note: 'Pagi: Is it sweet?', answer: 'No, it is fresh.', answered: t.now })
  assert.equal((await t.view(m, 'care', 'replies')).topics.some((r: Row) => r.id === 'Customer: product' && r.answered > 0), true); assert.equal((await t.view(other_, 'care', 'docs', { kind: 'care' })).items.some((r: Row) => r.id === d.id), false)
  await refuses(ask(m, { slug: 'nothing' }), 'SCENT'); await refuses(ask(m, { location: t.w[other_].store }), 'LOCATION'); await refuses(ask(m, { note: 'Write to me: a@b.example' }), 'ASK_CONTACT'); await refuses(ask(m, { note: 'Call 0812 3456 7890' }), 'ASK_CONTACT'); await refuses(ask(m, { note: ' ' }), 'INPUT')
  // Deleting takes the words out of every version, and a form that was open can't bring them back.
  const rev = (await rowOf(m, 'Pagi: Is it sweet?')).rev; await pub.unask(t.env, { secret: other }, ip(), t.now); await pub.unask(t.env, { secret: a }, ip(), t.now); assert.deepEqual(await read(a), [null])
  assert(!/sweet|fresh/.test(JSON.stringify([await t.db.all('SELECT data FROM doc WHERE id=?', d.id), await t.db.all('SELECT data FROM doc_rev WHERE id=?', d.id)]))); await refuses(t.do(m, 'care', 'doc.save', { id: d.id, rev, kind: 'care', subject: '', data }), 'STALE'); await refuses(t.do(m, 'care', 'care.answer', { id: d.id, answer: 'Again' }), 'CLOSED')
})
test('[R090] one address can ask ten times in ten minutes', async () => { const at = ip(); for (let i = 0; i < 10; i++) await ask('ID', { note: 'Example ' + i }, at); await refuses(ask('ID', {}, at), 'SLOW_DOWN') })
test('[R094] a question that is closed and old goes with other old personal data, an open one stays', async () => {
  const was = t.now, a = key(), b = key(); await ask('MY', { secret: a, note: 'Old and closed' }); await ask('MY', { secret: b, note: 'Old and open' }); await t.do('MY', 'care', 'care.answer', { id: (await rowOf('MY', 'Pagi: Old and closed')).id, answer: 'Yes.', close: true })
  await t.db.batch([t.db.q("INSERT INTO setting(entity,key,value) VALUES(?,'privacy_days','30') ON CONFLICT(entity,key) DO UPDATE SET value=excluded.value", t.w.MY.entity)])
  try { t.now = was + 20 * DAY; await forgetOld(t.db, t.now); assert.equal((await read(a))[0]!.answer, 'Yes.'); t.now = was + 31 * DAY; for (let i = 0; i < 3; i++) await forgetOld(t.db, t.now); const x = await read(a, b); assert.deepEqual([x[0], x[1]!.note], [null, 'Pagi: Old and open']) } finally { t.now = was }
})

for (const m of ['ID', 'MY'] as const) test(`[R090] ${m}: a common question shows on its perfume once a second person approves it, and one without a perfume on all`, async () => {
  const other = m === 'ID' ? 'MY' : 'ID', scent = (await t.db.one("SELECT id FROM scent WHERE entity=? AND slug='pagi'", t.w[m].entity))!.id, see = async (slug = 'pagi', at: string = m) => ((await pub.reviews(t.env, at, slug)) as Row).common.map((x: Row) => x.question[2])
  const words = (q: string) => ({ question_id: 'Tanya?', question_ms: 'Soal?', question_en: q, answer_id: 'Ya.', answer_ms: 'Ya, betul.', answer_en: 'Yes.' }), save = (subject: string, q: string, more: Row = {}) => t.do(m, 'care', 'doc.save', { kind: 'common', subject, data: { ...words(q), ...more } }), move = (who: string, id: string, to: string) => t.do(m, who, 'doc.move', { id, rev: 1, to, reason: 'Read' })
  await refuses(save('', 'Does it help?', { answer_ms: 'Ia menyembuhkan sakit' }), 'CLAIM_REFUSED'); await refuses(save('nothing', 'Whose?'), 'SUBJECT'); await refuses(t.do(m, 'cashier', 'doc.save', { kind: 'common', subject: '', data: words('Mine?') }), 'FORBIDDEN')
  const all = await save('', 'For every perfume?'), one = await save(scent, 'For Pagi?'); for (const d of [all, one]) await move('care', d.id, 'review'); assert.deepEqual(await see(), []); await refuses(move('care', one.id, 'approved'), 'SELF_APPROVAL')
  for (const d of [all, one]) await move('manager', d.id, 'approved'); assert.deepEqual(await see(), ['For Pagi?', 'For every perfume?']); assert.deepEqual(await see('sela'), ['For every perfume?']); assert.deepEqual(await see('pagi', other), []); assert.deepEqual(((await pub.reviews(t.env, m, 'pagi')) as Row).common[0], { question: ['Tanya?', 'Soal?', 'For Pagi?'], answer: ['Ya.', 'Ya, betul.', 'Yes.'] })
  const help = async (at: string) => (await pub.help(t.env, at)).items.map(x => x.question[2]); assert.deepEqual([await help(m), await help(other)], [['For every perfume?'], []])
  await move('manager', one.id, 'suspended'); assert.deepEqual(await see(), ['For every perfume?']); await move('manager', all.id, 'retired'); assert.deepEqual(await see(), [])
})
