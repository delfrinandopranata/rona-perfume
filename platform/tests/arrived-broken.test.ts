// Goods sent from one place to another: units that arrive broken are written down as they come in, and never go on sale.
import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { open, refuses } from './rig.ts'
import type { Rig } from './rig.ts'

let t: Rig
before(async () => { t = await open() }); after(async () => { await t.close() })
for (const m of ['ID', 'MY'] as const) test(`R034 ${m}: broken units of a transfer are set aside, and only the missing ones are looked for`, async () => {
  const w = t.w[m], lot = w.lot.S01!, at = async () => Object.fromEntries(await Promise.all(['available', 'damaged', 'exception', 'transit', 'recall', 'quarantine'].map(async b => [b, (await t.db.one('SELECT qty FROM stock WHERE lot=? AND location=? AND bucket=?', lot, w.warehouse, b))?.qty ?? 0]))), none = await at(), worth = await t.account(m, 'inventory')
  const send = (qty: number) => t.do(m, 'warehouse', 'transfer.send', { lot, from: w.store, to: w.warehouse, qty }), take = (id: string, received: number, damaged?: number) => t.do(m, 'warehouse', 'transfer.receive', { id, received, ...(damaged === undefined ? {} : { damaged }) })
  const a = await send(5); await refuses(take(a.id, 3, 4), 'QUANTITY'); assert.equal((await take(a.id, 4, 2)).short, 1); assert.deepEqual(await at(), { ...none, available: none.available! + 2, damaged: none.damaged! + 2, exception: none.exception! + 1 })
  // All of them came, and some are broken: nothing is missing, so the transfer is done.
  const b = await send(3); assert.equal((await take(b.id, 3, 3)).short, 0); assert.equal((await t.db.one('SELECT state FROM transfer WHERE id=?', b.id))!.state, 'received'); assert.equal((await at()).damaged, none.damaged! + 5)
  const c = await send(1); await take(c.id, 1); assert.equal((await at()).available, none.available! + 3); assert.equal(await t.account(m, 'inventory'), worth, 'the value stays until they are written off'); await t.balanced()
  // A lot that is recalled on the way: every unit goes to the recall, broken or not.
  const d = await send(2); await t.do(m, 'safety', 'recall.open', { lot, reason: 'Example' }); const was = (await at()).recall!; await take(d.id, 2, 1); assert.equal((await at()).recall, was + 2)
})
