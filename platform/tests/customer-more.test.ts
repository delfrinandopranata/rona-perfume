// Gift addresses, buyer reviews, own sample sets, points expiry, reminders and store visits.
import test, { afterEach, beforeEach } from 'node:test'
import assert from 'node:assert/strict'
import { iso, open, refuses } from './rig.ts'
import type { Rig } from './rig.ts'
import * as pub from '../server/public.ts'
import { sweep } from '../server/jobs.ts'
import { handle } from '../server/index.ts'
import { secret as token, sha } from '../server/core.ts'
import type { Row } from '../server/core.ts'

let t: Rig; const DAY = 86400000, who = { contact: 'buyer@example.test', contact_kind: 'email', name: 'Example buyer' }, home = 'Example lane 9, Jakarta 10000'
beforeEach(async () => { t = await open() }); afterEach(() => t.close())
const me = (secret: string, action: string, x: Row = {}) => pub.profile(t.env, { secret, action, ...x }, t.now) as Promise<Row>, see = (secret: string) => pub.lookup(t.env, { secret }, '1.2.3.4', t.now) as Promise<Row>
const kit = (m: 'ID' | 'MY') => [{ sku: t.w[m].sku.D01!, qty: 1 }], gift = (code: string, x: Row = {}) => pub.giftView(t.env, { code, ...x }, t.now) as Promise<Row>
async function collect(m: 'ID' | 'MY', w: Row) { await t.pay(m, w.o.id, w.q.total); await t.pick(m, w.o.id); await t.do(m, 'cashier', 'order.collect', { code: (await see(w.secret)).pickup }) }
const lane = () => t.approve('ID', 'warehouse', 'safety', 'lane', 'example-road', { carrier: 'Example', service: 'Road', direction: 'outward', mode: 'road', from: 'Jakarta', to: 'Jakarta', max_ml: 100, max_units: 9, fee: 18000, classification: 'Fictional', contract: 'EXAMPLE', accepted: true, promise_days: 3, expires: iso(t.now + 200 * DAY) })

test('R099 the recipient gives the address, the sender never sees it, and packing waits for it', async () => {
  const id = await lane(), extra = { fulfil: 'delivery', lane: id }; await refuses(t.web('ID', kit('ID'), extra, who), 'ADDRESS')
  const w = await t.web('ID', kit('ID'), extra, { ...who, gift: { wrap: true, message: 'Salam', recipient: 'Friend', ask_address: true } }), o = await see(w.secret); assert.equal(o.gift_address, 'waiting'); assert(o.gift_code)
  await t.pay('ID', w.o.id, w.q.total); await t.pick('ID', w.o.id); const holds = (await t.db.all("SELECT id FROM hold WHERE order_id=?", w.o.id)).map(h => h.id), pack = () => t.do('ID', 'warehouse', 'parcel.pack', { documents: 'Example form', order: w.o.id, holds, lane: id }); await refuses(pack(), 'ADDRESS_WAITING')
  const before = await gift(o.gift_code); assert.equal(before.address, 'waiting'); assert.equal(before.open, true); assert(!JSON.stringify(before).includes(String(w.q.total)) && !JSON.stringify(before).includes(who.name))
  const people = (await t.db.one('SELECT (SELECT count(*) FROM customer) c,(SELECT count(*) FROM consent) s'))!, after = await gift(o.gift_code.toLowerCase(), { address: home, name: 'Example friend' }); assert.equal(after.address, 'given'); assert(!JSON.stringify(after).includes(home))
  assert.deepEqual(await t.db.one('SELECT (SELECT count(*) FROM customer) c,(SELECT count(*) FROM consent) s'), people, 'the recipient joins nothing')
  assert(!JSON.stringify(await see(w.secret)).includes('Example lane')); assert(!JSON.stringify(await t.db.all('SELECT gift FROM orders')).includes('Example lane'))
  assert.deepEqual(await pub.deliveryAddress(t.env, t.w.ID.entity, w.o.id), { address: home, name: 'Example friend' }); await pack(); await refuses(gift(o.gift_code, { address: 'Another street 12345' }), 'ADDRESS_CLOSED')
})
test('the product list names the accepted ways to deliver with their limits, and the price decides', async () => {
  const list = async () => (await pub.catalogue(t.env, 'ID', t.now)).lanes, read = async (path: string) => JSON.parse(await (await handle(new Request('https://rona.example/api/v1/shop/' + path), t.env, t.now)).text()); assert.deepEqual(await list(), []); assert.deepEqual((await read('catalogue?market=ID')).lanes, [])
  const id = await lane(), card = { id, carrier: 'Example', service: 'Road', fee: 18000, days: 3 }; assert.deepEqual(await list(), [{ ...card, max_ml: 100, max_units: 9 }]); assert.deepEqual((await pub.catalogue(t.env, 'MY', t.now)).lanes, [])
  const priced = async () => (await pub.quote(t.env, { market: 'ID', location: t.w.ID.store, lines: kit('ID'), fulfil: 'pickup' }, '1.2.3.4', t.now)).options.lanes; assert.deepEqual(await priced(), [card])
  t.now += 201 * DAY; assert.deepEqual(await list(), [], 'an expired carrier is not offered')
})
test('R099 a gift code opens only its own order', async () => {
  const id = await lane(), send = () => t.web('ID', kit('ID'), { fulfil: 'delivery', lane: id }, { gift: { wrap: false, ask_address: true } }), a = (await see((await send()).secret)).gift_code as string, b = (await see((await send()).secret)).gift_code as string
  const mix = a.slice(0, -12) + b.slice(-12); assert.notEqual(mix, a); await refuses(gift(mix), 'ORDER'); await refuses(gift('ID-R-999999-ABCDEFABCDEF'), 'ORDER'); await refuses(gift(a.replace('ID-', 'MY-')), 'ORDER')
  // Closing the web shop stops new orders. A gift that is already on its way still opens.
  const shop = (on: string) => t.db.batch([t.db.q("UPDATE setting SET value=? WHERE entity=? AND key='storefront'", on, t.w.ID.entity)]); await shop('0'); await gift(a); await shop('1')
  const plain = await t.web('ID', kit('ID'), { fulfil: 'delivery', lane: id }, { address: home }); assert.equal((await see(plain.secret)).gift_code, null)
})
test('a delivery address is read by the store that packs it, on the record and never in the log', async () => {
  const id = await lane(), w = await t.web('ID', kit('ID'), { fulfil: 'delivery', lane: id }, { ...who, address: home }), as = async (m: 'ID' | 'MY', person: string) => { const k = token(32); await t.db.batch([t.db.q('INSERT INTO session(hash,staff,created,expires,seen,step_up) VALUES(?,?,?,?,?,?)', await sha(k), t.w[m].who[person].staff, t.now, t.now + 3600000, t.now, t.now)])
    const r = await handle(new Request('http://x/api/v1/staff/do/order.address', { method: 'POST', headers: { 'content-type': 'application/json', origin: 'http://x', 'x-rona': '1', 'idempotency-key': token(16), cookie: '__Host-rona=' + k }, body: JSON.stringify({ order: w.o.id }) }), t.env, t.now); return r.json() as Promise<Row> }
  assert.deepEqual(await as('ID', 'warehouse'), { address: home, name: who.name })
  for (const [m, p] of [['ID', 'marketing'], ['MY', 'warehouse']] as const) { const r = await as(m, p).catch(e => ({ code: e.code })) as Row; assert(!r.address && r.code, `${m} ${p}`) }
  for (const table of ['audit', 'idem']) assert(!JSON.stringify(await t.db.all(`SELECT * FROM ${table}`)).includes('Example lane'), table); assert.equal((await t.db.one("SELECT count(*) n FROM audit WHERE op='order.address' AND object=?", w.o.id))!.n, 1)
})
test('R047 only a buyer reviews, a person publishes it, and the words are never edited', async () => {
  const w = await t.web('MY', [{ sku: t.w.MY.sku.S01!, qty: 1 }], {}, who), send = (x: Row = {}) => pub.review(t.env, { secret: w.secret, slug: 'pagi', rating: 4, text: 'Bright pomelo, then quiet tea.', lang: 2, ...x }, '1.1.1.1', t.now) as Promise<Row>, shown = () => pub.reviews(t.env, 'MY', 'pagi') as Promise<Row>
  await refuses(send(), 'NOT_BOUGHT'); await collect('MY', w); await refuses(send({ slug: 'sela' }), 'NOT_BOUGHT'); await refuses(send({ text: 'Write to me@example.test please' }), 'REVIEW_CONTACT'); await refuses(send({ text: 'It cures headaches, truly' }), 'REVIEW_CLAIM'); await refuses(send({ rating: 6 }), 'INPUT')
  await send(); assert.equal((await shown()).count, 0, 'nothing appears unread'); const d = (await t.db.one("SELECT * FROM doc WHERE kind='review'"))!
  await refuses(t.do('MY', 'marketing', 'doc.save', { id: d.id, kind: 'review', subject: d.subject, rev: 1, data: JSON.parse(d.data) }), 'FORBIDDEN'); await refuses(t.do('MY', 'cashier', 'doc.move', { id: d.id, rev: 1, to: 'approved', reason: 'Read' }), 'FORBIDDEN')
  await t.do('MY', 'marketing', 'doc.move', { id: d.id, rev: 1, to: 'approved', reason: 'Read' }); const r = await shown(); assert.equal(r.count, 1); assert.equal(r.average, 4); assert.deepEqual(Object.keys(r.items[0]).sort(), ['at', 'lang', 'rating', 'text']); assert.equal((await pub.reviews(t.env, 'ID', 'pagi')).count, 0, 'countries stay apart')
  await send({ text: 'Changed my mind about it.', rating: 2 }); assert.equal((await shown()).count, 0, 'a change is read again'); assert.equal((await t.db.one("SELECT count(*) n FROM doc WHERE kind='review'"))!.n, 1)
  await t.do('MY', 'marketing', 'doc.move', { id: d.id, rev: 2, to: 'approved', reason: 'Read' }); assert.equal((await shown()).average, 2); await pub.review(t.env, { secret: w.secret, slug: 'pagi' }, '1.1.1.1', t.now); assert.equal((await shown()).count, 0); assert(!JSON.stringify([await t.db.all("SELECT data FROM doc WHERE kind='review'"), await t.db.all('SELECT data FROM doc_rev WHERE id=?', d.id)]).includes('Changed my mind'))
})
test('R047 a parcel on its way cannot be reviewed until it is delivered', async () => {
  const id = await lane(), w = await t.web('ID', [{ sku: t.w.ID.sku.S01!, qty: 1 }], { fulfil: 'delivery', lane: id }, { ...who, address: home }), send = () => pub.review(t.env, { secret: w.secret, slug: 'pagi', rating: 4, text: 'Bright pomelo, then quiet tea.' }, '1.1.1.1', t.now), can = async () => (await see(w.secret)).lines[0].reviewable
  await t.pay('ID', w.o.id, w.q.total); await t.pick('ID', w.o.id); const p = await t.do('ID', 'warehouse', 'parcel.pack', { documents: 'Example form', order: w.o.id, holds: (await t.db.all('SELECT id FROM hold WHERE order_id=?', w.o.id)).map(h => h.id), lane: id }), to = (state: string) => t.do('ID', 'warehouse', 'parcel.update', { id: p.id, to: state, tracking: 'TRACK-1', evidence: 'Example' })
  await to('labelled'); await to('accepted'); assert.equal(await can(), false); await refuses(send(), 'NOT_BOUGHT'); await to('delivered'); assert.equal(await can(), true); await send()
})
test('R089 a buyer asks for a return with the order key, and only a person can act on it', async () => {
  const w = await t.web('ID', [{ sku: t.w.ID.sku.S01!, qty: 2 }], {}, {}), ask = (x: Row = {}) => pub.askReturn(t.env, { secret: w.secret, line: 0, qty: 1, reason: 'damaged', seal: 'opened', note: 'The cap leaks', ...x }, '1.1.1.1', t.now) as Promise<Row>, money = () => t.db.one('SELECT (SELECT count(*) FROM rma) r,(SELECT count(*) FROM refund) f,(SELECT count(*) FROM movement) m')
  await refuses(ask(), 'RETURN_NONE'); await collect('ID', w); const before = await money()
  await refuses(ask({ qty: 3 }), 'RETURN_NONE'); await refuses(ask({ line: 1 }), 'RETURN_NONE'); await refuses(ask({ reason: 'free money' }), 'INPUT'); await refuses(ask({ secret: token(40) }), 'ORDER')
  const twice = await Promise.allSettled([ask(), ask()]); assert.equal(twice.filter(r => r.status === 'fulfilled').length, 1); await refuses(ask(), 'RETURN_ASKED'); assert.deepEqual(await money(), before, 'no return, refund or stock movement')
  const d = (await t.db.one("SELECT * FROM doc WHERE kind='care'"))!, j = JSON.parse(d.data); assert.equal(j.order, w.o.id); assert.equal(j.location, (await t.db.one('SELECT location FROM orders WHERE id=?', w.o.id))!.location); assert.match(j.note, /^1 × Pagi, 30 ml\. opened\. damaged\. The cap leaks$/)
  assert.deepEqual((await see(w.secret)).asks.map(({ id: _id, ...a }: Row) => a), [{ state: 'open', at: t.now, back: true, answer: '', talk: [], ends: false, more: false }]); const r = await handle(new Request('http://x/api/v1/shop/return', { method: 'POST', headers: { origin: 'http://y', 'x-rona': '1' }, body: '{}' }), t.env, t.now).catch(e => e); assert.equal(r.status, 403)
  // The store takes the request, and closing it lets the buyer ask again.
  await t.do('ID', 'care', 'doc.save', { id: d.id, rev: 1, kind: 'care', subject: '', data: { ...j, owner: t.w.ID.who.care.staff } }); const rev = (await t.db.one('SELECT rev,state FROM doc WHERE id=?', d.id))!
  for (const to of ['working', 'closed']) await t.do('ID', 'care', 'doc.move', { id: d.id, rev: rev.rev, to, reason: 'Checked' }); assert.equal((await see(w.secret)).asks[0].state, 'closed'); await ask()
})
for (const m of ['ID', 'MY'] as const) test(`R089 ${m}: a return request is taken back while the store has not started on it`, async () => {
  const w = await t.web(m, [{ sku: t.w[m].sku.S01!, qty: 2 }], {}, {}), ask = (reason = 'mind') => pub.askReturn(t.env, { secret: w.secret, line: 0, qty: 1, reason, seal: 'sealed', note: 'Private words' }, '1.1.1.1', t.now), undo = (secret = w.secret) => pub.unaskReturn(t.env, { secret }, '1.1.1.1', t.now)
  await collect(m, w); await refuses(undo(), 'RETURN_STARTED'); await ask(); await refuses(undo(token(40)), 'ORDER')
  const two = await Promise.allSettled([undo(), undo()]); assert.equal(two.filter(r => r.status === 'fulfilled').length, 1); assert.deepEqual((await see(w.secret)).asks.map(({ id: _id, ...a }: Row) => a), [{ state: 'closed', at: t.now, back: false, answer: '', talk: [], ends: false, more: false }])
  const seen = (await t.view(m, 'care', 'order', { id: w.o.id })).asks as Row[]; assert.match(seen[0]!.note, /^withdrawn\. 1 × .+ ml\. sealed\. mind\. Private words$/); assert.equal((await t.db.one("SELECT count(*) n FROM doc_rev WHERE id=? AND person='customer' AND state='closed'", seen[0]!.id))!.n, 1)
  // The buyer may ask again, and the store has it once someone has started.
  t.now += 1000; await ask(); const d = (await t.db.one("SELECT * FROM doc WHERE kind='care' AND state='open'"))!; await t.do(m, 'care', 'doc.save', { id: d.id, rev: 1, kind: 'care', subject: '', data: { ...JSON.parse(d.data), owner: t.w[m].who.care.staff } }); const rev = (await t.db.one('SELECT rev FROM doc WHERE id=?', d.id))!.rev
  await t.do(m, 'care', 'doc.move', { id: d.id, rev, to: 'working', reason: 'Called' }); assert.equal((await see(w.secret)).asks[0].back, false); await refuses(undo(), 'RETURN_STARTED'); await t.do(m, 'care', 'doc.move', { id: d.id, rev, to: 'closed', reason: 'Done' })
  // What the buyer would like instead stands ahead of their own words, and only a product on sale here can be named.
  t.now += 1000; const other = m === 'ID' ? 'MY' : 'ID', wish = (x: Row) => pub.askReturn(t.env, { secret: w.secret, line: 0, qty: 1, reason: 'mind', seal: 'sealed', note: 'Too sharp', ...x }, '1.1.1.1', t.now), want = async () => (await see(w.secret)).asks[0].want
  await refuses(wish({ want: 'other', other: t.w[other].sku.S02 }), 'RETURN_WANT'); await refuses(wish({ want: 'money', other: t.w[m].sku.S02 }), 'INPUT'); await refuses(wish({ want: 'gold' }), 'INPUT'); assert.equal(await want(), undefined)
  for (const [x, is] of [[{ want: 'money' }, /^money$/], [{ want: 'other' }, /^other$/], [{ want: 'other', other: t.w[m].sku.S02 }, /^.+, \d+ ml$/]] as [Row, RegExp][]) { await wish(x); assert.match(await want(), is); assert.match((await t.db.one("SELECT data FROM doc WHERE kind='care' AND state='open'"))!.data, /mind\. \{wants: [^}]+\}\. Too sharp/); await undo(); t.now += 1000 }
  t.now += 11 * 60000 // the limit of twenty requests in ten minutes starts again
  // At the counter only the wish shows, never the reason or the words, and not once the request is taken back.
  const number = (await t.db.one('SELECT number FROM orders WHERE id=?', w.o.id))!.number, wished = async () => (await t.view(m, 'cashier', 'bringback', { number })).wish; assert.equal(await wished(), undefined)
  await wish({ want: 'other', other: t.w[m].sku.S02 }); const seen2 = await wished(), code = (await t.db.one("SELECT value FROM alias WHERE target=? AND kind='barcode'", t.w[m].sku.S02))!.value; assert.match(seen2.of, /^1 × Pagi, 30 ml$/); assert.deepEqual([seen2.want, seen2.scan], [await want(), code]); assert.deepEqual(Object.keys(seen2), ['of', 'want', 'scan']); await undo(); t.now += 1000
  await wish({ want: 'money' }); assert.deepEqual(await wished(), { of: '1 × Pagi, 30 ml', want: 'money' }); await undo(); assert.equal(await wished(), undefined); t.now += 1000
  // A skin reaction is never taken back in the shop.
  t.now += 1000; await ask('reaction'); assert.equal((await see(w.secret)).asks[0].back, false); await refuses(undo(), 'RETURN_STARTED')
})
test('R096 erasing a profile clears what care requests and labels say about the person', async () => {
  const w = await t.web('MY', [{ sku: t.w.MY.sku.S01!, qty: 1 }], {}, who); await collect('MY', w); await pub.askReturn(t.env, { secret: w.secret, line: 0, qty: 1, reason: 'reaction', seal: 'opened', note: 'Rash on my left arm' }, '1.1.1.1', t.now)
  const customer = (await t.db.one('SELECT customer FROM orders WHERE id=?', w.o.id))!.customer, care = await t.do('MY', 'care', 'doc.save', { kind: 'care', data: { topic: 'Call Zubaidah', customer, location: t.w.MY.store, note: 'Zubaidah prefers mornings', due: '2026-12-20' } })
  await t.do('MY', 'adviser', 'doc.save', { kind: 'personal', subject: 'erase', data: { order: w.o.id, label: 'For Zubaidah', covers_warning: false, customer_ok: true, reprints: 0, waste: 0 } })
  await t.do('MY', 'care', 'customer.erase', { id: customer, basis: 'Request' }); const all = JSON.stringify([await t.db.all('SELECT data FROM doc'), await t.db.all('SELECT data FROM doc_rev')]); assert(!/left arm|Zubaidah/.test(all))
  // A colleague had the request open and saves what stands on the screen.
  await refuses(t.do('MY', 'care', 'doc.save', { id: care.id, rev: care.rev, kind: 'care', data: { topic: 'Call Zubaidah', customer, location: t.w.MY.store, note: 'Zubaidah prefers mornings', due: '2026-12-20' } }), 'STALE'); assert.equal((await t.db.one("SELECT count(*) n FROM doc_rev WHERE id=? AND note='erased'", care.id))!.n, 1)
  const d = (await t.db.one('SELECT * FROM doc WHERE id=?', care.id))!; assert.equal(d.state, 'closed', 'it names no order, and neither its words nor a contact are left'); assert.equal((await t.view('MY', 'care', 'docs', { kind: 'care' })).items.find((x: Row) => x.id === care.id)?.state ?? 'closed', 'closed')
})
test('R096 erasing a profile takes its reviews down', async () => {
  const w = await t.web('MY', [{ sku: t.w.MY.sku.S01!, qty: 1 }], {}, who); await collect('MY', w); await pub.review(t.env, { secret: w.secret, slug: 'pagi', rating: 5, text: 'Bright pomelo, then quiet tea.' }, '1.1.1.1', t.now); const d = (await t.db.one("SELECT * FROM doc WHERE kind='review'"))!; await t.do('MY', 'marketing', 'doc.move', { id: d.id, rev: 1, to: 'approved', reason: 'Read' })
  await t.do('MY', 'care', 'customer.erase', { id: (await t.db.one('SELECT customer FROM orders WHERE id=?', w.o.id))!.customer, basis: 'Request' }); assert.equal((await pub.reviews(t.env, 'MY', 'pagi')).count, 0); assert(!JSON.stringify([await t.db.all('SELECT data FROM doc'), await t.db.all('SELECT data FROM doc_rev')]).includes('quiet tea'))
})
test('R037 an own set is three vials reserved together, and is not sold when one is missing', async () => {
  const { V01, V02, S01 } = t.w.ID.sku as Record<string, string>, lines = [{ sku: V01, qty: 1 }, { sku: V02, qty: 2 }], sets = [[V01, V02, V02]], w = await t.web('ID', lines, { sets }, who); assert.deepEqual((await see(w.secret)).sets, [['Pagi', 'Sela', 'Sela']])
  assert.equal((await t.db.one("SELECT sum(qty) n FROM hold WHERE order_id=? AND state='held'", w.o.id))!.n, 3); assert.deepEqual(JSON.parse((await t.db.one('SELECT gift FROM orders WHERE id=?', w.o.id))!.gift).sets, sets)
  await refuses(t.web('ID', lines, { sets: [[V01, V01, V02]] }), 'SET'); await refuses(t.web('ID', lines, { sets: [[V01, V02]] }), 'INPUT'); await refuses(t.web('ID', [{ sku: V01, qty: 2 }, { sku: S01, qty: 1 }], { sets: [[V01, V01, S01]] }), 'SET')
  const left = await t.free(V02); await t.db.batch([t.db.q("INSERT INTO setting(entity,key,value) VALUES(?,'safety_units',?) ON CONFLICT(entity,key) DO UPDATE SET value=excluded.value", t.w.ID.entity, String(left - 1))]); await refuses(t.web('ID', lines, { sets }), 'SHORT')
  await collect('ID', w); assert.equal((await see(w.secret)).credits.length, 0, 'single vials give no credit')
})
test('R097 points expire oldest first, once, and only when the owner set a term', async () => {
  const w = await t.web('ID', kit('ID'), {}, who); await collect('ID', w); const c = (await t.db.one('SELECT customer FROM orders WHERE id=?', w.o.id))!.customer, start = t.now, n = (await me(w.secret, 'view')).points as number
  const later = (at: number) => { t.now = at; return sweep(t.env, at) }, wallet = async () => (await me(w.secret, 'view')).wallet as Row; assert(n > 5)
  await later(start + 400 * DAY); assert.equal((await wallet()).expired, 0); assert.equal((await wallet()).next, null)
  t.now = start; await t.db.batch([t.db.q("INSERT INTO setting(entity,key,value) VALUES(?,'points_days','365')", t.w.ID.entity), t.db.q("INSERT INTO points(entity,customer,delta,kind,ref,at) VALUES(?,?,-2,'spent','x',?),(?,?,7,'earned','y',?)", t.w.ID.entity, c, start + DAY, t.w.ID.entity, c, start + 100 * DAY)])
  assert.deepEqual((await wallet()).next, { n: n - 2, at: start + 365 * DAY }); await later(start + 364 * DAY); assert.equal((await wallet()).expired, 0)
  await later(start + 366 * DAY); await later(start + 366 * DAY + 60000); await later(start + 367 * DAY); assert.equal((await wallet()).expired, -(n - 2)); assert.equal((await me(w.secret, 'view')).points, 7); await later(start + 466 * DAY); assert.equal((await me(w.secret, 'view')).points, 0)
})
test('R100 a reminder can be snoozed, and is skipped for withdrawn scents and people who opted out', async () => {
  const { secret } = await t.web('ID', kit('ID'), {}, who), on = (purpose: string, channel: string, grant = true) => me(secret, 'consent', { purpose, channel, grant }), ask = async () => { await t.db.batch([t.db.q('UPDATE session SET expires=?,seen=?,step_up=?', t.now + 3600000, t.now, t.now)]); const r = await t.do('ID', 'marketing', 'reminder.prepare', { channel: 'email' }); return [r.ready, r.skipped, r.sent] }
  await on('journal', 'none'); await on('reminder', 'email'); const first = t.now; await me(secret, 'save', { slug: 'pagi', note: 'Bright', remind_days: 30 }); assert.deepEqual(await ask(), [0, 0, 0]); t.now = first + 31 * DAY; assert.deepEqual(await ask(), [1, 0, 0])
  const p = await me(secret, 'save', { slug: 'pagi', note: 'Bright', remind_days: 14 }); assert.equal(p.saved[0].remind_at, t.now + 14 * DAY); assert.equal(p.saved[0].note, 'Bright'); assert.deepEqual(await ask(), [0, 0, 0]); t.now += 15 * DAY; assert.deepEqual(await ask(), [1, 0, 0])
  await t.db.batch([t.db.q("UPDATE scent SET state='withdrawn' WHERE id=?", t.w.ID.scent.pagi)]).catch(async () => t.db.batch([t.db.q("UPDATE sku SET state='retired' WHERE scent=?", t.w.ID.scent.pagi)])); assert.deepEqual(await ask(), [0, 1, 0])
  await on('reminder', 'email', false); assert.deepEqual(await ask(), [0, 0, 0])
})
test('R101 a visit is booked once per key, never over capacity, and cancelling frees it', async () => {
  const [slot] = (await pub.slots(t.env, 'MY', t.now)).items as Row[], book = (secret: string, x: Row = { slot: slot!.id, name: 'Example' }) => pub.book(t.env, { secret, ...x }, '1.1.1.1', t.now) as Promise<Row>, a = 'a'.repeat(40), b = 'b'.repeat(40)
  await refuses(book(a, {}), 'BOOKING'); const race = await Promise.allSettled([book(a), book(b)]); assert.equal(race.filter(r => r.status === 'fulfilled').length, 1); const [won, lost] = race[0]!.status === 'fulfilled' ? [a, b] : [b, a]; await refuses(book(lost), 'SLOT_FULL')
  assert.equal((await book(won)).replay, true); const v = await book(won, {}); assert.equal(v.state, 'confirmed'); assert.equal(v.starts, slot!.starts); assert(!JSON.stringify(v).includes('Example"')); assert.equal((await pub.slots(t.env, 'MY', t.now)).items.length, 0)
  await pub.unbook(t.env, { secret: won }); await pub.unbook(t.env, { secret: won }); assert.equal((await pub.slots(t.env, 'MY', t.now)).items[0]!.free, 1); assert.equal((await book(lost)).state, 'confirmed')
})
test('R096 erasing a profile removes its delivery address, and waits for a parcel still to be sent', async () => {
  const id = await lane(), w = await t.web('ID', [{ sku: t.w.ID.sku.S01!, qty: 1 }], { fulfil: 'delivery', lane: id }, { ...who, address: home }), customer = (await t.db.one('SELECT customer FROM orders WHERE id=?', w.o.id))!.customer, erase = () => t.do('ID', 'care', 'customer.erase', { id: customer, basis: 'Request' })
  await refuses(erase(), 'DELIVERY_OPEN'); await pub.cancel(t.env, { secret: w.secret }, t.now); await erase()
  const g = JSON.parse((await t.db.one('SELECT gift FROM orders WHERE id=?', w.o.id))!.gift); assert.equal(g.address, undefined); assert.equal(g.name, undefined)
})
test('R093 erasing a person covers every profile merged into theirs', async () => {
  const made = async (n: string) => { const w = await t.web('MY', [{ sku: t.w.MY.sku.S01!, qty: 1 }], {}, { name: n, contact: n + '@example.com', contact_kind: 'email', marketing: true }), c = (await t.db.one('SELECT customer FROM orders WHERE id=?', w.o.id))!.customer as string; await t.do('MY', 'care', 'customer.verify', { id: c, evidence: 'Receipt' }); return c }
  const a = await made('first-merged'), b = await made('second-merged'), c = await made('last-kept')
  await t.dual('MY', 'care', 'manager', 'customer.merge', { from: a, into: b, evidence: 'Same person' }); await t.dual('MY', 'care', 'manager', 'customer.merge', { from: b, into: c, evidence: 'Same person' })
  await t.do('MY', 'care', 'customer.erase', { id: c, basis: 'Written request' })
  for (const id of [a, b, c]) { const x = (await t.db.one('SELECT state,name,contact_enc,contact_hash FROM customer WHERE id=?', id))!; assert.deepEqual([x.state, x.name, x.contact_enc, x.contact_hash], ['erased', '', null, null]); assert.equal((await t.db.one('SELECT state FROM consent WHERE customer=? ORDER BY seq DESC LIMIT 1', id))!.state, 'withdrawn') }
})
test('R097 points taken back over several small returns are whole and equal one large return', async () => {
  const w = await t.web('ID', [{ sku: t.w.ID.sku.S02!, qty: 3 }], {}, { name: 'Points', contact: 'points@example.test', contact_kind: 'email' }); await collect('ID', w)
  const l = (await t.db.one('SELECT id FROM order_line WHERE order_id=?', w.o.id))!, h = (await t.db.one("SELECT lot FROM hold WHERE order_id=? AND state='done'", w.o.id))!, earned = (await t.db.one("SELECT sum(delta) n FROM points WHERE kind='earned' AND ref=?", w.o.id))!.n as number; assert(earned > 0)
  for (let i = 0; i < 3; i++) { const a = await t.do('ID', 'cashier', 'rma.open', { order: w.o.id, line: l.id, qty: 1, reason: 'Unwanted', seal: 'sealed' }); await t.do('ID', 'cashier', 'rma.receive', { id: a.id, lot: h.lot, location: t.w.ID.store, seal: 'sealed' }) }
  const back = await t.db.all("SELECT delta FROM points WHERE kind='reversed' AND ref IN (SELECT id FROM rma WHERE order_id=?)", w.o.id); assert(back.every(x => Number.isInteger(x.delta))); assert.equal(back.reduce((a, x) => a + x.delta, 0), -earned)
})
