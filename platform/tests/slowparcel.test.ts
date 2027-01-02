// A packed parcel that nobody gives to the courier, and one that the courier never delivers. Both used to wait without a word.
import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { iso, open } from './rig.ts'
import type { Rig } from './rig.ts'
import { DAY } from '../server/core.ts'
import type { Row } from '../server/core.ts'

let t: Rig; const lanes: Record<string, string> = {}
before(async () => {
  t = await open()
  for (const m of ['ID', 'MY'] as const) lanes[m] = await t.approve(m, 'warehouse', 'safety', 'lane', '', { carrier: 'Fictional carrier', service: 'Road', direction: 'outward', mode: 'road', from: 'Here', to: 'There', max_ml: 300, max_units: 10, fee: m === 'ID' ? 15001 : 801, classification: 'Example', contract: 'Example', accepted: true, promise_days: 3, expires: iso(t.now + 90 * DAY) })
})
after(async () => { await t.close() })
for (const m of ['ID', 'MY'] as const) test(`${m}: a parcel that stands still is work for the store that packed it`, async () => {
  const start = t.now, pack = async () => {
    const { o, q } = await t.web(m, [{ sku: t.w[m].sku.S01, qty: 1 }], { fulfil: 'delivery', lane: lanes[m] }, { address: 'Jalan Contoh 1, Kota Contoh 40111', contact: 'guest@example.com', contact_kind: 'email' }); await t.pay(m, o.id, q.total); await t.pick(m, o.id)
    return (await t.do(m, 'warehouse', 'parcel.pack', { documents: 'Example form', order: o.id, holds: (await t.db.all('SELECT id FROM hold WHERE order_id=?', o.id)).map(h => h.id), lane: lanes[m] })).id as string
  }
  const job = async (who = 'warehouse') => { const x = ((await t.view(m, who, 'work')).work as Row[]).find(x => x.id === 'parcel'); return x ? [x.n, x.late, x.since] : null }, list = async () => (await t.view(m, 'warehouse', 'dispatch')).parcels as Row[], slow = async (id: string) => (await list()).find(p => p.id === id)!.slow
  const at = async (days: number, f: () => Promise<void>) => { const was = t.now; t.now = start + days * DAY; try { await f() } finally { t.now = was } }, go = (id: string, to: string) => t.do(m, 'warehouse', 'parcel.update', { id, to, tracking: 'TRACK-' + id.slice(-4), evidence: 'Seen' })
  const a = await pack(); assert.equal(await job(), null, 'just packed'); assert.equal(await slow(a), 0)
  await at(1, async () => { assert.deepEqual(await job(), [1, 0, start]); assert.equal(await slow(a), 1); assert.equal(await job('finance'), null) }); await at(2, async () => assert.deepEqual(await job(), [1, 1, start], 'late after two days'))
  // A label starts the count again, because somebody worked on it.
  t.now = start + DAY / 2; await go(a, 'labelled'); t.now = start; await at(1, async () => assert.equal(await job(), null)); await at(1.5, async () => assert.deepEqual(await job(), [1, 0, start + DAY / 2]))
  await go(a, 'accepted'); await at(9, async () => { assert.equal(await job(), null, 'on its way'); assert.equal(await slow(a), 0) })
  await at(10, async () => assert.deepEqual(await job(), [1, 0, start])); await at(14, async () => assert.deepEqual(await job(), [1, 1, start]))
  // It comes before those that were only just given to the courier.
  const b = await pack(); await go(b, 'labelled'); t.now = start + 9 * DAY; await go(b, 'accepted'); t.now = start; await at(10, async () => assert.deepEqual((await list()).map(p => p.id), [a, b]))
  await go(a, 'delivered'); await at(10, async () => assert.equal(await job(), null))
})
test('a parcel that stopped for good asks for nothing', async () => {
  const p = (await t.db.one("SELECT id FROM parcel WHERE entity=? AND state='accepted'", t.w.ID.entity))!; await t.do('ID', 'warehouse', 'parcel.update', { id: p.id, to: 'claim', evidence: 'Gone' }); await t.do('ID', 'manager', 'parcel.lost', { id: p.id, evidence: 'Paid out' })
  const was = t.now; t.now += 40 * DAY; try { assert.equal(((await t.view('ID', 'warehouse', 'work')).work as Row[]).find(x => x.id === 'parcel'), undefined) } finally { t.now = was }
})
