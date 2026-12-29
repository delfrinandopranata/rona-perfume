// Which products customers bring back, as a share of what was sold in the same days.
import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { open, refuses } from './rig.ts'
import type { Rig } from './rig.ts'

let t: Rig
before(async () => { t = await open() }); after(async () => { await t.close() })
for (const m of ['ID', 'MY'] as const) test(`${m}: units brought back stand beside the units sold`, async () => {
  const w = t.w[m], see = (q = {}) => t.view(m, 'owner', 'broughtback', q), sold = async (sku: string, qty: number) => { const o = await t.sale(m, w.sku[sku]!, qty); return { id: o.id as string, line: (await t.view(m, 'manager', 'order', { id: o.id })).lines[0].id as string } }
  const ask = (o: { id: string; line: string }, seal: string) => t.do(m, 'manager', 'rma.open', { order: o.id, line: o.line, qty: 1, reason: 'Unwanted', seal }), take = async (r: { id: string }, sku: string, seal: string) => t.do(m, 'warehouse', 'rma.receive', { id: r.id, lot: w.lot[sku], location: w.store, seal })
  const a = await sold('S01', 3), b = await sold('S02', 2); assert.deepEqual((({ units, back, items }) => ({ units, back, items }))(await see()), { units: 5, back: 0, items: [] })
  const asked = await ask(a, 'opened'); assert.equal((await see()).back, 0, 'a request is not a return yet')
  await take(asked as { id: string }, 'S01', 'opened'); await take(await ask(a, 'sealed') as { id: string }, 'S01', 'sealed'); const lost = await ask(b, 'sealed'); await take(lost as { id: string }, 'S02', 'sealed')
  const x = await see(); assert.deepEqual([x.units, x.back, x.items.map((k: Record<string, unknown>) => [k.id, k.units, k.back, k.opened])], [5, 3, [[w.sku.S01, 3, 2, 1], [w.sku.S02, 2, 1, 0]]]); assert(x.items[0].name && x.items[0].field)
  await t.db.batch([t.db.q("UPDATE rma SET state='closed',disposition='lost' WHERE id=?", lost.id)]); assert.deepEqual([(await see()).back, (await see()).items.length], [2, 1], 'a lost parcel was never with the customer')
  assert.equal((await see({ from: '2020-01-01', to: '2020-01-31' })).units, 0); await refuses(t.view(m, 'cashier', 'broughtback'), 'FORBIDDEN'); assert.equal((await t.view(m, 'manager', 'broughtback')).back, 2)
})
