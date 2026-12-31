// A wrong name, contact or delivery address is put right by staff, on the record and never in the log.
import test, { afterEach, beforeEach } from 'node:test'
import assert from 'node:assert/strict'
import { iso, open, refuses } from './rig.ts'
import type { Rig } from './rig.ts'
import * as pub from '../server/public.ts'
import { mac, unseal } from '../server/core.ts'
import type { Row } from '../server/core.ts'

let t: Rig; const DAY = 86400000, typo = 'sari@exampel.test', right = 'sari@example.test', home = 'Example lane 9, Jakarta 10000', moved = 'Sample road 21, Jakarta 10110'
beforeEach(async () => { t = await open() }); afterEach(() => t.close())
const me = (secret: string, action: string, x: Row = {}) => pub.profile(t.env, { secret, action, ...x }, t.now) as Promise<Row>
const buy = async (m: 'ID' | 'MY', who: Row = {}) => { const w = await t.web(m, [{ sku: t.w[m].sku.S01!, qty: 1 }], {}, { name: 'Sri', contact: typo, contact_kind: 'email', marketing: true, ...who }), id = (await t.db.one('SELECT customer FROM orders WHERE id=?', w.o.id))!.customer as string; return { ...w, id } }
const check = (m: 'ID' | 'MY', id: string) => t.do(m, 'care', 'customer.verify', { id, evidence: 'Code on the receipt' })
const fix = (m: 'ID' | 'MY', id: string, x: Row, who = 'care') => t.do(m, who, 'customer.correct', { id, evidence: 'Asked in store', ...x })
const lane = () => t.approve('ID', 'warehouse', 'safety', 'lane', 'example-road', { carrier: 'Example', service: 'Road', direction: 'outward', mode: 'road', from: 'Jakarta', to: 'Jakarta', max_ml: 100, max_units: 9, fee: 18000, classification: 'Fictional', contract: 'EXAMPLE', accepted: true, promise_days: 3, expires: iso(t.now + 200 * DAY) })
const send = async (x: Row = {}) => t.web('ID', [{ sku: t.w.ID.sku.S01!, qty: 1 }], { fulfil: 'delivery', lane: await lane() }, { name: 'Sri', contact: right, contact_kind: 'email', address: home, ...x })
const said = async (words: string[]) => { for (const table of ['audit', 'idem', 'orders', 'customer']) { const all = JSON.stringify(await t.db.all(`SELECT * FROM ${table}`)); for (const w of words) assert(!all.includes(w), `${table} holds ${w}`) } }

for (const m of ['ID', 'MY'] as const) test(`[R093] ${m}: a mistyped contact and name are corrected once the identity was checked, and nothing private is logged`, async () => {
  const a = await buy(m); await refuses(fix(m, a.id, { contact: right, contact_kind: 'email' }), 'NOT_CHECKED'); await check(m, a.id)
  await refuses(fix(m, a.id, {}), 'INPUT'); await refuses(fix(m, a.id, { contact: right }), 'CONTACT'); await refuses(fix(m, a.id, { contact: 'sari', contact_kind: 'email' }), 'CONTACT'); await refuses(fix(m, a.id, { name: 'Sari' }, 'marketing'), 'FORBIDDEN')
  await fix(m, a.id, { name: 'Sari', contact: ' Sari@example.test ', contact_kind: 'email' })
  const c = (await t.db.one('SELECT * FROM customer WHERE id=?', a.id))!; assert.equal(c.name, 'Sari'); assert.equal(await unseal(t.env, 'contact', c.contact_enc), 'Sari@example.test'); assert.equal(c.contact_hash, await mac(t.env, 'contact', t.w[m].entity + right), 'the same contact given in the shop has the same mark')
  assert.equal((await me(a.secret, 'view')).consents.find((x: Row) => x.purpose === 'marketing').state, 'granted', 'the customer allowed news by email, and it is still email'); await said([right, 'Sari@example.test'])
  assert.equal((await t.view(m, 'care', 'customers', { q: 'Sari' })).items[0].id, a.id)
})
test('[R093] another kind of contact starts without permissions, and its reminders stop', async () => {
  const a = await buy('ID'); await check('ID', a.id); await me(a.secret, 'consent', { purpose: 'journal', channel: 'none', grant: true }); await me(a.secret, 'consent', { purpose: 'reminder', channel: 'email', grant: true }); await me(a.secret, 'save', { slug: 'pagi', note: 'Bright', remind_days: 30 })
  await fix('ID', a.id, { contact: '+62 812 0000 0000', contact_kind: 'whatsapp' }); const p = await me(a.secret, 'view'), of = (purpose: string) => p.consents.filter((x: Row) => x.purpose === purpose).map((x: Row) => [x.channel, x.state])
  assert.equal(p.contact_kind, 'whatsapp'); assert.deepEqual(of('marketing'), [['email', 'withdrawn']]); assert.deepEqual(of('reminder'), [['email', 'withdrawn']]); assert.deepEqual(of('journal'), [['none', 'granted']]); assert.equal(p.saved[0].remind_at, null); assert.equal(p.saved[0].note, 'Bright')
})
test('[R093] a contact that asked to be left alone stays so on a corrected profile', async () => {
  const gone = await buy('ID', { contact: right }); await check('ID', gone.id); await t.do('ID', 'care', 'customer.erase', { id: gone.id, basis: 'Request' })
  const a = await buy('ID'); await check('ID', a.id); await fix('ID', a.id, { contact: right, contact_kind: 'email' }); assert.equal((await t.view('ID', 'care', 'customer', { id: a.id })).suppressed, 1)
  await refuses(fix('ID', gone.id, { name: 'Back' }), 'CUSTOMER'); await refuses(fix('MY', a.id, { name: 'Other country' }), 'CUSTOMER')
})
test('[R099] the delivery address of an open order is corrected until the parcel is packed', async () => {
  const w = await send(), move = (x: Row = {}, who = 'care') => t.do('ID', who, 'order.readdress', { order: w.o.id, address: moved, reason: 'Customer moved', ...x }); await refuses(move({}, 'warehouse'), 'FORBIDDEN'); await refuses(t.do('MY', 'care', 'order.readdress', { order: w.o.id, address: moved, reason: 'x' }), 'ORDER')
  await move(); assert.deepEqual(await pub.deliveryAddress(t.env, t.w.ID.entity, w.o.id), { address: moved, name: 'Sri' }); await move({ name: 'Sari' }, 'manager'); assert.equal((await pub.deliveryAddress(t.env, t.w.ID.entity, w.o.id)).name, 'Sari'); await said([moved, 'Sample road'])
  await t.pay('ID', w.o.id, w.q.total); await t.pick('ID', w.o.id); const holds = (await t.db.all('SELECT id FROM hold WHERE order_id=?', w.o.id)).map(h => h.id), lane = (await t.db.one("SELECT id FROM doc WHERE kind='lane' AND entity=?", t.w.ID.entity))!.id
  const p = await t.do('ID', 'warehouse', 'parcel.pack', { documents: 'Example form', order: w.o.id, holds, lane }); await refuses(move(), 'PARCEL_PACKED')
  await t.do('ID', 'warehouse', 'parcel.update', { id: p.id, to: 'cancelled', evidence: 'New address' }); await move()
})
test('[R099] an order that is collected has no address to correct', async () => { const w = await buy('ID'); await refuses(t.do('ID', 'care', 'order.readdress', { order: w.o.id, address: moved, reason: 'x' }), 'ORDER_STATE') })
test('[R096] an erasure waits for a delivery that is on hold too, because it still needs its address', async () => {
  const w = await send(), id = (await t.db.one('SELECT customer FROM orders WHERE id=?', w.o.id))!.customer; await t.db.batch([t.db.q("UPDATE orders SET state='held' WHERE id=?", w.o.id)])
  await refuses(t.do('ID', 'care', 'customer.erase', { id, basis: 'Request' }), 'DELIVERY_OPEN'); await t.do('ID', 'care', 'order.readdress', { order: w.o.id, address: moved, reason: 'Moved' })
})
for (const m of ['ID', 'MY'] as const) test(`[R099] ${m}: a customer corrects the address with the order key until the parcel is packed, and nobody else can`, async () => {
  const way = await t.approve(m, 'warehouse', 'safety', 'lane', 'own-road', { carrier: 'Example', service: 'Road', direction: 'outward', mode: 'road', from: 'Store', to: 'Example town', max_ml: 100, max_units: 9, fee: 1800, classification: 'Fictional', contract: 'EXAMPLE', accepted: true, promise_days: 3, expires: iso(t.now + 200 * DAY) })
  const w = await t.web(m, [{ sku: t.w[m].sku.S01!, qty: 1 }], { fulfil: 'delivery', lane: way }, { name: 'Sri', contact: right, contact_kind: 'email', address: home }), move = (x: Row = {}, ip = '1.2.3.4') => pub.readdress(t.env, { secret: w.secret, address: moved, ...x }, ip, t.now), seen = async () => await pub.lookup(t.env, { secret: w.secret }, '1', t.now) as Row, staff = () => t.view(m, 'warehouse', 'order', { id: w.o.id })
  assert.equal((await seen()).movable, true); assert.equal((await staff()).address_moved, null)
  await refuses(move({ secret: 'x'.repeat(50) }, '9'), 'ORDER'); await refuses(move({ address: 'short' }), 'INPUT'); assert.deepEqual(await pub.deliveryAddress(t.env, t.w[m].entity, w.o.id), { address: home, name: 'Sri' })
  assert.deepEqual(await move(), { saved: true }); assert.deepEqual(await pub.deliveryAddress(t.env, t.w[m].entity, w.o.id), { address: moved, name: 'Sri' }); assert.equal((await staff()).address_moved, t.now)
  await move({ name: 'Sari' }); assert.equal((await pub.deliveryAddress(t.env, t.w[m].entity, w.o.id)).name, 'Sari'); await said([moved, 'Sample road', 'Sari']); assert(!JSON.stringify(await seen()).includes('Sample road'))
  assert.equal((await t.db.one("SELECT count(*) n FROM audit WHERE op='order.readdress' AND person='customer' AND object=?", w.o.id))!.n, 2)
  await t.pay(m, w.o.id, w.q.total); await t.pick(m, w.o.id); const holds = (await t.db.all('SELECT id FROM hold WHERE order_id=?', w.o.id)).map(h => h.id), p = await t.do(m, 'warehouse', 'parcel.pack', { documents: 'Example form', order: w.o.id, holds, lane: way })
  assert.equal((await seen()).movable, false); await refuses(move({ address: home }), 'ADDRESS_CLOSED'); assert.equal((await pub.deliveryAddress(t.env, t.w[m].entity, w.o.id)).address, moved)
  await t.do(m, 'warehouse', 'parcel.update', { id: p.id, to: 'cancelled', evidence: 'New address' }); assert.equal((await seen()).movable, true); await move({ address: home })
  for (let i = 0; i < 10; i++) await move({}, '5.5.5.5'); await refuses(move({}, '5.5.5.5'), 'SLOW_DOWN')
})
test('[R099] an order that is collected, cancelled or a gift with its own address question takes no address from the buyer', async () => {
  const a = await buy('ID'), move = (secret: string) => pub.readdress(t.env, { secret, address: moved }, '1', t.now); assert.equal((await pub.lookup(t.env, { secret: a.secret }, '1', t.now) as Row).movable, false); await refuses(move(a.secret), 'ADDRESS_CLOSED')
  const g = await send({ address: undefined, gift: { wrap: true, ask_address: true } }); assert.equal((await pub.lookup(t.env, { secret: g.secret }, '1', t.now) as Row).movable, false); await refuses(move(g.secret), 'ADDRESS_CLOSED')
  const o = await send(); await pub.cancel(t.env, { secret: o.secret }, t.now); await refuses(move(o.secret), 'ADDRESS_CLOSED')
})
for (const m of ['ID', 'MY'] as const) test(`${m}: a customer changes the gift card, or makes the order a gift, until it is prepared`, async () => {
  const buyIt = (x: Row = {}) => t.web(m, [{ sku: t.w[m].sku.S01!, qty: 1 }], {}, { name: 'Sri', contact: right, contact_kind: 'email', ...x }), w = await buyIt({ gift: { wrap: true, message: 'Selamt', recipient: 'Aina' } }), put = (x: Row, secret = w.secret, ip = '1.2.3.5') => pub.card(t.env, { secret, wrap: true, ...x }, ip, t.now), seen = async (secret = w.secret) => await pub.lookup(t.env, { secret }, '1', t.now) as Row, staff = async (id = w.o.id) => { const o = await t.view(m, 'warehouse', 'order', { id }); return [o.gift.wrap, o.gift.message, o.gift.recipient, o.card_changed] }, log = async () => (await t.db.one("SELECT count(*) n FROM audit WHERE op='order.card' AND person='customer' AND object=?", w.o.id))!.n
  let x = await seen(); assert.deepEqual([x.gift, x.cardable], [{ wrap: true, message: 'Selamt', recipient: 'Aina' }, true]); assert.equal((await staff())[3], null)
  await put({ message: 'Selamt', recipient: 'Aina' }); assert.equal((await staff())[3], null, 'the same words change nothing'); await put({ message: ' Selamat ', recipient: 'Aina' }); assert.deepEqual(await staff(), [true, 'Selamat', 'Aina', t.now]); assert.equal(await log(), 1); assert(!JSON.stringify(await t.db.all('SELECT * FROM audit')).includes('Selamat'))
  await refuses(put({ message: 'x'.repeat(161) }), 'INPUT'); await refuses(put({ wrap: 'yes' }), 'INPUT'); await refuses(put({}, 'x'.repeat(50)), 'ORDER')
  await put({ wrap: false }); assert.equal((await seen()).gift, null, 'no gift any more'); assert.equal((await staff())[0], false)
  // An order that was no gift becomes one, and what else is kept with it stays.
  const plain = await buyIt(), kept = async () => { const { wrap, message, recipient, carded, ...rest } = JSON.parse((await t.db.one('SELECT gift FROM orders WHERE id=?', plain.o.id))!.gift); return rest }, before = await kept(); await put({ message: 'Hai' }, plain.secret); assert.deepEqual((await seen(plain.secret)).gift, { wrap: true, message: 'Hai', recipient: '' }); assert.deepEqual(await kept(), before)
  await t.pay(m, plain.o.id, plain.q.total); await t.pick(m, plain.o.id); x = await seen(plain.secret); assert.equal(x.cardable, false); await refuses(put({ message: 'Late' }, plain.secret), 'CARD_CLOSED'); assert.equal((await seen(plain.secret)).gift.message, 'Hai')
  await pub.cancel(t.env, { secret: w.secret }, t.now); assert.equal((await seen()).cardable, false); await refuses(put({ message: 'Late' }), 'CARD_CLOSED')
})
