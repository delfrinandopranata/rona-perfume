// How long customers of the shop wait for a first answer.
import test, { after, before } from 'node:test'
import assert from 'node:assert/strict'
import { open, refuses } from './rig.ts'
import { staff } from '../tools/seed.ts'
import type { Rig } from './rig.ts'
import * as pub from '../server/public.ts'
import { DAY } from '../server/core.ts'
import type { Row } from '../server/core.ts'

const HOUR = 3600000
let t: Rig; before(async () => { t = await open() }); after(() => t.close())
for (const m of ['ID', 'MY'] as const) test(`[R090] ${m}: the wait for a first answer is counted by store and by question`, async () => {
  const w = t.w[m], was = t.now, see = async (q: Row = {}, who = 'care') => t.view(m, who, 'replies', q) as Promise<Row>, keys = ['asked', 'answered', 'quick', 'silent', 'waiting'], start = (await see()).total
  const ask = async (topic: string) => { const b = await t.web(m, [{ sku: w.sku.S01, qty: 1 }], {}, { name: 'Dewi', contact: `${m}${topic}@example.com`, contact_kind: 'email' }); await pub.profile(t.env, { secret: b.secret, action: 'ask', topic, note: 'Secret words' }, t.now); const customer = (await t.db.one('SELECT customer FROM orders WHERE id=?', b.o.id))!.customer; return (await t.db.one("SELECT id FROM doc WHERE kind='care' AND json_extract(data,'$.customer')=?", customer))!.id as string }
  try {
    const [a, b, , shut] = [await ask('product'), await ask('order'), await ask('other'), await ask('correction')], say = (id: string, x: Row = {}) => t.do(m, 'care', 'care.answer', { id, answer: 'Example answer', ...x })
    t.now = was + 2 * HOUR; await say(a); t.now = was + 4 * HOUR; await say(b); await say(a, { answer: 'Changed answer' })
    await t.do(m, 'care', 'doc.move', { id: shut, rev: 1, to: 'closed', reason: 'Answered by phone' })
    let x = await see(); assert.deepEqual(keys.map(k => x.total[k] - start[k]), [4, 2, 2, 1, 1]); const of = (id: string) => (x.topics as Row[]).find(r => r.id === id)!
    assert.deepEqual([of('Customer: product').usual, of('Customer: order').usual, of('Customer: other').usual, of('Customer: other').oldest], [2 * HOUR, 4 * HOUR, null, 4 * HOUR], 'a changed answer is not a later one')
    for (const k of keys) for (const part of ['stores', 'topics']) assert.equal((x[part] as Row[]).reduce((n, r) => n + r[k], 0), x.total[k])
    assert(!/Secret words|Example answer|Dewi/.test(JSON.stringify(x)))
    // Whoever still waits stays in the list, also when they asked before the chosen days.
    t.now = was + 40 * DAY; x = await see(); assert.deepEqual([x.total.asked, x.total.waiting - start.waiting], [0, 1]); assert.equal(of('Customer: other').oldest, 40 * DAY); assert.equal((await see({ days: '60' })).total.answered - start.answered, 2); assert.equal((await see({ days: '7' })).days, 30)
    await refuses(see({}, 'cashier'), 'FORBIDDEN')
  } finally { t.now = was }
})
test('[R090] a request that the customer took back does not count, and another store sees none of these', async () => {
  const w = t.w.ID; w.who.away = await staff(t.env, w.entity, 'id.away', [['care', w.second!]], t.now); assert((await t.view('ID', 'care', 'replies')).total.waiting > 0); assert.equal((await t.view('ID', 'away', 'replies')).total.waiting, 0)
  const n = (await t.view('ID', 'care', 'replies')).total, id = 'dc_back', data = JSON.stringify({ topic: 'Customer: return', location: w.store, note: 'withdrawn. 1 × Pagi, 30 ml. sealed. mind' })
  await t.db.batch([t.db.q("INSERT INTO doc(id,entity,kind,subject,state,rev,live_rev,data,expires,editor,reviewer,updated) VALUES(?,?,'care','','closed',1,NULL,?,NULL,'customer',NULL,?)", id, w.entity, data, t.now), t.db.q("INSERT INTO doc_rev(id,rev,state,data,person,note,at) VALUES(?,1,'open',?,'customer','asked',?)", id, data, t.now)]); assert.deepEqual((await t.view('ID', 'care', 'replies')).total, n)
})
