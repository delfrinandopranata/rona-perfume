// What the team has to know about one order stands on that order, for the next shift and for whoever packs it.
import { afterEach, beforeEach, test } from 'node:test'
import assert from 'node:assert/strict'
import { open, refuses } from './rig.ts'
import type { Rig } from './rig.ts'
import { sweep } from '../server/jobs.ts'
import { DAY } from '../server/core.ts'

let t: Rig; beforeEach(async () => { t = await open() }); afterEach(async () => { await t.close() })
type M = 'ID' | 'MY'
const buy = async (m: M) => (await t.web(m, [{ sku: t.w[m].sku.S01!, qty: 1 }], {}, { name: 'Sari', contact: 'sari@example.test', contact_kind: 'email' })).o.id as string
const notes = async (m: M, id: string, who = 'manager') => (await t.view(m, who, 'order', { id })).notes as any[]
const write = (m: M, order: string, note: string, who = 'cashier') => t.do(m, who, 'order.note', { order, words: note })

for (const m of ['ID', 'MY'] as const) test(`R061 ${m}: a note stays with its order and everybody who works on it reads it`, async () => {
  const id = await buy(m), other = await buy(m); assert.deepEqual(await notes(m, id), [])
  await write(m, id, 'Comes on Saturday after five'); t.now += 60000; await write(m, id, 'Bag is in the back room', 'manager')
  const all = await notes(m, id, 'warehouse'); assert.deepEqual(all.map(n => n.text), ['Comes on Saturday after five', 'Bag is in the back room']); assert(all[0].by); assert.deepEqual(all.map(n => n.own), [false, false]); assert.deepEqual(await notes(m, other), [])
  assert.equal((await t.view(m, 'manager', 'dispatch')).orders.find((o: any) => o.id === id).notes, 2)
  // Whoever wrote it takes it away, or whoever leads the store.
  await refuses(t.do(m, 'cashier', 'order.unnote', { id: all[1].id }), 'FORBIDDEN'); await t.do(m, 'cashier', 'order.unnote', { id: all[0].id }); await refuses(t.do(m, 'manager', 'order.unnote', { id: all[0].id }), 'NOTE_GONE'); await write(m, id, 'Third'); await t.do(m, 'manager', 'order.unnote', { id: (await notes(m, id))[1].id }); assert.equal((await notes(m, id)).length, 1)
  assert.equal(JSON.stringify(await t.db.all("SELECT detail,reason FROM audit WHERE op LIKE 'order.%note'")).includes('Saturday'), false, 'the change log does not repeat the words')
})
test('R061 another country and too many notes are refused', async () => {
  const id = await buy('ID'); await refuses(write('MY', id, 'x'), 'ORDER'); await refuses(write('ID', id, 'x', 'buyer'), 'FORBIDDEN'); await refuses(write('ID', id, '   '), 'INPUT'); for (let i = 0; i < 20; i++) await write('ID', id, 'Note ' + i); await refuses(write('ID', id, 'One more'), 'ORDER_NOTES')
})
test('R094 notes go with the personal data of their order', async () => {
  const gone = await buy('ID'), busy = await buy('ID'); for (const id of [gone, busy]) await write('ID', id, 'Call Sari')
  await t.do('ID', 'manager', 'order.cancel', { id: gone, reason: 'Not wanted' }); await t.db.batch([t.db.q("UPDATE orders SET state='held',expires=NULL WHERE id=?", busy), t.db.q("INSERT INTO setting(entity,key,value) VALUES(?,'privacy_days','30')", t.w.ID.entity)])
  const left = async () => (await t.db.all('SELECT order_id FROM order_note')).map(n => n.order_id); await sweep(t.env, t.now); assert.equal((await left()).length, 2); t.now += 31 * DAY; await sweep(t.env, t.now); assert.deepEqual(await left(), [busy])
})
test('R094 an erasure takes the notes on the orders of that person, and leaves the others', async () => {
  const id = await buy('ID'), other = (await t.web('ID', [{ sku: t.w.ID.sku.S01!, qty: 1 }], {}, { name: 'Budi', contact: 'budi@example.test', contact_kind: 'email' })).o.id; for (const o of [id, other]) await write('ID', o, 'Call back')
  await t.do('ID', 'manager', 'order.cancel', { id, reason: 'Not wanted' }); await t.do('ID', 'care', 'customer.erase', { id: (await t.db.one('SELECT customer FROM orders WHERE id=?', id))!.customer, basis: 'Asked' }); assert.deepEqual((await t.db.all('SELECT order_id FROM order_note')).map(n => n.order_id), [other])
})
