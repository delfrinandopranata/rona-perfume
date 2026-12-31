// The shelf of one store: what it can sell today, at the price of its own till.
import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { open, refuses } from './rig.ts'
import type { Rig } from './rig.ts'
import type { Row } from '../server/core.ts'
import { DAY, dayIn } from '../server/core.ts'

let t: Rig
before(async () => { t = await open() }); after(async () => { await t.close() })
for (const m of ['ID', 'MY'] as const) test(`${m}: a card for every scent in the store, with the till's price`, async () => {
  const w = t.w[m], see = async (who = 'cashier') => t.view(m, who, 'shelf', { location: w.store }), size = (x: Row, sku: string) => (x.items as Row[]).flatMap(i => i.sizes as Row[]).find(s => s.id === sku)
  const x = await see(), pagi = (x.items as Row[]).find(i => i.id === w.scent.pagi)!; assert.equal(x.store, w.store); assert.equal(pagi.copy.length, 3); assert(pagi.copy[0].opening && pagi.field && pagi.slug); assert.equal(pagi.web, true)
  for (const i of x.items as Row[]) for (const s of i.sizes as Row[]) assert(await t.free(s.id as string) > 0, 'only what the store has')
  // What the page of similar scents needs: how it smells, and a tester that is open in this very store.
  assert(['intensity', 'brightness', 'warmth'].every(k => pagi[k] >= 1 && pagi[k] <= 5) && pagi.family); const open = new Set((await t.db.all("SELECT k.scent FROM tester x JOIN lot l ON l.id=x.lot JOIN sku k ON k.id=l.sku WHERE x.location=? AND x.state='open' AND l.state='released'", w.store)).map(r => r.scent)); for (const i of x.items as Row[]) assert.equal(i.tester, open.has(i.id), i.name)
  // The price is the one the till asks.
  const sh = await t.do(m, 'cashier', 'shift.open', { till: w.till, float: 0 }), ask = async () => (await t.view(m, 'cashier', 'price', { lines: JSON.stringify([{ sku: w.sku.S01, qty: 1 }]) })).total; assert(sh.id); assert.equal(size(x, w.sku.S01!)!.price, await ask())
  await t.do(m, 'finance', 'price.set', { sku: w.sku.S01, amount: m === 'ID' ? 401000 : 12500, location: w.store, channel: 'pos', reason: 'Store price' }); const now = size(await see(), w.sku.S01!)!.price; assert.equal(now, m === 'ID' ? 401000 : 12500); assert.equal(now, await ask())
  await t.do(m, 'marketing', 'scent.publish', { id: w.scent.pagi, state: 'withdrawn', reason: 'Off sale' }); assert(!((await see()).items as Row[]).some(i => i.id === w.scent.pagi), 'a withdrawn scent has no card')
  await refuses(t.view(m, 'cashier', 'shelf', { location: t.w[m === 'ID' ? 'MY' : 'ID'].store }), 'LOCATION'); await refuses(t.view(m, 'warehouse', 'shelf'), 'FORBIDDEN')
})
for (const m of ['ID', 'MY'] as const) test(`${m}: the cards of a day to come, and those whose price is new`, async () => {
  const w = t.w[m], on = (n: number) => dayIn(m, t.now + n * DAY), see = async (day = '', who = 'manager') => t.view(m, who, 'shelf', { location: w.store, ...(day ? { day } : {}) }), size = (x: Row, sku: string) => (x.items as Row[]).flatMap(i => i.sizes as Row[]).find(s => s.id === w.sku[sku])!
  const was = size(await see(), 'S02').price, next = was + (m === 'ID' ? 10000 : 500), starts = t.now + 5 * DAY
  await t.do(m, 'finance', 'price.set', { sku: w.sku.S02, amount: next, location: w.store, channel: 'pos', starts, ends: starts + 2 * DAY, reason: 'Fair' })
  assert.equal(size(await see(), 'S02').price, was); assert.deepEqual([size(await see(on(4)), 'S02').price, size(await see(on(4)), 'S02').changed], [was, false])
  const x = await see(on(5)); assert.equal(x.day, on(5)); assert.deepEqual([size(x, 'S02').price, size(x, 'S02').changed], [next, true], 'a price that starts during the day counts'); assert.equal(size(await see(on(8)), 'S02').price, was, 'and it is over again')
  // A price that began this week is new today, and no longer after a week.
  const at = t.now; t.now = at + 6 * DAY; assert.deepEqual([size(await see(), 'S02').price, size(await see(), 'S02').changed], [next, true]); t.now = at
  await refuses(see(on(5), 'cashier'), 'FORBIDDEN'); assert((await see(on(0), 'cashier')).items.length); await refuses(see(on(-1)), 'INPUT'); await refuses(see(on(90)), 'INPUT'); await refuses(see('soon'), 'INPUT')
})
