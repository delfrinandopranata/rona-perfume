// Two people act on one record at once. The second action lands between the first one's read and its write.
import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { open, refuses } from './rig.ts'
import type { Rig } from './rig.ts'
import { key } from '../tools/seed.ts'
import { run } from '../server/bus.ts'
import type { Env, Row } from '../server/core.ts'

let t: Rig
before(async () => { t = await open() })
after(async () => { await t.close() })
/** Run a command, letting `other` finish after the command has read and just before it writes. */
async function meanwhile(who: string, op: string, input: Row, other: () => Promise<unknown>) {
  let waiting = true
  const DB = new Proxy(t.env.DB, { get: (db, k) => k === 'batch' ? async (q: D1PreparedStatement[]) => { if (waiting) { waiting = false; await other() } return db.batch(q) } : typeof (db as any)[k] === 'function' ? (db as any)[k].bind(db) : (db as any)[k] })
  return run({ ...t.env, DB } as Env, t.w.ID.who[who], op, input, key(), t.now)
}
const state = async (lot: string) => (await t.db.one('SELECT state FROM lot WHERE id=?', lot))!.state
const quarantined = async (code: string) => (await t.do('ID', 'warehouse', 'lot.receive', { location: t.w.ID.store, sku: t.w.ID.sku[code], code: 'TG-' + key().slice(0, 6), ownership: 'own', unit_cost: 1000, good: 3, damaged: 0 })).id as string
const recall = (lot: string) => t.do('ID', 'safety', 'recall.open', { lot, reason: 'Leak' })

test('R034 a lot recalled in the meantime stays recalled', async () => {
  for (const [who, op] of [['warehouse', 'lot.hold'], ['safety', 'lot.reject']]) { const lot = await quarantined('S01'); await refuses(meanwhile(who, op, { id: lot, reason: 'Check' }, () => recall(lot)), 'LOT_STATE'); assert.equal(await state(lot), 'recalled') }
})

test('R037 a set assembled while its vial is being recalled is recalled too', async () => {
  const w = t.w.ID, kit = (await t.db.one("SELECT DISTINCT kit FROM recipe WHERE entity=?", w.entity))!.kit, vial = (await t.db.one("SELECT l.id FROM stock s JOIN lot l ON l.id=s.lot JOIN recipe r ON r.component=l.sku WHERE r.kit=? AND s.bucket='available' AND s.qty>0 AND l.state='released' AND s.location=? ORDER BY l.id", kit, w.store))!.id
  let made = ''
  await meanwhile('safety', 'recall.open', { lot: vial, reason: 'Leak' }, async () => { made = (await t.do('ID', 'warehouse', 'kit.assemble', { kit, location: w.store, units: 1, code: 'TG-KIT' })).id })
  assert.equal(await state(made), 'recalled')
})

test('R058 a payment matched in the meantime is not deleted', async () => {
  const { o, q } = await t.web('ID', [{ sku: t.w.ID.sku.S02, qty: 1 }]), shot = await t.do('ID', 'cashier', 'tender.record', { order: o.id, kind: 'transfer', amount: q.total, evidence: 'screenshot' })
  await refuses(meanwhile('finance', 'tender.dismiss', { id: shot.id, reason: 'No such payment' }, () => t.do('ID', 'finance', 'tender.match', { id: shot.id, order: o.id, reference: 'BANK-1', reason: 'On the statement' })), 'TENDER')
  assert.equal((await t.db.one('SELECT state FROM tender WHERE id=?', shot.id))!.state, 'confirmed')
})

test('R055 a return received in the meantime is not reported as refused', async () => {
  const w = t.w.ID, s = await t.sale('ID', w.sku.S02), h = (await t.db.one('SELECT * FROM hold WHERE order_id=?', s.id))!, r = await t.do('ID', 'cashier', 'rma.open', { order: s.id, line: h.line, qty: 1, reason: 'Unwanted', seal: 'sealed' })
  await refuses(meanwhile('manager', 'rma.refuse', { id: r.id, reason: 'Late' }, () => t.do('ID', 'warehouse', 'rma.receive', { id: r.id, lot: h.lot, location: w.store, seal: 'sealed' })), 'RETURN')
})

test('R059 returns of one line never add up to more than was paid, and give back all its tax', async () => {
  const w = t.w.ID, s = await t.sale('ID', w.sku.S02, 3), h = (await t.db.one('SELECT * FROM hold WHERE order_id=?', s.id))!
  // An amount that does not divide by three.
  await t.db.batch([t.db.q('UPDATE order_line SET net=100,tax=10 WHERE id=?', h.line)])
  const ask = () => t.do('ID', 'cashier', 'rma.open', { order: s.id, line: h.line, qty: 1, reason: 'Unwanted', seal: 'sealed' }), a = await ask(), b = await ask(), c = await ask()
  await t.do('ID', 'manager', 'rma.refuse', { id: a.id, reason: 'Wrong bottle' }); const d = await ask(); assert.equal(b.value + c.value + d.value, 100)
  const tender = (await t.db.one('SELECT id FROM tender WHERE order_id=?', s.id))!.id, was = await t.account('ID', 'tax_payable'), shift = (await t.view('ID', 'cashier', 'till')).shift.id
  for (const x of [b, c, d]) { await t.do('ID', 'warehouse', 'rma.receive', { id: x.id, lot: h.lot, location: w.store, seal: 'sealed' }); const f = await t.dual('ID', 'cashier', 'manager', 'refund.request', { order: s.id, tender, amount: x.value, rma: x.id, reason: 'Returned' }); await t.do('ID', 'cashier', 'refund.confirm', { id: f.result?.id ?? f.id, outcome: 'confirmed', shift }) }
  assert.equal(await t.account('ID', 'tax_payable') - was, 10)
})

test('every journal balances and no stock is negative', () => t.balanced())
