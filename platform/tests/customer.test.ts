// What a customer may see and change with an order key.
import test, { afterEach, beforeEach } from 'node:test'
import assert from 'node:assert/strict'
import { open, refuses } from './rig.ts'
import type { Rig } from './rig.ts'
import * as pub from '../server/public.ts'
import type { Row } from '../server/core.ts'

let t: Rig; const DAY = 86400000, who = { contact: 'buyer@example.test', contact_kind: 'email', name: 'Example buyer' }
beforeEach(async () => { t = await open() }); afterEach(() => t.close())
const me = (secret: string, action: string, x: Row = {}) => pub.profile(t.env, { secret, action, ...x }, t.now) as Promise<Row>
const kit = (m: 'ID' | 'MY') => [{ sku: t.w[m].sku.D01, qty: 1 }]
const see = (secret: string) => pub.lookup(t.env, { secret }, '1.2.3.4', t.now) as Promise<Row>
async function collect(m: 'ID' | 'MY', w: Row) { await t.pay(m, w.o.id, w.q.total); await t.pick(m, w.o.id); const code = (await see(w.secret)).pickup; await t.do(m, 'cashier', 'order.collect', { code }); return code as string }

test('R051 paid, collected and shown: points and one credit, in both countries', async () => {
  for (const m of ['ID', 'MY'] as const) {
    const w = await t.web(m, kit(m), {}, who); assert.equal((await me(w.secret, 'view')).points, 0)
    await t.pay(m, w.o.id, w.q.total); const waiting = await me(w.secret, 'view'); assert.equal(waiting.points, 0); assert(waiting.wallet.pending > 0)
    await t.pick(m, w.o.id); await t.do(m, 'cashier', 'order.collect', { code: (await see(w.secret)).pickup })
    const p = await me(w.secret, 'view'); assert.equal(p.wallet.earned, waiting.wallet.pending); assert.equal(p.wallet.pending, 0); assert.equal(p.points, p.wallet.earned); assert.equal(p.market, m); assert.equal(p.credits.length, 1); assert.equal(p.credits[0].state, 'granted'); assert(p.credits[0].code)
  }
})
test('R040 a credit pays for one Rona bottle once, never a partner bottle or a vial', async () => {
  const w = await t.web('ID', kit('ID'), {}, who); await collect('ID', w); const credit = (await see(w.secret)).credits[0].code as string, sku = t.w.ID.sku
  await refuses(t.web('ID', [{ sku: sku.P01, qty: 1 }], { credit }), 'CREDIT_NOT_ELIGIBLE'); await refuses(t.web('ID', [{ sku: sku.V01, qty: 1 }], { credit }), 'CREDIT_NOT_ELIGIBLE')
  await refuses(t.web('MY', [{ sku: t.w.MY.sku.S01, qty: 1 }], { credit }), 'CREDIT')
  const ask = () => pub.quote(t.env, { market: 'ID', location: t.w.ID.store, lines: [{ sku: sku.S01, qty: 2 }], fulfil: 'pickup', credit }, '9.9.9.9', t.now), [a, b] = [await ask(), await ask()]
  const send = (q: Row, n: number) => pub.submit(t.env, { quote: q.id, secret: String(n).repeat(48), total: q.total, lang: 0 }, '9.9.9.9', t.now)
  const both = await Promise.allSettled([send(a, 1), send(b, 2)]); assert.equal(both.filter(x => x.status === 'fulfilled').length, 1)
  assert.equal((await see(w.secret)).credits[0].state, 'redeemed'); await refuses(ask(), 'CREDIT')
})
test('R052 a returned kit cancels its unused credit and reverses its points', async () => {
  const w = await t.web('MY', kit('MY'), {}, who); await collect('MY', w); const line = (await t.db.one('SELECT id FROM order_line WHERE order_id=?', w.o.id))!.id
  const r = await t.do('MY', 'manager', 'rma.open', { order: w.o.id, line, qty: 1, reason: 'Changed mind', seal: 'sealed' }); await t.do('MY', 'warehouse', 'rma.receive', { id: r.id, lot: t.w.MY.lot.D01, location: t.w.MY.store, seal: 'sealed' })
  const p = await me(w.secret, 'view'); assert.equal(p.credits[0].state, 'void'); assert.equal(p.credits[0].code, null); assert.equal(p.points, 0); assert.equal(p.wallet.reversed, -p.wallet.earned)
})
test('R050 permission is per purpose and channel, and withdrawing clears what it allowed', async () => {
  const { secret } = await t.web('ID', kit('ID'), {}, who), on = (purpose: string, channel: string, grant = true) => me(secret, 'consent', { purpose, channel, grant })
  await refuses(me(secret, 'save', { slug: 'pagi', note: 'Bright' }), 'CONSENT'); await refuses(on('reminder', 'whatsapp'), 'CHANNEL'); await on('journal', 'none')
  await refuses(me(secret, 'save', { slug: 'pagi', remind_days: 30 }), 'CONSENT'); await on('reminder', 'email')
  let p = await me(secret, 'save', { slug: 'pagi', note: 'Bright', remind_days: 30 }); assert.equal(p.saved[0].note, 'Bright'); assert.equal(p.saved[0].remind_at, t.now + 30 * DAY)
  p = await on('reminder', 'email', false); assert.equal(p.saved[0].remind_at, null); assert.equal(p.saved[0].note, 'Bright')
  p = await on('journal', 'none', false); assert.equal(p.saved.length, 0); assert.equal((await t.db.one("SELECT count(*) n FROM wear_note WHERE note<>''"))!.n, 0)
  assert(!p.consents.some((c: Row) => c.purpose === 'marketing')); assert.equal((await t.db.one('SELECT count(*) n FROM consent'))!.n, 4, 'every change is kept as history')
})
test('R097 questions open a care record, stop at five, and erasure is asked for once', async () => {
  const { secret } = await t.web('ID', kit('ID'), {}, who); await me(secret, 'erase'); let p = await me(secret, 'erase'); assert.equal(p.requests.length, 1)
  for (let i = 0; i < 4; i++) p = await me(secret, 'ask', { topic: 'product', note: 'How long do I wait?' }); assert.equal(p.requests.length, 5); await refuses(me(secret, 'ask', { topic: 'order', note: 'One more' }), 'TOO_MANY_OPEN'); await refuses(me(secret, 'ask', { topic: 'order' }), 'INPUT')
})
test('one key opens one order and one profile, and a matching contact joins nothing', async () => {
  const a = await t.web('ID', kit('ID'), {}, who), b = await t.web('ID', kit('ID'), {}, who); await me(a.secret, 'rename', { name: 'First' })
  assert.equal((await me(b.secret, 'view')).name, who.name); await refuses(see('f'.repeat(48)), 'ORDER'); await refuses(me('f'.repeat(48), 'view'), 'PROFILE'); const none = await t.web('ID', kit('ID')); await refuses(me(none.secret, 'view'), 'PROFILE')
  const text = JSON.stringify([await see(a.secret), await me(a.secret, 'view')]); assert(!text.includes(who.contact)); assert(!/lot|staff|cost/i.test(text))
})
test('R099 the gift page shows the gift and nothing about money or the buyer', async () => {
  const w = await t.web('MY', kit('MY'), {}, { ...who, gift: { wrap: true, message: 'Selamat hari jadi', recipient: 'Friend' } }); await t.pay('MY', w.o.id, w.q.total); await t.pick('MY', w.o.id)
  const g = await pub.giftView(t.env, { code: (await see(w.secret)).pickup }); assert.deepEqual(Object.keys(g).sort(), ['address', 'fulfil', 'items', 'message', 'open', 'ready', 'recipient', 'state', 'store']); assert(!JSON.stringify(g).includes(String(w.q.total))); assert(!JSON.stringify(g).includes(who.name)); await refuses(pub.giftView(t.env, { code: 'AAAAAAAAAA' }), 'ORDER')
})
test('stock set aside for a marketplace is never quoted on the website', async () => {
  const sku = t.w.ID.sku.S03!, store = t.w.ID.store, ask = (qty: number) => pub.quote(t.env, { market: 'ID', location: store, lines: [{ sku, qty }], fulfil: 'pickup' }, '8.8.8.8', t.now), free = await t.free(sku)
  await ask(1); await t.db.batch([t.db.q("INSERT INTO setting VALUES(?,'safety_units',?) ON CONFLICT(entity,key) DO UPDATE SET value=excluded.value", t.w.ID.entity, String(free - 2))]); const q = await ask(2); await refuses(ask(3), 'SHORT')
  await t.db.batch([t.db.q("UPDATE setting SET value=? WHERE entity=? AND key='safety_units'", String(free), t.w.ID.entity)]); await refuses(ask(1), 'SHORT')
  await refuses(pub.submit(t.env, { quote: q.id, secret: '7'.repeat(48), total: q.total, lang: 0 }, '8.8.8.8', t.now), 'SHORT')
  assert.equal((await pub.catalogue(t.env, 'ID', t.now)).items.find(i => i.id === sku)!.stock.find(x => x.store === store)!.level, 'none')
})
test('R047 a promo code that changes nothing is refused with a reason', async () => { await refuses(t.web('ID', kit('ID'), { promo: 'NOPE' }), 'PROMO') })
test('R049 the same order sent twice is one order, and a changed one is refused', async () => {
  const q = await pub.quote(t.env, { market: 'MY', location: t.w.MY.store, lines: kit('MY'), fulfil: 'pickup' }, '7.7.7.7', t.now), body = { quote: q.id, secret: '3'.repeat(48), total: q.total, lang: 1 }, send = (x: Row = {}) => pub.submit(t.env, { ...body, ...x }, '7.7.7.7', t.now)
  const two = await Promise.all([send(), send()]); assert.equal(two[0].id, two[1].id); assert.equal((await t.db.one('SELECT count(*) n FROM orders WHERE lookup_hash IS NOT NULL'))!.n, 1); await refuses(send({ name: 'Other' }), 'REPLAY_CHANGED')
})
test('R014 customers behind one address keep their order pages, and guessing keys still stops', async () => {
  const w = await t.web('ID', [{ sku: t.w.ID.sku.S01, qty: 1 }]) as Row, at = '9.8.7.6', open = (secret: string) => pub.lookup(t.env, { secret }, at, t.now) as Promise<Row>, number = (await see(w.secret)).number
  for (let i = 0; i < 70; i++) assert.equal((await open(w.secret)).number, number)
  for (let i = 0; i < 60; i++) await refuses(open('guess' + 'x'.repeat(40) + i), 'ORDER')
  await refuses(open('guess' + 'x'.repeat(40)), 'SLOW_DOWN'); assert.equal((await open(w.secret)).number, number, 'the right key still opens its order')
})
