// A customer writes back when the store's answer did not help.
import test, { after, before } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { open, refuses } from './rig.ts'
import type { Rig } from './rig.ts'
import * as pub from '../server/public.ts'
import { writeBack } from '../server/writeback.ts'
import { DAY, dayIn } from '../server/core.ts'
import type { Row } from '../server/core.ts'

let t: Rig, n = 0; before(async () => { t = await open() }); after(() => t.close())
const ip = () => '9.8.' + (n >> 8) + '.' + (n++ & 255), key = () => String(n++).padStart(40, 'K')
const again = (secret: string, note: string, id?: string, at = ip()) => writeBack(t.env, { secret, note, ...(id ? { id } : {}) }, at, t.now)
const ask = async (m: 'ID' | 'MY', note: string) => { const secret = key(); await pub.ask(t.env, { market: m, location: t.w[m].store, slug: 'pagi', note, lang: 2, secret }, ip(), t.now); return { secret, id: (await t.db.one("SELECT id FROM doc WHERE kind='care' AND json_extract(data,'$.note')=?", 'Pagi: ' + note))!.id as string } }
const seen = async (secret: string) => (await pub.answers(t.env, { secrets: [secret] }, ip(), t.now)).items[0] as Row
const doc = async (id: string) => { const d = (await t.db.one('SELECT * FROM doc WHERE id=?', id))!; return { ...d, data: JSON.parse(d.data) } as Row }

for (const m of ['ID', 'MY'] as const) test(`[R090] ${m}: the same question goes back to the store with all that was said`, async () => {
  const { secret, id } = await ask(m, `Is it light ${m}?`); assert.equal((await seen(secret)).more, false); await refuses(again(secret, 'Hello?'), 'AGAIN')
  await t.do(m, 'care', 'care.answer', { id, answer: 'Yes.', close: true }); assert.equal((await seen(secret)).more, true)
  await refuses(again(key(), 'Not mine'), 'REQUEST'); await refuses(again(key(), 'Not mine', id), 'REQUEST'); await refuses(again(secret, 'Mail a@b.example'), 'ASK_CONTACT'); await refuses(again(secret, ' '), 'INPUT')
  assert.deepEqual(await again(secret, 'Lighter than Sela?'), { state: 'open' }); let d = await doc(id); assert.deepEqual([d.state, d.data.answer, d.data.talk, d.data.due], ['open', undefined, ['Yes.', 'Lighter than Sela?'], dayIn(m, t.now + 2 * DAY)])
  assert.deepEqual(await seen(secret), { state: 'open', note: `Pagi: Is it light ${m}?`, answer: '', talk: ['Yes.', 'Lighter than Sela?'], more: false, answered: null }); await refuses(again(secret, 'And?'), 'AGAIN')
  // Staff find it open again. An edit keeps what was said, and the next answer stands after it.
  const row = (await t.view(m, 'care', 'docs', { kind: 'care' })).items.find((r: Row) => r.id === id); assert.deepEqual(row.data.talk, ['Yes.', 'Lighter than Sela?'])
  await t.do(m, 'care', 'doc.save', { id, rev: row.rev, kind: 'care', subject: '', data: { ...row.data, due: dayIn(m, t.now + DAY) } }); await t.do(m, 'care', 'care.answer', { id, answer: 'Much lighter.' })
  let q = await seen(secret); assert.deepEqual([q.answer, q.talk, q.more, q.answered], ['Much lighter.', ['Yes.', 'Lighter than Sela?'], true, t.now])
  // Three times, then a new question is due.
  for (const x of ['Two', 'Three']) { await again(secret, x); await t.do(m, 'care', 'care.answer', { id, answer: 'To ' + x }) } q = await seen(secret); assert.equal(q.talk.length, 6); assert.equal(q.more, false); await refuses(again(secret, 'Four'), 'AGAIN')
  const notes = await t.db.all('SELECT note,person FROM doc_rev WHERE id=? ORDER BY rev', id); assert.equal(notes.filter(r => r.note === 'asked again' && r.person === 'customer').length, 3)
  // Deleting takes every word of it.
  await pub.unask(t.env, { secret }, ip(), t.now); assert(!/Lighter|lighter|Yes|Two|Three/.test(JSON.stringify([await t.db.all('SELECT data FROM doc WHERE id=?', id), await t.db.all('SELECT data FROM doc_rev WHERE id=?', id)]))); await refuses(again(secret, 'Still there?'), 'AGAIN')
})
test('[R090] two replies at once leave one', async () => {
  const { secret, id } = await ask('ID', 'Twice?'); await t.do('ID', 'care', 'care.answer', { id, answer: 'Once.' })
  const out = await Promise.allSettled([again(secret, 'First'), again(secret, 'Second')]); assert.equal(out.filter(x => x.status === 'fulfilled').length, 1); assert.equal((await doc(id)).data.talk.length, 2)
})
test('[R090] one address can write back twenty times in ten minutes', async () => { const at = ip(), k = key(); for (let i = 0; i < 20; i++) await refuses(again(k, 'x', undefined, at), 'REQUEST'); await refuses(again(k, 'x', undefined, at), 'SLOW_DOWN') })
test('[R090] a return and a request of a profile are written back to with the key of the order', async () => {
  const sku = t.w.MY.sku.S01!, o = await t.web('MY', [{ sku, qty: 2 }], {}, { contact: 'buyer@example.test', contact_kind: 'email', name: 'Example buyer' }), secret = o.secret, look = async () => (await pub.lookup(t.env, { secret }, ip(), t.now)) as Row
  await t.pay('MY', o.o.id, o.q.total); await t.pick('MY', o.o.id); await t.do('MY', 'cashier', 'order.collect', { code: (await look()).pickup })
  await pub.askReturn(t.env, { secret, line: 0, qty: 1, reason: 'reaction', seal: 'opened' }, ip(), t.now); let a = (await look()).asks[0]; assert.equal(a.more, false)
  await t.do('MY', 'care', 'care.answer', { id: a.id, answer: 'Bring it in.', close: true }); a = (await look()).asks[0]; assert.equal(a.more, true); await again(secret, 'On Sunday?', a.id)
  a = (await look()).asks[0]; assert.deepEqual([a.state, a.answer, a.talk, a.more, a.back], ['open', '', ['Bring it in.', 'On Sunday?'], false, false]); assert.equal((await doc(a.id)).data.due, dayIn('MY', t.now)); await refuses(pub.unaskReturn(t.env, { secret }, ip(), t.now), 'RETURN_STARTED')
  await t.do('MY', 'care', 'care.answer', { id: a.id, answer: 'Yes.', close: true })
  // While another request for this order is open, the closed one stays closed.
  await pub.askReturn(t.env, { secret, line: 0, qty: 1, reason: 'mind', seal: 'sealed' }, ip(), t.now); const old = (await look()).asks.find((x: Row) => x.id === a.id); assert.equal(old.more, false); await refuses(again(secret, 'Hm', a.id), 'RETURN_ASKED')
  const p = await pub.profile(t.env, { secret, action: 'ask', topic: 'order', note: 'Where is it?' }, t.now) as Row, r = p.requests.find((x: Row) => x.topic === 'Customer: order'); assert.deepEqual([r.talk, r.more, r.note], [[], false, undefined])
  await t.do('MY', 'care', 'care.answer', { id: r.id, answer: 'In the store.' }); await again(secret, 'Call me on 012 345 6789', r.id); const got = (await pub.profile(t.env, { secret, action: 'view' }, t.now) as Row).requests.find((x: Row) => x.id === r.id); assert.deepEqual([got.state, got.answer, got.talk], ['open', '', ['In the store.', 'Call me on 012 345 6789']])
  const other = await t.web('MY', [{ sku, qty: 1 }]); await refuses(again(other.secret, 'Mine?', r.id), 'REQUEST')
})
test('every refusal has a sentence in three languages', async () => { const { copy } = await import('../web/src/shop/copy.ts'); for (const m of readFileSync(import.meta.dirname + '/../server/writeback.ts', 'utf8').matchAll(/'([A-Z][A-Z_]{4,})'/g)) assert.equal((copy as Record<string, readonly string[]>)['e_' + m[1]]?.filter(Boolean).length, 3, m[1]) })
