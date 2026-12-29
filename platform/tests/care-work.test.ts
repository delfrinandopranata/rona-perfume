// Care requests and reviews from the question to the answer: nobody's work stays unseen, and the oldest comes first.
import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { open, refuses } from './rig.ts'
import type { Rig } from './rig.ts'
import { DAY, dayIn } from '../server/core.ts'
import type { Row } from '../server/core.ts'
import { Ctx } from '../server/bus.ts'
import { openIssue } from '../server/commands/shared.ts'
import * as pub from '../server/public.ts'

let t: Rig
before(async () => { t = await open() }); after(async () => { await t.close() })
const markets = ['ID', 'MY'] as const
const count = async (m: 'ID' | 'MY', who: string, id: string) => ((await t.view(m, who, 'console')).work as Row[]).find(x => x.id === id)?.n ?? 0
const care = (m: 'ID' | 'MY', data: Row = {}) => t.do(m, 'manager', 'doc.save', { kind: 'care', data: { topic: 'Pump', location: t.w[m].store, note: 'Example', due: '2027-06-01', ...data } })

test('R090 a request or a review goes back to everyone when the person who took it has left', async () => {
  for (const m of markets) {
    const w = t.w[m], who = w.who.care!, was = [await count(m, 'manager', 'care'), await count(m, 'manager', 'issue')], now = async () => [await count(m, 'manager', 'care') - was[0], await count(m, 'manager', 'issue') - was[1]]
    const boss = (await t.db.one('SELECT name FROM staff WHERE id=?', w.who.buyer!.staff))!.name
    const mine = await care(m, { owner: who.staff }), review = await t.do(m, 'manager', 'doc.save', { kind: 'issue', data: { topic: 'Shelf', owner: boss } }); assert.deepEqual(await now(), [0, 0], 'someone is on it')
    const list = async (kind: string, id: string) => { const x = await t.view(m, 'manager', 'docs', { kind }); return { row: (x.items as Row[]).find(r => r.id === id)!, sums: x.sums as Row } }, before = (await list('care', mine.id)).sums; assert.equal((await list('care', mine.id)).row.unheld, 0)
    await t.db.batch([t.db.q("UPDATE staff SET state='suspended' WHERE id IN (?,?)", who.staff, w.who.buyer!.staff)])
    try {
      assert.deepEqual(await now(), [1, 1]); const seen = await list('care', mine.id); assert.equal(seen.row.unheld, 1); assert.equal(seen.sums.unheld, before.unheld + 1); assert.equal((await list('issue', review.id)).row.unheld, 1)
    } finally { await t.db.batch([t.db.q("UPDATE staff SET state='active' WHERE id IN (?,?)", who.staff, w.who.buyer!.staff)]) }
    // Someone who no longer answers requests can't finish one either.
    const grants = await t.db.all('SELECT * FROM staff_grant WHERE staff=?', who.staff); await t.db.batch([t.db.q("UPDATE staff_grant SET role='marketing' WHERE staff=?", who.staff)]); assert.deepEqual(await now(), [1, 0]); await t.db.batch([t.db.q('DELETE FROM staff_grant WHERE staff=?', who.staff), ...grants.map(g => t.db.q('INSERT INTO staff_grant(staff,role,location) VALUES(?,?,?)', g.staff, g.role, g.location))]); assert.deepEqual(await now(), [0, 0])
  }
})
test('R090 with more than a hundred open requests the one due first is on top, and every late one is counted', async () => {
  const w = t.w.MY, old = await care('MY', { due: '2026-01-05' }), today = dayIn('MY', t.now)
  await t.db.batch(Array.from({ length: 120 }, (_, i) => t.db.q("INSERT INTO doc(id,entity,kind,subject,state,rev,live_rev,data,expires,editor,reviewer,updated) VALUES(?,?,'care','','open',1,NULL,?,NULL,'customer',NULL,?)", 'dc_many' + i, w.entity, JSON.stringify({ topic: 'Customer: order', location: w.store, note: 'Example', due: i < 110 ? '2026-02-01' : '2027-02-01' }), t.now + 1000 + i)))
  const x = await t.view('MY', 'manager', 'docs', { kind: 'care' }), n = async (more: string) => (await t.db.one(`SELECT count(*) n FROM doc WHERE entity=? AND kind='care' AND state<>'closed' ${more}`, w.entity))!.n
  assert.equal(x.items.length, 100); assert.equal(x.items[0].id, old.id); assert.equal(x.more, true); assert.equal(x.sums.open, await n('')); assert.equal(x.sums.late, await n(`AND json_extract(data,'$.due')<'${today}'`)); assert(x.sums.late >= 111)
  assert.equal(await count('MY', 'manager', 'care'), x.sums.unheld, 'the start page counts the same'); assert.equal((await t.view('MY', 'manager', 'docs', { kind: 'care', id: 'dc_many119' })).items[0].id, 'dc_many119', 'a link brings its own request')
})
test('R059 a review that opens at night is due two days later in its country', async () => {
  for (const m of markets) {
    // Half past midnight in the shop is still the day before in London.
    const was = t.now; t.now = Date.parse(dayIn(m, t.now) + 'T17:30:00Z'); const x = new Ctx(t.env, t.w[m].who.manager!, t.now); await openIssue(x, 'Carrier claim', 'claim:night-' + m); await t.db.batch(x.stmts)
    assert.equal(JSON.parse((await t.db.one('SELECT data FROM doc WHERE subject=?', 'claim:night-' + m))!.data).due, dayIn(m, t.now + 2 * DAY)); t.now = was
  }
})
test('R090 what a customer asked stands on the order and on the profile, for those who answer it', async () => {
  for (const m of markets) {
    const w = t.w[m], b = await t.web(m, [{ sku: w.sku.S01, qty: 1 }], {}, { name: 'Dewi', contact: m + 'ask@example.com', contact_kind: 'email' }), customer = (await t.db.one('SELECT customer FROM orders WHERE id=?', b.o.id))!.customer
    await pub.profile(t.env, { secret: b.secret, action: 'ask', topic: 'order', note: 'Where is it?' }, t.now)
    const r = await care(m, { topic: 'Customer: return', order: b.o.id, customer, due: '2026-12-30' }), done = await care(m, { topic: 'Earlier', order: b.o.id, customer }); await t.do(m, 'manager', 'doc.move', { id: done.id, rev: 1, to: 'closed', reason: 'Answered' }); await care(m, { topic: 'Of someone else' })
    const on = async (who: string) => ((await t.view(m, who, 'order', { id: b.o.id })).asks as Row[]).map(x => x.id); assert.deepEqual(await on('care'), [r.id, done.id]); assert.deepEqual(await on('warehouse'), [], 'a private note stays with those who answer')
    const page = (await t.view(m, 'care', 'customer', { id: customer })).asks as Row[]; assert.deepEqual([page.length, page.some(x => x.topic === 'Customer: order'), page.some(x => x.id === r.id), page.at(-1)!.id], [3, true, true, done.id]); assert.equal(page.some(x => x.topic === 'Of someone else'), false)
  }
})
test('R090 an answer from the store stands in the shop, for the holder of the key only', async () => {
  for (const m of markets) {
    const w = t.w[m], who = { name: 'Dewi', contact: m + 'answer@example.com', contact_kind: 'email' }, b = await t.web(m, [{ sku: w.sku.S01, qty: 1 }], {}, who), other = await t.web(m, [{ sku: w.sku.S01, qty: 1 }], {}, { ...who, contact: m + 'other@example.com' }), me = (secret = b.secret, x: Row = { action: 'view' }) => pub.profile(t.env, { secret, ...x }, t.now) as Promise<Row>
    assert.equal((await me(b.secret, { action: 'ask', topic: 'product', note: 'Which one is lighter?' })).requests[0].answer, ''); const customer = (await t.db.one('SELECT customer FROM orders WHERE id=?', b.o.id))!.customer, get = async () => (await t.db.one("SELECT * FROM doc WHERE kind='care' AND json_extract(data,'$.customer')=?", customer))!, d = await get(), say = (x: Row = {}, role = 'care') => t.do(m, role, 'care.answer', { id: d.id, answer: 'Pagi is lighter.', ...x })
    await refuses(say({}, 'cashier'), 'FORBIDDEN'); await refuses(t.do(m === 'ID' ? 'MY' : 'ID', 'care', 'care.answer', { id: d.id, answer: 'x' }), 'DOC'); await refuses(say({ answer: 'It cures headaches' }), 'CLAIM_REFUSED'); await refuses(say({ answer: '' }), 'INPUT')
    assert.deepEqual([(await say()).state, (await me()).requests[0].answer, (await me()).requests[0].state], ['working', 'Pagi is lighter.', 'working']); assert(!JSON.stringify(await me(other.secret)).includes('lighter'))
    const seen = async (secret: string) => (await pub.lookup(t.env, { secret }, 'ip', t.now) as Row).answered; assert.deepEqual([await seen(b.secret), (await me()).answered, await seen(other.secret)], [t.now, t.now, null])
    // Taking the request over keeps the answer, and the form can't bring in words that the answer may not hold.
    const j = JSON.parse((await get()).data), save = (data: Row) => t.do(m, 'care', 'doc.save', { id: d.id, rev: 2, kind: 'care', subject: '', data: { ...j, owner: w.who.care!.staff, ...data } }); await refuses(save({ answer: 'It cures headaches' }), 'CLAIM_REFUSED'); await save({}); assert.equal((await me()).requests[0].answer, 'Pagi is lighter.')
    await say({ answer: 'Pagi, in 30 ml.', close: true }); assert.deepEqual([(await me()).requests[0].answer, (await me()).requests[0].state], ['Pagi, in 30 ml.', 'closed']); await refuses(say(), 'CLOSED')
    const own = await care(m, { topic: 'Call back' }); await refuses(t.do(m, 'care', 'care.answer', { id: own.id, answer: 'Hello' }), 'NOT_ASKED')
    await t.do(m, 'care', 'customer.erase', { id: customer, basis: 'Request' }); assert.equal(await seen(b.secret), null); assert(!/30 ml\.|lighter/.test(JSON.stringify([await t.db.all("SELECT data FROM doc WHERE kind='care'"), await t.db.all('SELECT data FROM doc_rev WHERE id=?', d.id)])))
  }
})
test('R090 a ready answer comes in the language of the customer, once a second person approved it', async () => {
  for (const m of markets) {
    const w = t.w[m], b = await t.web(m, [{ sku: w.sku.S01, qty: 1 }], {}, { name: 'Dewi', contact: m + 'ready@example.com', contact_kind: 'email' }); await pub.profile(t.env, { secret: b.secret, action: 'ask', topic: 'order', note: 'When?' }, t.now)
    const customer = (await t.db.one('SELECT customer FROM orders WHERE id=?', b.o.id))!.customer, ask = (await t.db.one("SELECT id FROM doc WHERE kind='care' AND json_extract(data,'$.customer')=?", customer))!.id, see = async (who = 'care') => t.view(m, who, 'ready', { id: ask }) as Promise<Row>
    const data = { name: 'Pickup time', text_id: 'Siap hari ini.', text_ms: 'Sedia hari ini.', text_en: 'Ready today.' }, save = (x: Row = {}) => t.do(m, 'care', 'doc.save', { kind: 'ready', subject: '', data: { ...data, ...x } })
    await refuses(save({ text_en: 'It cures headaches' }), 'CLAIM_REFUSED'); const d = await save(), move = (who: string, rev: number, to: string) => t.do(m, who, 'doc.move', { id: d.id, rev, to, reason: 'Read' }); await move('care', 1, 'review'); assert.deepEqual((await see()).items, []); await refuses(move('care', 1, 'approved'), 'SELF_APPROVAL'); await move('manager', 1, 'approved')
    for (const [i, words] of [data.text_id, data.text_ms, data.text_en].entries()) { await t.db.batch([t.db.q('UPDATE customer SET lang=? WHERE id=?', i, customer)]); const x = await see(); assert.deepEqual([x.lang, x.items.map((r: Row) => [r.name, r.text])], [i, [['Pickup time', words]]]) }
    await refuses(see('cashier'), 'FORBIDDEN'); await refuses(t.view(m === 'ID' ? 'MY' : 'ID', 'care', 'ready', { id: ask }), 'DOC'); await move('manager', 1, 'suspended'); assert.deepEqual((await see()).items, [])
  }
})
