// A customer brings goods back to another store than the one that sold them.
import { assert, check, hire, refusal } from '../lib/platform.ts'
import type { Rig, Row } from '../lib/platform.ts'

type M = 'ID' | 'MY'
for (const m of ['ID', 'MY'] as M[]) check('R089.1', `${m}: goods returned to another store wait in its quarantine, and the money stays with the store that sold them`, async (r: Rig) => {
  const w = r.w[m], bought = r.w[m].sku.S02, one = async (sql: string, ...a: unknown[]) => (await r.db.one(sql, ...a))!
  const second = w.second ?? (await r.do(m, 'owner', 'location.save', { name: 'Second store', kind: 'store', tz: m === 'ID' ? 'Asia/Makassar' : 'Asia/Kuala_Lumpur' })).id as string
  await hire(r, m, 'here', [['cashier', second]]); await hire(r, m, 'boss', [['manager', second]]); await hire(r, m, 'home', [['manager', w.store]])
  const x = await r.web(m, [{ sku: bought, qty: 1 }]); await r.pay(m, x.o.id, x.q.total); await r.pick(m, x.o.id); await r.do(m, 'manager', 'order.collect', { order: x.o.id, exception: 'Phone broken' })
  const line = await one('SELECT * FROM order_line WHERE order_id=?', x.o.id), lot = (await one('SELECT lot FROM hold WHERE order_id=?', x.o.id)).lot as string, units = async (at: string, bucket: string) => (await one('SELECT COALESCE(sum(qty),0) n FROM stock WHERE lot=? AND location=? AND bucket=?', lot, at, bucket)).n as number
  const all = async () => (await one('SELECT sum(qty) n FROM stock WHERE lot=?', lot)).n, total = await all(), before = { home: await units(w.store, 'quarantine'), sellable: await units(second, 'available'), here: await units(second, 'quarantine') }
  const a = await r.do(m, 'here', 'rma.open', { order: x.o.id, line: line.id, qty: 1, reason: 'Unwanted', seal: 'sealed' }); assert.equal(await refusal(r.do(m, 'here', 'rma.receive', { id: a.id, lot, location: w.store, seal: 'sealed' })), 'LOCATION'); await r.do(m, 'here', 'rma.receive', { id: a.id, lot, location: second, seal: 'sealed' })
  assert.deepEqual({ home: await units(w.store, 'quarantine'), sellable: await units(second, 'available'), here: await units(second, 'quarantine') }, { ...before, here: before.here + 1 }); assert.equal(await all(), total, 'no unit appears or vanishes')
  assert.equal((await one("SELECT count(*) n FROM refund WHERE order_id=?", x.o.id)).n, 0, 'taking goods in pays nothing out')
  const tender = await one("SELECT id FROM tender WHERE order_id=?", x.o.id), pay = { order: x.o.id, tender: tender.id, amount: line.net, rma: a.id, reason: 'Returned goods' }; for (const who of ['here', 'boss']) assert.equal(await refusal(r.do(m, who, 'refund.request', pay)), 'LOCATION', who + ' asks for the refund')
  const ask = await r.do(m, 'home', 'refund.request', pay); w.who.boss.stepUp = r.now + 300000; assert.equal(await refusal(r.do(m, 'boss', 'approval.decide', { id: ask.pending, accept: true, reason: 'Fine' })), 'LOCATION', 'the other store approves'); await r.do(m, 'controller', 'approval.decide', { id: ask.pending, accept: true, reason: 'Checked' }); assert.equal((await one('SELECT sum(amount) n FROM refund WHERE order_id=?', x.o.id)).n, line.net)
  assert.equal(await refusal(r.do(m, 'home', 'rma.close', { id: a.id, disposition: 'dispose', location: w.store, reason: 'Damaged' })), 'RETURN_LOCATION')
  await r.do(m, 'boss', 'rma.close', { id: a.id, disposition: 'restock', location: second, reason: 'Sealed' }); assert.equal(await units(second, 'available'), before.sellable + 1); assert.equal(await units(second, 'quarantine'), before.here); await r.balanced()
})
for (const m of ['ID', 'MY'] as M[]) check('R089.1', `${m}: the store that holds returned goods sees them waiting, whoever sold them`, async (r: Rig) => {
  const w = r.w[m], second = w.second ?? (await r.do(m, 'owner', 'location.save', { name: 'Second store', kind: 'store', tz: 'Asia/Kuala_Lumpur' })).id as string; await hire(r, m, 'here', [['cashier', second]]); await hire(r, m, 'boss', [['manager', second]])
  const s = await r.sale(m, w.sku.S02), h = (await r.db.one('SELECT line,lot FROM hold WHERE order_id=?', s.id))!, a = await r.do(m, 'here', 'rma.open', { order: s.id, line: h.line, qty: 1, reason: 'Unwanted', seal: 'sealed' }); await r.do(m, 'here', 'rma.receive', { id: a.id, lot: h.lot, location: second, seal: 'sealed' })
  const list = (await r.view(m, 'boss', 'returns')).items.some((y: Row) => y.id === a.id), start = (await r.view(m, 'boss', 'work')).work.find((y: Row) => y.id === 'inspect')?.n ?? 0; assert.deepEqual({ list, start }, { list: true, start: 1 })
})
