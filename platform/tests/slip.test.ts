// The closing slip of a shift: every line adds up to the cash that should have been there.
import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { open, refuses } from './rig.ts'
import { staff } from '../tools/seed.ts'
import type { Rig } from './rig.ts'
import type { Row } from '../server/core.ts'

let t: Rig
before(async () => { t = await open() }); after(async () => { await t.close() })
for (const m of ['ID', 'MY'] as const) test(`${m}: the slip adds up to what the shift was closed against`, async () => {
  const w = t.w[m], sh = await t.do(m, 'cashier', 'shift.open', { till: w.till, float: 500 }), see = (who = 'manager') => t.view(m, who, 'slip', { id: sh.id })
  const a = await t.sale(m, w.sku.S01), q = (await t.view(m, 'cashier', 'price', { lines: JSON.stringify([{ sku: w.sku.S02, qty: 1 }]) })).total, half = Math.floor(q / 2); assert.equal(a.shift, sh.id)
  await t.sale(m, w.sku.S02, 1, { tenders: [{ kind: 'cash', amount: half }, { kind: m === 'ID' ? 'qris' : 'duitnow', amount: q - half, reference: 'SLIP-1234' }] })
  // One bottle comes back, and its price leaves the drawer.
  const line = (await t.db.one('SELECT id,net FROM order_line WHERE order_id=?', a.id))!, paid = (await t.db.one('SELECT id,amount FROM tender WHERE order_id=?', a.id))!, r = await t.do(m, 'manager', 'rma.open', { order: a.id, line: line.id, qty: 1, reason: 'Changed mind', seal: 'sealed' })
  await t.do(m, 'warehouse', 'rma.receive', { id: r.id, lot: (await t.db.one('SELECT lot FROM hold WHERE line=?', line.id))!.lot, location: w.store, seal: 'sealed' })
  const f = await t.dual(m, 'cashier', 'manager', 'refund.request', { order: a.id, tender: paid.id, amount: line.net, rma: r.id, reason: 'Changed mind' }); await t.do(m, 'cashier', 'refund.confirm', { id: f.id, outcome: 'confirmed', shift: sh.id })
  for (const [kind, amount, reason] of [['paid_in', 70, 'More change'], ['paid_out', 30, 'Tape'], ['drop', 100, 'Safe']] as const) await t.do(m, 'cashier', 'shift.cash', { shift: sh.id, kind, amount, reason })
  await refuses(see(), 'SHIFT'); const should = 500 + a.total + half - line.net + 70 - 30 - 100; await t.do(m, 'cashier', 'shift.close', { shift: sh.id, counted: should - 20 })
  const x = await see(), of = (l: Row[], k: string) => l.filter(y => y.kind === k).reduce((n, y) => n + y.amount, 0), inOut = (x.moves as Row[]).reduce((n, y) => n + (y.kind === 'paid_in' ? y.amount : -y.amount), 0)
  assert.equal(x.expected, should); assert.equal(x.float_amount + of(x.took, 'cash') - of(x.back, 'cash') + inOut, x.expected, 'the lines add up'); assert.equal(x.counted, should - 20); assert.equal(x.receipts, 2)
  assert.equal(of(x.took, m === 'ID' ? 'qris' : 'duitnow'), q - half); assert.deepEqual((x.moves as Row[]).map(y => y.reason).sort(), ['More change', 'Safe', 'Tape']); assert.deepEqual(x.later, []); assert(!JSON.stringify(x).includes('SLIP-1234'), 'no payment reference')
  await t.do(m, 'manager', 'shift.approve', { shift: sh.id, reason: 'Counted twice' }); await t.do(m, 'finance', 'shift.adjust', { shift: sh.id, amount: 20, reason: 'Found under the tray' })
  const y = await see('finance'); assert.equal(y.note, 'Counted twice'); assert.equal(y.expected, should, 'a later correction stands apart'); assert.deepEqual(y.later.map((l: Row) => l.amount), [20]); assert.equal(y.moves.length, 3)
  await refuses(see('cashier'), 'FORBIDDEN'); await refuses(t.view(m === 'ID' ? 'MY' : 'ID', 'owner', 'slip', { id: sh.id }), 'SHIFT')
  if (w.second) { w.who.away = await staff(t.env, w.entity, 'id.away', [['manager', w.second]], t.now); await refuses(see('away'), 'SHIFT') }
})
