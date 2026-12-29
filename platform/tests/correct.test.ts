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
