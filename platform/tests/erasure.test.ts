// A customer's request to erase their data stays open until the data is gone or the customer takes the request back.
import test, { afterEach, beforeEach } from 'node:test'
import assert from 'node:assert/strict'
import { open, refuses } from './rig.ts'
import type { Rig } from './rig.ts'
import * as pub from '../server/public.ts'
import type { Row } from '../server/core.ts'

let t: Rig; beforeEach(async () => { t = await open() }); afterEach(() => t.close())
type M = 'ID' | 'MY'
/** A collected web order, whose customer then asks for the erasure in the shop. */
async function asks(m: M, name: string) {
  const w = await t.web(m, [{ sku: t.w[m].sku.S01!, qty: 1 }], {}, { name, contact: name + '@example.test', contact_kind: 'email' }), id = (await t.db.one('SELECT customer FROM orders WHERE id=?', w.o.id))!.customer as string
  await t.pay(m, w.o.id, w.q.total); await t.pick(m, w.o.id); await t.do(m, 'cashier', 'order.collect', { code: ((await pub.lookup(t.env, { secret: w.secret }, '1.2.3.4', t.now)) as Row).pickup })
  const say = (action: string, x: Row = {}) => pub.profile(t.env, { secret: w.secret, action, ...x }, t.now) as Promise<Row>; await say('erase'); return { id, say, doc: (await request(id))! }
}
const request = async (id: string) => { const d = await t.db.one("SELECT * FROM doc WHERE kind='care' AND json_extract(data,'$.customer')=? AND json_extract(data,'$.topic')='Erasure request' ORDER BY updated DESC LIMIT 1", id); return d && { ...d, data: JSON.parse(d.data) } as Row }
const close = (m: M, d: Row, who = 'care') => t.do(m, who, 'doc.move', { id: d.id, rev: d.rev, to: 'closed', reason: 'Done' })
const edit = (m: M, d: Row, x: Row) => t.do(m, 'care', 'doc.save', { id: d.id, rev: d.rev, kind: 'care', subject: '', data: { ...d.data, ...x } })

for (const m of ['ID', 'MY'] as const) test(`R099 ${m}: an erasure request can't be closed while the data is still there`, async () => {
  const a = await asks(m, 'waits'); for (const who of ['care', 'manager']) await refuses(close(m, a.doc, who), 'ERASURE_OPEN')
  await t.do(m, 'care', 'doc.move', { id: a.doc.id, rev: a.doc.rev, to: 'working', reason: 'Checking' }); await refuses(close(m, a.doc), 'ERASURE_OPEN')
  assert(!((await t.view(m, 'care', 'doc', { id: a.doc.id })).next as string[]).includes('closed'), 'the screen offers no button that is always refused')
  await t.do(m, 'care', 'customer.erase', { id: a.id, basis: 'Written request' }); assert.equal((await request(a.id))!.state, 'closed')
})
test('R099 an erasure request keeps its subject and its customer, and still takes an owner and a date', async () => {
  const a = await asks('ID', 'edited'), b = await asks('ID', 'other')
  await refuses(edit('ID', a.doc, { topic: 'Question' }), 'ERASURE_OPEN'); await refuses(edit('ID', a.doc, { customer: b.id }), 'ERASURE_OPEN'); await refuses(edit('ID', a.doc, { customer: undefined }), 'ERASURE_OPEN')
  await edit('ID', a.doc, { owner: t.w.ID.who.care!.staff }); assert.equal((await request(a.id))!.data.owner, t.w.ID.who.care!.staff)
  // Any other request closes as before.
  const q = await t.do('ID', 'care', 'doc.save', { kind: 'care', data: { topic: 'Question', note: 'Which size?', location: t.w.ID.store, due: a.doc.data.due, customer: a.id } }); assert.equal((await close('ID', { id: q.id, rev: 1 })).state, 'closed')
})
test('R099 a customer who changed their mind takes the request back after an identity check, and can ask again', async () => {
  const a = await asks('ID', 'stays'), back = (who = 'care', id = a.doc.id) => t.do('ID', who, 'care.withdraw', { id, evidence: 'Called back on the number of the order' })
  await refuses(back(), 'NOT_CHECKED'); await t.do('ID', 'care', 'customer.verify', { id: a.id, evidence: 'Receipt' }); await refuses(back('finance'), 'FORBIDDEN'); await refuses(back('adviser'), 'FORBIDDEN'); await back()
  const d = (await request(a.id))!; assert.equal(d.state, 'closed'); assert.equal((await t.db.one("SELECT note FROM doc_rev WHERE id=? AND state='closed'", d.id))!.note, 'Called back on the number of the order')
  assert.equal((await t.db.one('SELECT state FROM customer WHERE id=?', a.id))!.state, 'active'); await refuses(back(), 'CLOSED')
  t.now += 1000; await a.say('erase'); const again = (await t.db.all("SELECT state FROM doc WHERE kind='care' AND json_extract(data,'$.customer')=? ORDER BY state", a.id)).map(x => x.state); assert.deepEqual(again, ['closed', 'open'])
  await a.say('ask', { topic: 'product', note: 'Which size?' }); const other = (await t.db.one("SELECT id FROM doc WHERE kind='care' AND json_extract(data,'$.topic')='Customer: product' AND json_extract(data,'$.customer')=?", a.id))!.id; await refuses(back('care', other), 'NOT_ERASURE')
})
test('R099 a merged profile keeps its erasure request open until the person is erased', async () => {
  const a = await asks('MY', 'joined'), b = await asks('MY', 'kept'); for (const x of [a, b]) await t.do('MY', 'care', 'customer.verify', { id: x.id, evidence: 'Receipt' })
  await t.dual('MY', 'care', 'manager', 'customer.merge', { from: a.id, into: b.id, evidence: 'Same person' }); await refuses(close('MY', a.doc), 'ERASURE_OPEN')
  await t.do('MY', 'care', 'customer.erase', { id: b.id, basis: 'Written request' }); for (const x of [a, b]) assert.equal((await request(x.id))!.state, 'closed')
})
