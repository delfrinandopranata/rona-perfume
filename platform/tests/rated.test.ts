// What buyers think of each perfume: the spread in the shop, and the overview for staff.
import test, { afterEach, beforeEach } from 'node:test'
import assert from 'node:assert/strict'
import { open, refuses } from './rig.ts'
import type { Rig } from './rig.ts'
import * as pub from '../server/public.ts'
import type { Row } from '../server/core.ts'

let t: Rig; beforeEach(async () => { t = await open() }); afterEach(() => t.close())
/** A review as the shop stores it. Who may write one is tested in customer-more.test.ts. */
const say = async (m: 'ID' | 'MY', slug: string, rating: number, state: string) => { const e = t.w[m].entity, s = (await t.db.one('SELECT id FROM scent WHERE entity=? AND slug=?', e, slug))!.id, n = Math.random().toString(36).slice(2); await t.db.batch([t.db.q("INSERT INTO doc(id,entity,kind,subject,state,rev,live_rev,data,expires,editor,reviewer,updated) VALUES(?,?,'review',?,?,1,NULL,?,NULL,'customer',NULL,?)", 'rv_' + n, e, s, state, JSON.stringify({ rating, text: 'Example words', lang: 2, order: 'o' }), t.now)]) }

for (const m of ['ID', 'MY'] as const) test(`[R047] ${m}: the shop counts approved ratings, and staff see every one that stands`, async () => {
  const other = m === 'ID' ? 'MY' : 'ID', shop = () => pub.reviews(t.env, m, 'pagi') as Promise<Row>, staff = async (who = 'care') => (await t.view(m, who, 'rated')).items as Row[]
  assert.deepEqual((await shop()).spread, [0, 0, 0, 0, 0]); assert.deepEqual(await staff(), [])
  for (const [r, s] of [[5, 'approved'], [5, 'approved'], [4, 'approved'], [1, 'rejected'], [2, 'review'], [1, 'retired']] as const) await say(m, 'pagi', r, s); await say(m, 'sela', 5, 'approved'); await say(other, 'pagi', 1, 'approved')
  const s = await shop(); assert.deepEqual(s.spread, [0, 0, 0, 1, 2]); assert.equal(s.count, 3); assert.equal(s.average, 4.7)
  const [low, high] = await staff(); assert.deepEqual([low!.n, low!.average, low!.low, low!.waiting, low!.refused, low!.shown, low!.public], [5, 3.4, 2, 1, 1, 3, 4.7]); assert.deepEqual([high!.n, high!.average, high!.public], [1, 5, 5]); assert.equal((await staff()).length, 2)
  assert(!JSON.stringify(await staff()).includes('Example words')); for (const who of ['marketing', 'manager']) assert.equal((await staff(who)).length, 2); for (const who of ['cashier', 'warehouse']) await refuses(staff(who), 'FORBIDDEN')
})

for (const m of ['ID', 'MY'] as const) test(`[R047] ${m}: the shop shows what the store answered under a review once a second person approved it`, async () => {
  const w = await t.web(m, [{ sku: t.w[m].sku.S01!, qty: 1 }], {}, { contact: 'buyer@example.test', contact_kind: 'email', name: 'Example buyer' }), order = () => pub.lookup(t.env, { secret: w.secret }, '1.2.3.4', t.now) as Promise<Row>, mine = async () => (await order()).lines[0].review as Row
  await t.pay(m, w.o.id, w.q.total); await t.pick(m, w.o.id); await t.do(m, 'cashier', 'order.collect', { code: (await order()).pickup })
  const write = (text = 'Too sweet for my taste.', rating = 2) => pub.review(t.env, { secret: w.secret, slug: 'pagi', rating, text, lang: 2 }, '1.1.1.1', t.now), row = async (kind: string) => (await t.db.one('SELECT * FROM doc WHERE entity=? AND kind=?', t.w[m].entity, kind))!, shop = async () => (await pub.reviews(t.env, m, 'pagi') as Row).items as Row[], open = async () => (await t.view(m, 'care', 'rated')).items[0].open
  await write(); const id = (await row('review')).id as string, say = (answer = 'Thank you. Sela is drier.', who = 'care', rev = 1) => t.do(m, who, 'review.answer', { id, rev, answer }), move = async (kind: string, to: string, who = 'marketing') => { const d = await row(kind); return t.do(m, who, 'doc.move', { id: d.id, rev: d.rev, to, reason: 'Read' }) }
  await refuses(say(), 'NOT_SHOWN'); await move('review', 'approved'); assert.equal(await open(), 1); await refuses(say('Hello', 'cashier'), 'FORBIDDEN'); await refuses(say('It cures headaches'), 'CLAIM_REFUSED'); await refuses(say('Hello', 'care', 9), 'STALE'); await refuses(t.do(m === 'ID' ? 'MY' : 'ID', 'care', 'review.answer', { id, rev: 1, answer: 'Hello' }), 'DOC')
  // Nobody approves their own words, and nothing shows before that.
  await say(); assert.equal(await open(), 0); assert.equal((await shop())[0]!.answer, undefined); assert.equal((await mine()).answer, undefined); await refuses(move('reply', 'approved', 'care'), 'SELF_APPROVAL')
  await move('reply', 'approved'); assert.equal((await shop())[0]!.answer, 'Thank you. Sela is drier.'); assert.equal((await mine()).answer, 'Thank you. Sela is drier.')
  assert.equal((await mine()).answered, (await row('reply')).updated); assert.equal((await shop())[0]!.answered, undefined)
  // What the buyer ticked stands beside their words and adds up on the page of the perfume.
  const { worn } = await pub.reviews(t.env, m, 'pagi') as Row; assert.deepEqual(worn, { told: 0, of: [['work', 0], ['leisure', 0], ['evening', 0], ['special', 0]] })
  // A changed answer is read again. A refused one can be written again.
  await say('Thank you. Try Sela.', 'marketing'); assert.equal((await shop())[0]!.answer, undefined); await move('reply', 'rejected', 'manager'); assert.equal(await open(), 1); await say('Thank you. Sela is drier.'); await move('reply', 'approved'); assert.equal((await shop())[0]!.answer, 'Thank you. Sela is drier.')
  // The store answered other words, so a changed review stands alone.
  await refuses(pub.review(t.env, { secret: w.secret, slug: 'pagi', rating: 4, text: 'Better after a week.', wear: ['gym'] }, '1.1.1.1', t.now), 'INPUT'); await pub.review(t.env, { secret: w.secret, slug: 'pagi', rating: 4, text: 'Better after a week.', wear: ['evening', 'work', 'work'], lang: 2 }, '1.1.1.1', t.now); assert.deepEqual((await mine()).wear, ['work', 'evening']); await move('review', 'approved'); assert.deepEqual([(await shop())[0]!.text, (await shop())[0]!.answer, (await row('reply')).state], ['Better after a week.', undefined, 'retired']); assert.deepEqual((await shop())[0]!.wear, ['work', 'evening']); assert.deepEqual((await pub.reviews(t.env, m, 'pagi') as Row).worn, { told: 1, of: [['work', 1], ['leisure', 0], ['evening', 1], ['special', 0]] })
  await say('Good to hear.', 'care', 2); await move('reply', 'approved'); assert.equal((await shop())[0]!.answer, 'Good to hear.')
  // A review that goes takes its answer along, with every word of it.
  const left = async () => JSON.stringify([await t.db.all("SELECT data FROM doc WHERE kind='reply'"), await t.db.all("SELECT data FROM doc_rev WHERE id LIKE 'ra_%'")])
  if (m === 'ID') await pub.review(t.env, { secret: w.secret, slug: 'pagi' }, '1.1.1.1', t.now); else await t.do(m, 'care', 'customer.erase', { id: (await t.db.one('SELECT customer FROM orders WHERE id=?', w.o.id))!.customer, basis: 'Request' })
  assert.deepEqual(await shop(), []); assert.equal((await row('reply')).state, 'retired'); assert(!/Sela|hear/.test(await left())); await refuses(say('Again', 'care', 2), 'NOT_SHOWN')
})

test('[R047] older reviews and those with one rating are read in steps of twenty', async () => {
  for (let i = 0; i < 45; i++) await say('ID', 'pagi', i % 9 ? 5 : 2, 'approved'); await say('ID', 'pagi', 2, 'rejected'); await say('MY', 'pagi', 2, 'approved')
  const first = (await pub.reviews(t.env, 'ID', 'pagi') as Row).items as Row[], more = async (q: Row) => (await pub.moreReviews(t.env, 'ID', { slug: 'pagi', ...q })).items; assert.equal(first.length, 20)
  assert.deepEqual([(await more({ from: '20' })).length, (await more({ from: '40' })).length, (await more({ from: '45' })).length], [20, 5, 0]); assert.deepEqual(await more({ from: '0' }), first)
  const low = await more({ from: '0', rating: '2' }); assert.equal(low.length, 5); assert(low.every(x => x.rating === 2)); assert.equal((await more({ from: '20', rating: '5' })).length, 20); assert.deepEqual(await more({ from: '0', rating: '3' }), [])
  for (const q of [{ from: '-1' }, { from: 'x' }, { from: '9999' }, { from: '0', rating: '6' }]) await refuses(more(q), 'INPUT')
})
