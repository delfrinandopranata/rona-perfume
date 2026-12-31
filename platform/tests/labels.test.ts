// A personal label from the order to the bottle, and what a purchase order may ask of a supplier.
import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { open, refuses } from './rig.ts'
import type { Rig } from './rig.ts'
import type { Row } from '../server/core.ts'

let t: Rig
before(async () => { t = await open() }); after(async () => { await t.balanced(); await t.close() })
const markets = ['ID', 'MY'] as const, data = (order: string) => ({ order, label: 'For Sari', covers_warning: false, customer_ok: true, reprints: 0, waste: 0 })
const make = async (m: 'ID' | 'MY', order: string) => (await t.do(m, 'adviser', 'doc.save', { kind: 'personal', subject: order, data: data(order) })).id as string
const move = (m: 'ID' | 'MY', who: string, id: string, to: string) => t.do(m, who, 'doc.move', { id, rev: 1, to, reason: 'Checked' })
const job = async (m: 'ID' | 'MY', who: string) => ((await t.view(m, who, 'console')).work as Row[]).find(x => x.id === 'label')

for (const m of markets) test(`R104 ${m}: whoever packs an order sees its personal label, and the store is told when one can be printed`, async () => {
  const w = t.w[m], { o } = await t.web(m, [{ sku: w.sku.S01, qty: 1 }]), read = async (who = 'warehouse') => (await t.view(m, who, 'order', { id: o.id })).labels as Row[], packing = async () => ((await t.view(m, 'manager', 'dispatch')).orders as Row[]).find(x => x.id === o.id)!.label
  assert.deepEqual(await read(), []); assert.equal(await packing(), null)
  const id = await make(m, o.id); assert.deepEqual((await read()).map(l => [l.id, l.label, l.state]), [[id, 'For Sari', 'draft']]); assert.equal(await packing(), 'waiting'); assert.equal((await job(m, 'adviser'))!.n, 1, 'a draft holds its order, so somebody has to finish it')
  await move(m, 'adviser', id, 'review'); assert.equal(await job(m, 'adviser'), undefined, 'the check is another job'); await move(m, 'manager', id, 'approved'); assert.equal((await job(m, 'adviser'))!.n, 1); assert.equal((await job(m, 'manager'))!.n, 1); assert.equal(await job(m, 'warehouse'), undefined)
  assert.equal(((await t.view(m, 'adviser', 'docs', { kind: 'personal' })).items as Row[]).find(r => r.id === id)!.named.order, (await t.view(m, 'adviser', 'order', { id: o.id })).number)
  await move(m, 'adviser', id, 'printed'); assert.equal(await packing(), 'ready'); assert.equal(await job(m, 'adviser'), undefined)
})

for (const m of markets) test(`R104 ${m}: a label nobody wants any more can be put away, and a cancelled order asks for none`, async () => {
  const w = t.w[m], { o } = await t.web(m, [{ sku: w.sku.S01, qty: 1 }]), id = await make(m, o.id); await move(m, 'adviser', id, 'review'); await move(m, 'manager', id, 'approved'); await move(m, 'adviser', id, 'retired')
  assert.equal(await job(m, 'adviser'), undefined); assert.deepEqual((await t.view(m, 'manager', 'order', { id: o.id })).labels, []); await refuses(move(m, 'adviser', id, 'printed'), 'TRANSITION')
  const next = await make(m, o.id); await move(m, 'adviser', next, 'review'); await move(m, 'manager', next, 'approved'); assert.equal((await job(m, 'adviser'))!.n, 1); await t.do(m, 'manager', 'order.cancel', { id: o.id, reason: 'Customer asked' }); assert.equal(await job(m, 'adviser'), undefined)
})

for (const m of markets) test(`R104 ${m}: an order waits for its personal label, until that is printed or put away`, async () => {
  const w = t.w[m], ready = async () => { const { o, q } = await t.web(m, [{ sku: w.sku.S01, qty: 1 }]); await t.pay(m, o.id, q.total); await t.pick(m, o.id); return o.id as string }, hand = (order: string) => t.do(m, 'manager', 'order.collect', { order, exception: 'Known' })
  const one = await ready(), id = await make(m, one); await refuses(hand(one), 'LABEL_WAITING'); await move(m, 'adviser', id, 'review'); await move(m, 'manager', id, 'approved'); await refuses(hand(one), 'LABEL_WAITING'); await move(m, 'adviser', id, 'printed'); await hand(one)
  const two = await ready(), no = await make(m, two); await refuses(hand(two), 'LABEL_WAITING'); await move(m, 'adviser', no, 'retired'); await hand(two)
  // A parcel is held up in the same way. The label of another order does not matter.
  const three = await ready(), last = await make(m, three), holds = (await t.db.all('SELECT id FROM hold WHERE order_id=?', three)).map(h => h.id), pack = () => t.do(m, 'warehouse', 'parcel.pack', { order: three, holds }); await t.db.batch([t.db.q("UPDATE orders SET fulfil='marketplace' WHERE id=?", three)])
  await refuses(pack(), 'LABEL_WAITING'); assert.equal((await t.db.one('SELECT count(*) n FROM parcel WHERE order_id=?', three))!.n, 0); await move(m, 'adviser', last, 'retired'); await pack()
})

for (const m of markets) test(`R104 ${m}: a label is late once its order is picked, and nobody is sent to pack an order that waits for it`, async () => {
  const w = t.w[m], { o, q } = await t.web(m, [{ sku: w.sku.S01, qty: 1 }]), pack = async () => ((await t.view(m, 'warehouse', 'work')).work as Row[]).find(x => x.id === 'pack')?.n ?? 0, none = await pack(), id = await make(m, o.id); await t.pay(m, o.id, q.total)
  assert.deepEqual([(await job(m, 'adviser'))!.n, (await job(m, 'adviser'))!.late], [1, 0]); await t.pick(m, o.id); await t.db.batch([t.db.q("UPDATE orders SET fulfil='marketplace' WHERE id=?", o.id)]); assert.equal((await job(m, 'adviser'))!.late, 1); assert.equal(await pack(), none)
  for (const [who, to] of [['adviser', 'review'], ['manager', 'approved'], ['adviser', 'printed']] as const) { await move(m, who, id, to); assert.equal(await pack(), to === 'printed' ? none + 1 : none, to) } assert.equal(await job(m, 'adviser'), undefined)
})

test('R026 a brand is ordered only from a supplier approved for it, also when one company sells several brands', async () => {
  const w = t.w.ID, ember = w.doc['supplier.ember'], veil = w.doc['supplier.veil'], line = (sku: string, ordered = 5) => ({ sku, ordered, unit_cost: 1000 }), save = (supplier: string, lines: Row[], more: object = {}) => t.do('ID', 'buyer', 'po.save', { supplier, lines, ...more })
  await refuses(save(ember, [line(w.sku.P01), line(w.sku.P02)]), 'SUPPLIER_HOUSE'); await save(ember, [line(w.sku.P01), line(w.sku.S01)])
  // An order from before keeps its line, but gets no more of it.
  const po = (await save(ember, [line(w.sku.P01)])).id; await t.db.batch([t.db.q("INSERT INTO po_line(po,sku,ordered,unit_cost,min_units,schedule) VALUES(?,?,5,1000,1,'[]')", po, w.sku.P02)])
  await refuses(save(ember, [line(w.sku.P01), line(w.sku.P02, 6)], { id: po, rev: 1, reason: 'More' }), 'SUPPLIER_HOUSE'); await save(ember, [line(w.sku.P01), line(w.sku.P02, 4)], { id: po, rev: 1, reason: 'Less' })
  // The same company, approved for the other brand too.
  const name = JSON.parse((await t.db.one('SELECT data FROM doc WHERE id=?', ember))!.data).legal_name; await t.db.batch([t.db.q("UPDATE doc SET data=json_set(data,'$.legal_name',?) WHERE id=?", name, veil)]); await save(ember, [line(w.sku.P01), line(w.sku.P02)])
  await t.db.batch([t.db.q("UPDATE doc SET state='suspended' WHERE id=?", veil)]); await refuses(save(ember, [line(w.sku.P02)]), 'SUPPLIER_HOUSE')
})
