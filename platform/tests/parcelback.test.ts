// A parcel that the carrier could not hand over and brings back: the goods come in, the parcel is done, and the buyer can be paid back.
import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { iso, open, refuses } from './rig.ts'
import type { Rig } from './rig.ts'
import { DAY } from '../server/core.ts'
import type { Row } from '../server/core.ts'

let t: Rig; const lanes: Record<string, string> = {}
before(async () => {
  t = await open()
  for (const m of ['ID', 'MY'] as const) lanes[m] = await t.approve(m, 'warehouse', 'safety', 'lane', '', { carrier: 'Fictional carrier', service: 'Road', direction: 'outward', mode: 'road', from: 'Here', to: 'There', max_ml: 300, max_units: 10, fee: m === 'ID' ? 15001 : 801, classification: 'Example', contract: 'Example', accepted: true, promise_days: 3, expires: iso(t.now + 90 * DAY) })
})
after(async () => { await t.close() })
type M = 'ID' | 'MY'
/** An order on its way with the carrier. */
async function away(m: M, lines: Row[]) {
  const { o, q } = await t.web(m, lines as any, { fulfil: 'delivery', lane: lanes[m] }, { address: 'Jalan Contoh 1, Kota Contoh 40111', contact: 'guest@example.com', contact_kind: 'email' }); await t.pay(m, o.id, q.total); await t.pick(m, o.id)
  const holds = await t.db.all('SELECT id,line,lot,qty FROM hold WHERE order_id=? ORDER BY qty DESC', o.id), { id } = await t.do(m, 'warehouse', 'parcel.pack', { documents: 'Example form', order: o.id, holds: holds.map(h => h.id), lane: lanes[m] })
  for (const to of ['labelled', 'accepted']) await t.do(m, 'warehouse', 'parcel.update', { id, to, tracking: 'TRACK-1', evidence: 'Seen' }); return { order: o.id as string, parcel: id as string, holds }
}
const fail = (m: M, id: string, to = 'failed') => t.do(m, 'warehouse', 'parcel.update', { id, to, evidence: 'Nobody home' })
const waits = async (m: M, id: string) => ((await t.view(m, 'warehouse', 'dispatch')).parcels as Row[]).some(x => x.id === id), jobs = async (m: M) => ((await t.view(m, 'manager', 'work')).work as Row[]).find(x => x.id === 'parcel')?.n ?? 0

for (const m of ['ID', 'MY'] as const) test(`R064 ${m}: a parcel that comes back is taken in, checked and paid back`, async () => {
  const w = t.w[m], x = await away(m, [{ sku: w.sku.S01, qty: 2 }, { sku: w.sku.S02, qty: 1 }]), before = await jobs(m), two = x.holds[0]!, at = w.store
  const back = (who = 'warehouse', more: Row = {}) => t.do(m, who, 'parcel.back', { id: x.parcel, location: at, seal: 'sealed', evidence: 'Carrier returned it', ...more })
  await refuses(back(), 'PARCEL'); await fail(m, x.parcel); assert.deepEqual([await waits(m, x.parcel), await jobs(m)], [true, before + 1]); await refuses(back('cashier'), 'FORBIDDEN'); await refuses(back('warehouse', { location: 'nowhere' }), 'LOCATION')
  // One unit was asked back before. That request keeps its unit.
  const asked = await t.do(m, 'cashier', 'rma.open', { order: x.order, line: two.line, qty: 1, reason: 'Never came', seal: 'unknown' }), shelf = await t.qty(two.lot, 'available'), held = await t.qty(two.lot, 'quarantine')
  assert.equal((await back()).units, 2); assert.deepEqual([await waits(m, x.parcel), await jobs(m), await t.qty(two.lot, 'quarantine')], [false, before, held + 1])
  await refuses(back(), 'PARCEL'); await refuses(fail(m, x.parcel, 'delivered'), 'TRANSITION'); await refuses(fail(m, x.parcel, 'claim'), 'TRANSITION')
  const rows = await t.db.all("SELECT * FROM rma WHERE order_id=? AND state='received'", x.order), net = (await t.db.one('SELECT sum(net) n FROM order_line WHERE order_id=?', x.order))!.n
  assert.equal(rows.length, 2); assert(rows.every(r => r.disposition === null && r.seal === 'sealed' && r.parcel === x.parcel)); assert.equal(rows.reduce((a, r) => a + r.value, asked.value), net)
  // The usual check puts sealed bottles on the shelf again, and the usual refund pays the buyer.
  for (const r of rows) await t.do(m, 'manager', 'rma.close', { id: r.id, disposition: 'restock', location: at, reason: 'Checked' }); assert.equal(await t.qty(two.lot, 'available'), shelf + 1)
  const tender = (await t.db.one('SELECT id FROM tender WHERE order_id=?', x.order))!.id
  for (const r of rows) { const f = (await t.dual(m, 'care', 'finance', 'refund.request', { order: x.order, tender, amount: r.value, rma: r.id, reason: 'Came back' })) as Row; await t.do(m, 'finance', 'refund.confirm', { id: f.id, outcome: 'confirmed', reference: 'BACK-' + r.id.slice(-5) }) }
  await t.balanced()
})

test('R064 a claimed parcel can come back too, and a lost one cannot', async () => {
  const a = await away('ID', [{ sku: t.w.ID.sku.S01, qty: 1 }]); await fail('ID', a.parcel, 'claim'); assert.equal((await t.do('ID', 'manager', 'parcel.back', { id: a.parcel, location: t.w.ID.store, seal: 'opened', evidence: 'Found' })).units, 1); await refuses(t.do('ID', 'manager', 'parcel.lost', { id: a.parcel, evidence: 'x' }), 'PARCEL')
  const r = (await t.db.one('SELECT id FROM rma WHERE order_id=?', a.order))!.id; await refuses(t.do('ID', 'manager', 'rma.close', { id: r, disposition: 'restock', location: t.w.ID.store, reason: 'x' }), 'OPENED_BOTTLE')
  const b = await away('ID', [{ sku: t.w.ID.sku.S01, qty: 1 }]); await fail('ID', b.parcel, 'claim'); await t.do('ID', 'manager', 'parcel.lost', { id: b.parcel, evidence: 'Lost' }); await refuses(t.do('ID', 'manager', 'parcel.back', { id: b.parcel, location: t.w.ID.store, seal: 'sealed', evidence: 'x' }), 'PARCEL'); await t.balanced()
})

test('R064 a parcel that comes back is not counted among what customers brought back', async () => {
  const day = iso(t.now).slice(0, 10), see = async () => (await t.view('MY', 'manager', 'broughtback', { from: day, to: day })).back as number, was = await see(), x = await away('MY', [{ sku: t.w.MY.sku.S01, qty: 1 }])
  await fail('MY', x.parcel); await t.do('MY', 'warehouse', 'parcel.back', { id: x.parcel, location: t.w.MY.store, seal: 'sealed', evidence: 'Returned' }); assert.equal(await see(), was)
})
