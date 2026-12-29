// The shelf of one store: what it can sell today, at the price of its own till.
import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { open, refuses } from './rig.ts'
import type { Rig } from './rig.ts'
import type { Row } from '../server/core.ts'

let t: Rig
before(async () => { t = await open() }); after(async () => { await t.close() })
for (const m of ['ID', 'MY'] as const) test(`${m}: a card for every scent in the store, with the till's price`, async () => {
  const w = t.w[m], see = async (who = 'cashier') => t.view(m, who, 'shelf', { location: w.store }), size = (x: Row, sku: string) => (x.items as Row[]).flatMap(i => i.sizes as Row[]).find(s => s.id === sku)
  const x = await see(), pagi = (x.items as Row[]).find(i => i.id === w.scent.pagi)!; assert.equal(x.store, w.store); assert.equal(pagi.copy.length, 3); assert(pagi.copy[0].opening && pagi.field && pagi.slug); assert.equal(pagi.web, true)
  for (const i of x.items as Row[]) for (const s of i.sizes as Row[]) assert(await t.free(s.id as string) > 0, 'only what the store has')
  // The price is the one the till asks.
  const sh = await t.do(m, 'cashier', 'shift.open', { till: w.till, float: 0 }), ask = async () => (await t.view(m, 'cashier', 'price', { lines: JSON.stringify([{ sku: w.sku.S01, qty: 1 }]) })).total; assert(sh.id); assert.equal(size(x, w.sku.S01!)!.price, await ask())
  await t.do(m, 'finance', 'price.set', { sku: w.sku.S01, amount: m === 'ID' ? 401000 : 12500, location: w.store, channel: 'pos', reason: 'Store price' }); const now = size(await see(), w.sku.S01!)!.price; assert.equal(now, m === 'ID' ? 401000 : 12500); assert.equal(now, await ask())
  await t.do(m, 'marketing', 'scent.publish', { id: w.scent.pagi, state: 'withdrawn', reason: 'Off sale' }); assert(!((await see()).items as Row[]).some(i => i.id === w.scent.pagi), 'a withdrawn scent has no card')
  await refuses(t.view(m, 'cashier', 'shelf', { location: t.w[m === 'ID' ? 'MY' : 'ID'].store }), 'LOCATION'); await refuses(t.view(m, 'warehouse', 'shelf'), 'FORBIDDEN')
})
