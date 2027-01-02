// A marketplace order that was sent in part, and whose rest the buyer cancels, is over.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { disagree } from './days.ts'
import { refuses } from './rig.ts'
import { fresh, load, t } from './channel-rig.ts'
import type { Row } from '../server/core.ts'

const row = (order: string, n: number, units: number, rev = 1, status = 'new') => `lazada-id,alpha,${order},${n},I2,${units},389000,IDR,,,,${rev},${status},`
const placed = async (ext: string) => (await t.db.one("SELECT * FROM orders WHERE id=(SELECT order_id FROM ext_line WHERE ext_order=? LIMIT 1)", ext))!
/** Sends `units` of line `n` with the carrier. The rest of the order stays reserved. */
async function send(ext: string, n: number, units: number) {
  const o = await placed(ext), line = (await t.db.one('SELECT line FROM ext_line WHERE ext_order=? AND ext_line=?', ext, String(n)))!.line, h = (await t.db.one("SELECT * FROM hold WHERE line=? AND state='held'", line))!
  if (h.qty > units) await t.db.batch([t.db.q('UPDATE hold SET qty=? WHERE id=?', units, h.id), t.db.q("INSERT INTO hold(id,entity,order_id,line,lot,location,qty,state,parcel) VALUES(?,?,?,?,?,?,?,'held',NULL)", h.id + 'b', h.entity, h.order_id, h.line, h.lot, h.location, h.qty - units)])
  await t.pick('ID', o.id); const p = await t.do('ID', 'warehouse', 'parcel.pack', { order: o.id, holds: [h.id] })
  await t.do('ID', 'warehouse', 'parcel.update', { id: p.id, to: 'labelled', evidence: 'Label printed' }); await t.do('ID', 'warehouse', 'parcel.update', { id: p.id, to: 'accepted', tracking: 'T' + ext, evidence: 'Carrier scan' })
  return o.id as string
}

test('an order is done once one item was sent and the other is cancelled', async () => {
  await fresh(); await load('ID', 'lazada-id', [row('P1', 1, 1), row('P1', 2, 1)]); const id = await send('P1', 1, 1); assert.equal((await placed('P1')).state, 'open')
  assert.deepEqual((await load('ID', 'lazada-id', [row('P1', 2, 1, 2, 'cancelled')])).outcomes, { cancelled: 1 })
  assert.equal((await placed('P1')).state, 'done'); assert.equal(await t.qty(t.w.ID.lot.S01, 'reserved'), 0)
  assert(!(await t.view('ID', 'warehouse', 'dispatch')).orders.some((o: Row) => o.id === id)); assert.deepEqual(await disagree(t, 'ID'), [])
})
test('so is one whose only line was sent in part', async () => {
  await fresh(); await load('ID', 'lazada-id', [row('P2', 1, 3)]); await send('P2', 1, 1); await load('ID', 'lazada-id', [row('P2', 1, 3, 2, 'cancelled')])
  assert.equal((await placed('P2')).state, 'done'); assert.equal(await t.qty(t.w.ID.lot.S01, 'reserved'), 0); assert.deepEqual(await disagree(t, 'ID'), [])
})
test('an order that still has something to send stays open, and one that never left is cancelled', async () => {
  await fresh(); await load('ID', 'lazada-id', [row('P3', 1, 1), row('P3', 2, 1), row('P3', 3, 1), row('P4', 1, 1)]); await send('P3', 1, 1)
  await load('ID', 'lazada-id', [row('P3', 2, 1, 2, 'cancelled'), row('P4', 1, 1, 2, 'cancelled')]); assert.equal((await placed('P3')).state, 'open'); assert.equal((await placed('P4')).state, 'cancelled')
  const off = () => t.do('ID', 'channels', 'connection.mode', { id: t.w.ID.conn['lazada-id'], to: 'disabled', reason: 'Shop closes' }); await refuses(off(), 'OPEN_OBLIGATIONS')
  // The last item goes too. Nothing holds the shop open any more.
  await load('ID', 'lazada-id', [row('P3', 3, 1, 2, 'cancelled')]); assert.equal((await placed('P3')).state, 'done'); await off(); assert.deepEqual(await disagree(t, 'ID'), [])
})
