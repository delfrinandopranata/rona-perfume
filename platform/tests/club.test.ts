// Membership and gift value from joining to leaving: points, credits, merged and erased profiles.
import test, { afterEach, beforeEach } from 'node:test'
import assert from 'node:assert/strict'
import { iso, open, refuses } from './rig.ts'
import type { Rig } from './rig.ts'
import * as pub from '../server/public.ts'
import type { Row } from '../server/core.ts'

let t: Rig; const DAY = 86400000
beforeEach(async () => { t = await open() }); afterEach(() => t.close())
const me = (secret: string, action = 'view', x: Row = {}) => pub.profile(t.env, { secret, action, ...x }, t.now) as Promise<Row>
/** A web order with its own profile, paid, and collected unless told otherwise. */
async function joins(name: string, got = true, sku = 'S01') {
  const w = await t.web('ID', [{ sku: t.w.ID.sku[sku]!, qty: 1 }], {}, { name, contact: name + '@example.test', contact_kind: 'email' }), id = (await t.db.one('SELECT customer FROM orders WHERE id=?', w.o.id))!.customer as string
  await t.pay('ID', w.o.id, w.q.total); await t.pick('ID', w.o.id); if (got) await collect(w); return { ...w, id }
}
const collect = async (w: Row) => t.do('ID', 'cashier', 'order.collect', { code: ((await pub.lookup(t.env, { secret: w.secret }, '1.2.3.4', t.now)) as Row).pickup })
const has = async (id: string) => (await t.db.one('SELECT COALESCE(sum(delta),0) n FROM points WHERE customer=?', id))!.n as number, give = (id: string, n: number) => t.db.batch([t.db.q("INSERT INTO points(entity,customer,delta,kind,ref,at) VALUES(?,?,?,'earned',?,?)", t.w.ID.entity, id, n, 'gift:' + id + n, t.now)])
const merge = async (a: string, b: string) => { for (const id of [a, b]) await t.do('ID', 'care', 'customer.verify', { id, evidence: 'Receipt' }); await t.dual('ID', 'care', 'manager', 'customer.merge', { from: a, into: b, evidence: 'Same person' }) }
const erase = (id: string) => t.do('ID', 'care', 'customer.erase', { id, basis: 'Written request' }), club = () => t.view('ID', 'finance', 'membership')
const comesBack = async (w: Row) => { const l = (await t.db.one('SELECT id FROM order_line WHERE order_id=?', w.o.id))!, h = (await t.db.one("SELECT lot FROM hold WHERE order_id=? AND state='done'", w.o.id))!, a = await t.do('ID', 'cashier', 'rma.open', { order: w.o.id, line: l.id, qty: 1, reason: 'Unwanted', seal: 'sealed' }); await t.do('ID', 'cashier', 'rma.receive', { id: a.id, lot: h.lot, location: t.w.ID.store, seal: 'sealed' }) }

test('R093 points of an erased person end with the profile, and a later order or return adds none', async () => {
  const before = (await club()).balance, a = await joins('leaves'), b = await joins('leaves-early', false), n = await has(a.id); assert(n > 0); assert.equal((await club()).balance, before + n)
  await erase(a.id); await erase(b.id); assert.equal(await has(a.id), 0); assert.equal((await club()).balance, before)
  await collect(b); assert.equal(await has(b.id), 0); await comesBack(a); assert.equal(await has(a.id), 0); assert.equal((await club()).balance, before)
})
test('R093 erasing closes the request for it and questions nobody can answer, and keeps an order, a return and a reaction open', async () => {
  const a = await joins('asks'); await me(a.secret, 'erase'); for (const topic of ['product', 'reaction']) await me(a.secret, 'ask', { topic, note: 'Private words' })
  await t.do('ID', 'manager', 'doc.save', { kind: 'care', data: { topic: 'Late parcel', note: 'Private words', location: t.w.ID.store, due: iso(t.now + DAY), customer: a.id, order: a.o.id } }); await erase(a.id)
  const docs = await t.db.all("SELECT state,json_extract(data,'$.topic') topic,json_extract(data,'$.note') note FROM doc WHERE kind='care' AND json_extract(data,'$.customer')=? ORDER BY topic", a.id)
  assert.deepEqual(docs.map(d => [d.topic, d.state]), [['-', 'open'], ['Customer: product', 'closed'], ['Customer: reaction', 'open'], ['Erasure request', 'closed']]); assert(docs.every(d => !d.note.includes('Private')))
})
test('R093 a merge also moves points that are owed back, private notes where allowed, and shows the requests', async () => {
  const a = await joins('old'), b = await joins('new'), n = await has(b.id); await give(b.id, 100)
  for (const s of [a.secret, b.secret]) { await me(s, 'consent', { purpose: 'journal', channel: 'none', grant: true }) }
  await me(a.secret, 'consent', { purpose: 'reminder', channel: 'email', grant: true }); await me(a.secret, 'save', { slug: 'pagi', note: 'Bright', remind_days: 30 }); await me(a.secret, 'ask', { topic: 'product', note: 'Which one is lighter?' })
  await give(a.id, 1); await t.db.batch([t.db.q("INSERT INTO points(entity,customer,delta,kind,ref,at) SELECT entity,customer,-sum(delta)-40,'spent','over',? FROM points WHERE customer=?", t.now, a.id)]); assert.equal(await has(a.id), -40)
  await merge(a.id, b.id); assert.equal(await has(a.id), 0); assert.equal(await has(b.id), n + 60)
  const saved = (await me(b.secret)).saved; assert.equal(saved.length, 1); assert.equal(saved[0].note, 'Bright'); assert.equal(saved[0].remind_at, null, 'the kept profile never allowed reminders')
  const p = await t.view('ID', 'care', 'customer', { id: b.id }); assert.deepEqual(p.joined.map((x: Row) => x.id), [a.id]); assert.equal(p.asks.length, 1); assert.equal(p.asks[0].note, 'Which one is lighter?')
})
test('R093 joined points keep the day they were earned, so joining never makes them last longer', async () => {
  const e = t.w.ID.entity, a = await joins('early'), b = await joins('late'), add = (id: string, n: number, days: number, ref: string) => t.db.q("INSERT INTO points(entity,customer,delta,kind,ref,at) VALUES(?,?,?,?,?,?)", e, id, n, n > 0 ? 'earned' : 'spent', ref, t.now - days * DAY), own = await has(a.id) + await has(b.id)
  await t.db.batch([t.db.q("INSERT INTO setting(entity,key,value) VALUES(?,'points_days','30') ON CONFLICT(entity,key) DO UPDATE SET value='30'", e), add(a.id, 100, 28, 'old1'), add(a.id, 50, 10, 'old2'), add(a.id, -70, 5, 'old3')])
  await merge(a.id, b.id); assert.equal(await has(a.id), 0); assert.equal(await has(b.id), own + 80); const next = (await me(b.secret)).wallet.next; assert.deepEqual([next.n, next.at], [30, t.now + 2 * DAY], 'what is left of the oldest points ends first')
  t.now += 3 * DAY; await pub.expirePoints(t.db, t.now); assert.equal(await has(b.id), own + 50); t.now += 18 * DAY; await pub.expirePoints(t.db, t.now); assert.equal(await has(b.id), own); assert.equal(await has(a.id), 0)
  // Joined once more, the days still stay.
  for (const p of Object.values(t.w.ID.who)) p.stepUp = t.now + 3600000
  const c = await joins('last'), mine = await has(c.id); await t.db.batch([add(b.id, 20, 29, 'old4')]); await merge(b.id, c.id); assert.equal(await has(c.id), own + mine + 20); t.now += 2 * DAY; await pub.expirePoints(t.db, t.now); assert.equal(await has(c.id), own + mine)
})
test('R093 credits come along to the kept profile, also one from an order that is collected later', async () => {
  const a = await joins('holds'), b = await joins('keeps'), trio = await joins('waits', false, 'D01'); await give(a.id, 5000); const r = await t.do('ID', 'cashier', 'points.redeem', { customer: a.id }), code = (await me(a.secret)).credits[0].code; assert(code)
  await merge(a.id, b.id); await refuses(me(a.secret), 'PROFILE'); assert.deepEqual((await me(b.secret)).credits.map((c: Row) => [c.state, c.code]), [['granted', code]], 'the customer still sees the code'); assert.deepEqual((await t.view('ID', 'care', 'customer', { id: b.id })).benefits.map((x: Row) => x.id), [r.id])
  await merge(trio.id, b.id); await collect(trio); const made = await t.db.all("SELECT customer FROM benefit WHERE source_order=?", trio.o.id); assert(made.length > 0); assert(made.every(x => x.customer === b.id))
})
test('R093 private notes stay behind when the kept profile does not allow them', async () => {
  const a = await joins('writes'), b = await joins('silent'); await me(a.secret, 'consent', { purpose: 'journal', channel: 'none', grant: true }); await me(a.secret, 'save', { slug: 'pagi', note: 'Bright' })
  await merge(a.id, b.id); assert.equal((await me(b.secret)).saved.length, 0); assert.equal((await t.db.one("SELECT customer FROM wear_note WHERE note='Bright'"))!.customer, a.id)
})
test('R093 a credit made by mistake turns back into its points once, and never after it was used', async () => {
  const a = await joins('swaps'); await give(a.id, 5000); const n = await has(a.id), r = await t.do('ID', 'cashier', 'points.redeem', { customer: a.id }), undo = () => t.do('ID', 'cashier', 'points.restore', { id: r.id, reason: 'Wrong customer' }); assert(await has(a.id) < n)
  await undo(); assert.equal(await has(a.id), n); await refuses(undo(), 'REWARD_OVER'); assert.equal((await me(a.secret)).credits.find((c: Row) => c.state === 'granted'), undefined); assert.equal((await me(a.secret)).wallet.spent, 0)
  const s = await t.do('ID', 'cashier', 'points.redeem', { customer: a.id }); await t.db.batch([t.db.q("UPDATE benefit SET state='redeemed' WHERE id=?", s.id)]); await refuses(t.do('ID', 'cashier', 'points.restore', { id: s.id, reason: 'Late' }), 'REWARD_OVER')
})
test('R097 a member turns points into a credit on their own page, once for each time they ask', async () => {
  const a = await joins('swaps-self'); await give(a.id, 90); const p = await me(a.secret), n = p.points as number, ask = { have: n, points: 50, value: 25000 }; assert.deepEqual(p.reward, { points: 50, value: 25000, days: 90 })
  const q = await me(a.secret, 'swap', ask); assert.equal(q.points, n - 50); assert.equal(q.wallet.spent, -50); assert.equal(q.credits.length, 1); assert.equal(q.credits[0].state, 'granted'); assert(q.credits[0].code)
  // An answer that got lost: the same request again finds another balance and takes nothing.
  await refuses(me(a.secret, 'swap', ask), 'POINTS_MOVED'); assert.equal(await has(a.id), n - 50); assert.equal((await me(a.secret)).credits.length, 1)
  // Two taps at the same moment give one credit.
  await give(a.id, 100); const have = await has(a.id), both = await Promise.allSettled([1, 2].map(() => me(a.secret, 'swap', { ...ask, have }))); assert.equal(both.filter(x => x.status === 'fulfilled').length, 1); assert.equal(await has(a.id), have - 50); assert.equal((await me(a.secret)).credits.length, 2)
  // The credit pays for a bottle, the store can take it back, and the change log names the customer as the one who asked.
  const c = (await t.db.one("SELECT id FROM benefit WHERE customer=? ORDER BY id LIMIT 1", a.id))!.id; await t.do('ID', 'care', 'points.restore', { id: c, reason: 'Asked for it' }); assert.equal(await has(a.id), have)
  const code = (await me(a.secret)).credits.find((x: Row) => x.code).code, w = await t.web('ID', [{ sku: t.w.ID.sku.S01!, qty: 1 }], { credit: code }), full = await t.web('ID', [{ sku: t.w.ID.sku.S01!, qty: 1 }]); assert.equal(w.q.total, full.q.total - 25000)
  assert.equal((await t.db.one("SELECT count(*) n FROM audit WHERE op='points.redeem' AND person='customer' AND object=?", a.id))!.n, 2)
})
test('R097 the order page hands a credit from points to the shop, only while it can be used and only to its holder', async () => {
  const see = async (secret: string) => (await pub.lookup(t.env, { secret }, '1.2.3.4', t.now)) as Row, a = await joins('offers'), b = await joins('other'); await give(a.id, 100); assert.deepEqual((await see(a.secret)).spare, [])
  const n = await has(a.id), p = await me(a.secret, 'swap', { have: n, points: 50, value: 25000 }), o = await see(a.secret); assert.deepEqual(o.spare, [{ value: 25000, state: 'granted', expires: p.credits[0].expires, code: p.credits[0].code, any: true }]); assert.deepEqual(o.credits, [], 'the order itself gave none'); assert.deepEqual((await see(b.secret)).spare, [])
  await merge(a.id, b.id); assert.deepEqual((await see(a.secret)).spare, [], 'the old profile is closed'); assert.equal((await see(b.secret)).spare.length, 1)
  t.now += 91 * DAY; assert.deepEqual((await see(b.secret)).spare, []); t.now -= 91 * DAY
  const w = await t.web('ID', [{ sku: t.w.ID.sku.S01!, qty: 1 }], { credit: p.credits[0].code }); assert(w.o.id); assert.deepEqual((await see(b.secret)).spare, [])
})
test('R097 too few points, a changed rule and a seller without one give no credit', async () => {
  const a = await joins('few'), n = await has(a.id), set = (key: string, value: number) => t.do('ID', 'owner', 'setting.save', { key, value, reason: 'Example' }); assert(n < 50)
  await refuses(me(a.secret, 'swap', { have: n, points: 50, value: 25000 }), 'POINTS'); await refuses(me(a.secret, 'swap', {}), 'INPUT'); await give(a.id, 100); await set('reward_value', 30000)
  await refuses(me(a.secret, 'swap', { have: n + 100, points: 50, value: 25000 }), 'POINTS_MOVED'); await set('reward_points', 0); assert.equal((await me(a.secret)).reward, null); await refuses(me(a.secret, 'swap', { have: n + 100, points: 50, value: 30000 }), 'POINTS_MOVED'); assert.equal(await has(a.id), n + 100)
})
test('R097 a day with more than 500 people whose points end takes them all', async () => {
  const e = t.w.ID.entity, at = t.now - 40 * DAY; await t.db.batch([t.db.q("INSERT INTO setting(entity,key,value) VALUES(?,'points_days','30') ON CONFLICT(entity,key) DO UPDATE SET value='30'", e), t.db.q("WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i+1 FROM n WHERE i<620) INSERT INTO points(entity,customer,delta,kind,ref,at) SELECT ?,'cu_many'||i,7,'earned','many'||i,CAST(? AS INTEGER) FROM n", e, at)])
  const left = async () => (await t.db.one("SELECT sum(delta) n FROM points WHERE customer LIKE 'cu_many%'"))!.n; await pub.expirePoints(t.db, t.now); assert.equal(await left(), 120 * 7); await pub.expirePoints(t.db, t.now); assert.equal(await left(), 0)
  assert(await t.db.one("SELECT 1 FROM setting WHERE entity=? AND key='points_swept'", e))
})
test('R099 a gift value whose purchase came back whole can be paid back, and one past its date is counted apart', async () => {
  const sh = (await t.do('ID', 'cashier', 'shift.open', { till: t.w.ID.till, float: 1000000 })).id
  const d = (await t.do('ID', 'finance', 'doc.save', { kind: 'digital_value', subject: '', data: { legal_treatment: 'Example', accounting_treatment: 'Liability until used', refund_rule: 'Back the way it was paid', amounts: [{ amount: 500000 }], valid_days: 365, evidence: ['Example memo'], expires: iso(t.now + 300 * DAY) } })).id
  await t.do('ID', 'finance', 'doc.move', { id: d, rev: 1, to: 'review', reason: 'Checked' }); await t.do('ID', 'owner', 'doc.move', { id: d, rev: 1, to: 'approved', reason: 'Checked' })
  const g = await t.do('ID', 'cashier', 'gift_value.sell', { shift: sh, amount: 500000, kind: 'cash' }), code = (await t.view('ID', 'cashier', 'gift_code', { id: g.id })).code, price = (await t.view('ID', 'cashier', 'price', { lines: JSON.stringify([{ sku: t.w.ID.sku.S01, qty: 1 }]) })).total
  const s = await t.do('ID', 'cashier', 'pos.sale', { shift: sh, lines: [{ sku: t.w.ID.sku.S01, qty: 1 }], expect: price, tenders: [{ kind: 'gift_value', amount: price, code }] }), o = await t.view('ID', 'manager', 'order', { id: s.id }), back = () => t.dual('ID', 'cashier', 'manager', 'gift_value.cancel', { id: g.id, shift: sh, reason: 'Not wanted' }); await refuses(back(), 'GIFT_USED')
  const r = await t.do('ID', 'manager', 'rma.open', { order: s.id, line: o.lines[0].id, qty: 1, reason: 'Wrong', seal: 'sealed' }); await t.do('ID', 'manager', 'rma.receive', { id: r.id, lot: t.w.ID.lot.S01, location: t.w.ID.store, seal: 'sealed' })
  const f = await t.dual('ID', 'manager', 'finance', 'refund.request', { order: s.id, tender: o.tenders[0].id, amount: price, rma: r.id, reason: 'Wrong' }); await t.do('ID', 'manager', 'refund.confirm', { id: f.id, outcome: 'confirmed' })
  assert.equal((await club()).gift.ended, 0); t.now += 366 * DAY; assert.equal((await club()).gift.ended, 500000); t.now -= 366 * DAY
  assert.equal((await t.do('ID', 'cashier', 'gift_value.check', { code })).unused, true); await back(); assert.equal(await t.account('ID', 'gift_liability'), 0); await refuses(back(), 'GIFT_USED'); await t.balanced()
})
