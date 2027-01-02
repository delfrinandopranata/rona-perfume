// The buyer cancels on the marketplace while the goods are already in a parcel. The store takes them out before the courier comes.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { disagree, screens } from './days.ts'
import { refuses } from './rig.ts'
import { fresh, load, t } from './channel-rig.ts'
import type { Row } from '../server/core.ts'

const row = (order: string, n: number, rev = 1, status = 'new') => `lazada-id,alpha,${order},${n},I2,1,389000,IDR,,,,${rev},${status},`
const placed = async (ext: string) => (await t.db.one('SELECT * FROM orders WHERE id=(SELECT order_id FROM ext_line WHERE ext_order=? LIMIT 1)', ext))!
const holds = (order: string) => t.db.all("SELECT * FROM hold WHERE order_id=? AND state='picked'", order)
async function packed(ext: string, lines: number) { await load('ID', 'lazada-id', Array.from({ length: lines }, (_, i) => row(ext, i + 1))); const o = await placed(ext); await t.pick('ID', o.id); return { order: o.id as string, parcel: (await t.do('ID', 'warehouse', 'parcel.pack', { order: o.id, holds: (await holds(o.id)).map(h => h.id) })).id as string } }
const job = async (who = 'warehouse') => { const x = ((await t.view('ID', who, 'work')).work as Row[]).find(x => x.id === 'parcel'); return x ? [x.n, x.late] : null }
const listed = async (id: string) => ((await t.view('ID', 'warehouse', 'dispatch')).parcels as Row[]).find(p => p.id === id)
const move = (id: string, to: string) => t.do('ID', 'warehouse', 'parcel.update', { id, to, tracking: 'T1', evidence: 'Seen' })

test('a packed parcel whose order is cancelled is work at once, and it cannot go out', async () => {
  await fresh(); const a = await packed('C1', 1), b = await packed('C2', 1); await move(b.parcel, 'labelled'); assert.equal(await job(), null); assert.equal((await listed(a.parcel))!.undo, 0)
  await load('ID', 'lazada-id', [row('C1', 1, 2, 'cancelled'), row('C2', 1, 2, 'cancelled')]); assert.deepEqual(await job(), [2, 2]); assert.deepEqual(await job('manager'), [2, 2]); assert.deepEqual([(await listed(a.parcel))!.undo, (await listed(b.parcel))!.undo], [1, 1]); assert.deepEqual(await screens(t, 'ID'), [])
  await refuses(move(a.parcel, 'labelled'), 'SOURCE_CANCELLED'); await refuses(move(a.parcel, 'label_unknown'), 'SOURCE_CANCELLED'); await refuses(move(b.parcel, 'accepted'), 'SOURCE_CANCELLED')
  const o = await t.view('ID', 'warehouse', 'order', { id: a.order }); assert.equal(o.parcels[0].undo, 1)
  await move(a.parcel, 'cancelled'); await move(b.parcel, 'cancelled'); assert.equal(await job(), null); assert.equal(await listed(a.parcel), undefined); assert.deepEqual(await disagree(t, 'ID'), [])
})
test('when only one item is cancelled the parcel is opened, and the rest is packed again and sent', async () => {
  await fresh(); const { order, parcel } = await packed('C3', 2); await move(parcel, 'labelled'); await load('ID', 'lazada-id', [row('C3', 2, 2, 'cancelled')])
  assert.deepEqual(await job(), [1, 1]); /* The courier would take the cancelled bottle too. */ await refuses(move(parcel, 'accepted'), 'SOURCE_CANCELLED'); await move(parcel, 'cancelled')
  const left = await holds(order); assert.deepEqual(left.map(h => [h.qty, h.parcel]), [[1, null]]); const again = (await t.do('ID', 'warehouse', 'parcel.pack', { order, holds: left.map(h => h.id) })).id; assert.equal((await listed(again))!.undo, 0); await move(again, 'labelled'); await move(again, 'accepted')
  assert.equal((await placed('C3')).state, 'done'); assert.deepEqual(await disagree(t, 'ID'), [])
})
test('a parcel that the courier already has is left alone', async () => {
  await fresh(); const { parcel } = await packed('C4', 1); await move(parcel, 'labelled'); await move(parcel, 'accepted'); await load('ID', 'lazada-id', [row('C4', 1, 2, 'cancelled')]); assert.equal(await job(), null); assert.equal((await listed(parcel))!.undo, 0); await move(parcel, 'delivered')
})
