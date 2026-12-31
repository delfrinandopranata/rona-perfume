// Names, contacts and addresses go away after the number of days that the owner set, and never while somebody still needs them.
import test, { afterEach, beforeEach } from 'node:test'
import assert from 'node:assert/strict'
import { iso, open, refuses } from './rig.ts'
import type { Rig } from './rig.ts'
import * as pub from '../server/public.ts'
import { sweep } from '../server/jobs.ts'
import type { Row } from '../server/core.ts'

let t: Rig; const DAY = 86400000, home = 'Example lane 9, Jakarta 10000'
beforeEach(async () => { t = await open() }); afterEach(() => t.close())
const rule = (value: number, m: 'ID' | 'MY' = 'ID') => t.db.batch([t.db.q("INSERT INTO setting(entity,key,value) VALUES(?,'privacy_days',?) ON CONFLICT(entity,key) DO UPDATE SET value=excluded.value", t.w[m].entity, String(value))])
const run = async (times = 3) => { for (let i = 0; i < times; i++) await sweep(t.env, t.now) }
const lane = () => t.approve('ID', 'warehouse', 'safety', 'lane', 'example-road', { carrier: 'Example', service: 'Road', direction: 'outward', mode: 'road', from: 'Jakarta', to: 'Jakarta', max_ml: 100, max_units: 9, fee: 18000, classification: 'Fictional', contract: 'EXAMPLE', accepted: true, promise_days: 3, expires: iso(t.now + 300 * DAY) })
const buy = async (m: 'ID' | 'MY' = 'ID', extra: Row = {}, who: Row = {}) => { const w = await t.web(m, [{ sku: t.w[m].sku.S01!, qty: 1 }], extra, { name: 'Sari', contact: 'sari@example.test', contact_kind: 'email', ...who }); return { ...w, id: (await t.db.one('SELECT customer FROM orders WHERE id=?', w.o.id))!.customer as string } }
const gift = async (id: string) => JSON.parse((await t.db.one('SELECT gift FROM orders WHERE id=?', id))!.gift) as Row, person = async (id: string) => (await t.db.one('SELECT state,name,contact_enc,contact_hash,contact_kind FROM customer WHERE id=?', id))!
const gone = ['erased', '', null, null, null], values = (x: Row) => [x.state, x.name, x.contact_enc, x.contact_hash, x.contact_kind]
const end = (id: string) => t.do('ID', 'manager', 'order.cancel', { id, reason: 'Not wanted' })

test('[R094 R096] nothing is removed until the owner sets a number of days, and then only what is older', async () => {
  const a = await buy('ID', { fulfil: 'delivery', lane: await lane() }, { address: home }); await end(a.o.id); t.now += 100 * DAY; await run(); assert.ok((await gift(a.o.id)).address); assert.equal((await person(a.id)).state, 'active')
  await rule(120); await run(); assert.ok((await gift(a.o.id)).address, 'not old enough'); t.now += 21 * DAY; await run()
  const g = await gift(a.o.id); for (const k of ['address', 'name', 'to', 'recipient', 'message']) assert.equal(g[k], undefined, k); assert.ok(g.lane, 'how it was sent stays'); assert.deepEqual(values(await person(a.id)), gone)
  const o = (await t.db.one('SELECT number,total,state,customer FROM orders WHERE id=?', a.o.id))!; assert.equal(o.total, a.q.total); assert.equal(o.customer, a.id)
  assert.deepEqual(await pub.deliveryAddress(t.env, t.w.ID.entity, a.o.id), { address: null, name: '' }); assert.equal((await t.view('ID', 'manager', 'order', { id: a.o.id })).addressed, false)
  assert.equal((await t.db.one("SELECT count(*) n FROM suppression"))!.n, 0, 'nobody asked to be left alone'); const n = async () => (await t.db.one("SELECT count(*) n FROM audit WHERE op='customer.forget'"))!.n; assert.ok(await n()); const was = await n(); await run(); assert.equal(await n(), was, 'a run that removes nothing writes nothing')
})
test('[R094] the rule of one country leaves the other alone', async () => { const a = await buy('ID'), b = await buy('MY'); for (const [m, x] of [['ID', a], ['MY', b]] as const) await t.do(m, 'manager', 'order.cancel', { id: x.o.id, reason: 'Not wanted' }); await rule(30, 'MY'); t.now += 40 * DAY; await run(); assert.equal((await person(a.id)).state, 'active'); assert.equal((await person(b.id)).state, 'erased') })
test('[R094] an order that is open, on hold or coming back keeps its address, and its buyer stays', async () => {
  const id = await lane(), held = await buy('ID', { fulfil: 'delivery', lane: id }, { address: home }), back = await buy('ID', { fulfil: 'delivery', lane: id }, { address: home }); const line = (await t.db.one('SELECT id FROM order_line WHERE order_id=?', back.o.id))!
  await t.db.batch([t.db.q("UPDATE orders SET state='held',expires=NULL WHERE id=?", held.o.id), t.db.q("UPDATE orders SET state='done',pay='paid' WHERE id=?", back.o.id), t.db.q('UPDATE order_line SET fulfilled=1 WHERE id=?', line.id)])
  await t.db.batch([t.db.q("INSERT INTO rma(id,entity,order_id,line,qty,reason,seal,state,value,due,at) VALUES('rm_open',?,?,?,1,'Unwanted','sealed','requested',0,0,?)", t.w.ID.entity, back.o.id, line.id, t.now)]); await rule(30); t.now += 60 * DAY; await run()
  for (const x of [held, back]) { assert.ok((await gift(x.o.id)).address); assert.equal((await person(x.id)).state, 'active') }
  await t.db.batch([t.db.q("UPDATE rma SET state='refused' WHERE id='rm_open'")]); await run(); assert.equal((await gift(back.o.id)).address, undefined); assert.equal((await person(back.id)).state, 'erased')
})
test('[R094] a profile with points, a credit, a permission, an open question or a newer order stays', async () => {
  const e = t.w.ID.entity, make = async (n: string, x: Row = {}) => { const a = await buy('ID', {}, { contact: n + '@example.test', ...x }); await end(a.o.id); return a }, points = await make('points'), credit = await make('credit'), news = await make('news', { marketing: true }), asks = await make('asks'), later = await make('later'), plain = await make('plain'), two = await make('two', { contact: 'news@example.test' })
  await pub.profile(t.env, { secret: asks.secret, action: 'ask', topic: 'order', note: 'Where is it?' }, t.now); await pub.profile(t.env, { secret: two.secret, action: 'consent', purpose: 'marketing', channel: 'email', grant: false }, t.now)
  await t.db.batch([t.db.q("INSERT INTO points(entity,customer,delta,kind,ref,at) VALUES(?,?,5,'earned','x',?)", e, points.id, t.now), t.db.q("INSERT INTO benefit(id,entity,customer,code_hash,own_only,source_order,source_line,unit_no,kind,value,currency,state,expires) VALUES('be_x',?,?,'x',1,'','',1,'reward',1000,'IDR','granted',?)", e, credit.id, t.now + 400 * DAY)]); await rule(30); t.now += 60 * DAY
  await t.db.batch([t.db.q('UPDATE orders SET at=? WHERE id=?', t.now - DAY, later.o.id)]); await run()
  const left = await Promise.all([points, credit, news, asks, later, two].map(async x => (await person(x.id)).state)); assert.deepEqual(left, Array(6).fill('active'), 'the last one said no to news for a contact that another profile allowed'); assert.equal((await person(plain.id)).state, 'erased')
  assert.equal((await t.db.one("SELECT state FROM doc WHERE kind='care' AND json_extract(data,'$.customer')=?", asks.id))!.state, 'open')
})
test('[R094] a joined profile goes with the one that was kept, and stays with it', async () => {
  const pair = async (n: string) => { const a = await buy('ID', {}, { contact: n + '1@example.test' }), b = await buy('ID', {}, { contact: n + '2@example.test' }); for (const x of [a, b]) { await end(x.o.id); await t.do('ID', 'care', 'customer.verify', { id: x.id, evidence: 'Receipt' }) } await t.dual('ID', 'care', 'manager', 'customer.merge', { from: a.id, into: b.id, evidence: 'Same person' }); return [a, b] as const }
  const [a, b] = await pair('old'), [c, d] = await pair('kept'); await t.db.batch([t.db.q("INSERT INTO points(entity,customer,delta,kind,ref,at) VALUES(?,?,5,'earned','x',?)", t.w.ID.entity, d.id, t.now)]); await rule(30); t.now += 60 * DAY; await run()
  assert.deepEqual([(await person(a.id)).state, (await person(b.id)).state], ['erased', 'erased']); assert.deepEqual([(await person(c.id)).state, (await person(d.id)).state], ['merged', 'active'])
})
test('[R094 R101] the name of a guest goes after the visit, and the visit still opens', async () => {
  const [slot] = (await pub.slots(t.env, 'ID', t.now)).items as Row[]; await pub.book(t.env, { secret: 'v'.repeat(40), slot: slot!.id, name: 'Example guest' }, '1.1.1.1', t.now); await rule(30); const day = iso(slot!.starts + 7 * 3600000); t.now += 20 * DAY; await run(); assert.ok((await t.db.one('SELECT name FROM booking'))!.name)
  t.now = slot!.starts + 31 * DAY; await run(); assert.equal((await t.db.one('SELECT name FROM booking'))!.name, ''); const v = await t.view('ID', 'manager', 'visits', { day }); assert.equal(v.bookings[0].name, '')
})
test('[R094] many old records leave in steps, also behind some that have to stay', async () => {
  const e = t.w.ID.entity; await t.db.batch([t.db.q("WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i+1 FROM n WHERE i<120) INSERT INTO customer(id,entity,name,contact_kind,at) SELECT 'cu_many'||i,?,'Example','email',1000+i/3 FROM n", e), t.db.q("INSERT INTO points(entity,customer,delta,kind,ref,at) SELECT ?,id,1,'earned',id,1 FROM customer WHERE id LIKE 'cu_many%' AND CAST(substr(id,8) AS INTEGER)<=60", e)]); await rule(30); await run(6)
  assert.equal((await t.db.one("SELECT count(*) n FROM customer WHERE id LIKE 'cu_many%' AND state='active'"))!.n, 60)
})
test('[R094] only the owner and finance set the days, and a number too small to finish an order is refused', async () => {
  await refuses(t.do('ID', 'care', 'setting.save', { key: 'privacy_days', value: 365, reason: 'Policy' }), 'FORBIDDEN'); await refuses(t.do('ID', 'owner', 'setting.save', { key: 'privacy_days', value: 3, reason: 'Policy' }), 'TOO_SHORT')
  for (const value of [365, 0]) await t.do('ID', 'owner', 'setting.save', { key: 'privacy_days', value, reason: 'Policy' })
})
test('[R094 R096] the words of a closed request go, the request stays, and a skin reaction keeps its words', async () => {
  const a = await buy('ID'), ask = async (topic: string, note: string) => { await pub.profile(t.env, { secret: a.secret, action: 'ask', topic, note }, t.now); return (await t.db.one("SELECT id FROM doc WHERE kind='care' AND json_extract(data,'$.note') LIKE ?", '%' + note + '%'))!.id as string }
  const done = await ask('order', 'I live beside the mosque'), skin = await ask('reaction', 'My arm is red'), open = await ask('product', 'Still waiting here'); t.now += 1000
  for (const id of [done, skin]) await t.do('ID', 'care', 'care.answer', { id, answer: 'Dear Sari, thank you', close: true })
  const words = async (id: string) => JSON.stringify([await t.db.all('SELECT data FROM doc WHERE id=?', id), await t.db.all('SELECT data FROM doc_rev WHERE id=?', id)]), rev = async () => (await t.db.one('SELECT rev,state,updated FROM doc WHERE id=?', done))!, was = await rev()
  await rule(30); t.now += 29 * DAY; await run(); assert.match(await words(done), /mosque/); t.now += 2 * DAY; await run()
  assert.doesNotMatch(await words(done), /mosque|Sari/); assert.match(await words(done), /Customer: order/); assert.match(await words(skin), /My arm is red/); assert.match(await words(open), /Still waiting here/)
  assert.deepEqual(await rev(), { ...was, rev: was.rev + 1 }, 'the day it was closed stays'); assert.equal((await t.db.one("SELECT count(*) n FROM doc_rev WHERE id=? AND note='erased' AND person='system'", done))!.n, 1)
  const log = async () => (await t.db.one("SELECT count(*) n FROM audit WHERE op='customer.forget'"))!.n, n = await log(); assert.ok(n); await run(); assert.equal(await log(), n, 'and it is done once')
})
test('[R094 R103] the name on a personal label goes once its order is old and finished, from every version, and the label stays', async () => {
  const label = async (order: string, text: string) => { const d = await t.do('ID', 'adviser', 'doc.save', { kind: 'personal', subject: order, data: { order, label: text, covers_warning: false, customer_ok: true, reprints: 0, waste: 0 } }); await t.do('ID', 'adviser', 'doc.move', { id: d.id, rev: 1, to: 'review', reason: 'Ready' }); await t.do('ID', 'manager', 'doc.move', { id: d.id, rev: 1, to: 'approved', reason: 'Read' }); return d.id as string }
  const finish = (id: string) => t.db.batch([t.db.q("UPDATE orders SET state='done',pay='paid' WHERE id=?", id)]), a = await buy('ID'), b = await buy('ID', {}, { contact: 'wait@example.test' }), old = await label(a.o.id, 'For Zubaidah'), waits = await label(b.o.id, 'For Rahmat'); await finish(a.o.id); await t.db.batch([t.db.q("UPDATE orders SET state='held',expires=NULL WHERE id=?", b.o.id)])
  const words = async (id: string) => JSON.stringify([await t.db.all('SELECT data FROM doc WHERE id=?', id), await t.db.all('SELECT data FROM doc_rev WHERE id=?', id)]), row = async () => (await t.db.one('SELECT rev,state,updated FROM doc WHERE id=?', old))!, was = await row()
  t.now += 100 * DAY; await run(); assert.match(await words(old), /Zubaidah/, 'nothing goes without a number of days'); await rule(120); await run(); assert.match(await words(old), /Zubaidah/, 'not old enough'); t.now += 21 * DAY; await run()
  assert.doesNotMatch(await words(old), /Zubaidah/); assert.match(await words(waits), /Rahmat/, 'the order is still on hold'); assert.deepEqual(await row(), { ...was, rev: was.rev + 1 }, 'its state and day stay'); assert.equal((await t.db.one("SELECT count(*) n FROM doc_rev WHERE id=? AND note='erased' AND person='system'", old))!.n, 1)
  const log = async () => (await t.db.one("SELECT count(*) n,max(json_extract(detail,'$.labels')) labels FROM audit WHERE op='customer.forget'"))!, n = await log(); assert.equal(n.labels, 1); await run(); assert.equal((await log()).n, n.n, 'and it is done once')
  assert.equal((await t.db.one("SELECT count(*) n FROM audit WHERE detail LIKE '%Zubaidah%'"))!.n, 0, 'the trail never held it');
  await finish(b.o.id); await run(); assert.doesNotMatch(await words(waits), /Rahmat/); assert.equal((await t.view('ID', 'manager', 'doc', { id: old })).data.label, '-')
})
test('[R094 R007] the trail never gets the words that an erasure has to remove', async () => {
  const a = await buy('ID'); await pub.profile(t.env, { secret: a.secret, action: 'ask', topic: 'order', note: 'I live beside the mosque' }, t.now); const asked = (await t.db.one("SELECT id FROM doc WHERE kind='care'"))!.id
  await t.do('ID', 'care', 'care.answer', { id: asked, answer: 'Dear Sari, the shop near the mosque has it', close: true }); const typed = { topic: 'Call for Sari', note: 'Her sister collects, near the mosque', due: iso(t.now + DAY) }, d = await t.do('ID', 'care', 'doc.save', { kind: 'care', data: typed }); await t.do('ID', 'care', 'doc.save', { id: d.id, rev: 1, kind: 'care', data: { ...typed, note: 'Zubaidah collects' } })
  const log = await t.db.all("SELECT op,reason,detail FROM audit WHERE op IN ('care.answer','doc.save') AND object IN (?,?)", asked, d.id); assert.equal(log.length, 3); assert.doesNotMatch(JSON.stringify(log), /Sari|mosque|Zubaidah/); assert.match(log.find(x => x.op === 'doc.save')!.detail, /"kind":"care"/, 'what was done stays readable')
  await t.do('ID', 'finance', 'doc.save', { kind: 'tax', data: { tax_class: 'gift', label: 'Example tax', rate_bp: 1100, inclusive: true, starts: iso(t.now), invoice: 'x', evidence: ['x'] } }); assert.match((await t.db.one("SELECT detail FROM audit WHERE op='doc.save' AND detail LIKE '%gift%'"))!.detail, /Example tax/, 'other records keep their fields')
})
