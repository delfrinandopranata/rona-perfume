// What a store notes about its own trade: products that customers asked for in vain, and the month's target.
import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { open, refuses } from './rig.ts'
import type { Rig } from './rig.ts'
import { DAY } from '../server/core.ts'
import type { Row } from '../server/core.ts'
import { sweep } from '../server/jobs.ts'

let t: Rig
before(async () => { t = await open() }); after(async () => { await t.close() })
type M = 'ID' | 'MY'
const markets: M[] = ['ID', 'MY'], shiftOf = async (m: M) => ((await t.view(m, 'cashier', 'till')).shift ?? await t.do(m, 'cashier', 'shift.open', { till: t.w[m].till, float: 0 })).id as string
const line = async (m: M, sku: string) => ((await t.view(m, 'buyer', 'reorder')).items as Row[]).find(x => x.sku === sku && x.location === t.w[m].store)

for (const m of markets) test(`${m}: a product asked for in vain is counted beside what to buy`, async () => {
  const w = t.w[m], shift = await shiftOf(m), sku = w.sku.S01, free = (await line(m, sku))!.free as number, was = (await line(m, sku))!.suggest
  await refuses(t.do(m, 'cashier', 'wanted.add', { shift, sku, qty: Math.max(1, Math.min(99, free)) }), 'IN_STOCK')
  const a = await t.do(m, 'cashier', 'wanted.add', { shift, sku, qty: free + 2 }); assert.equal(a.units, 2, 'only what was missing counts')
  const row = (await line(m, sku))!; assert.equal(row.asked, 2); assert.equal(row.suggest, was, 'asking changes no advice')
  const b = await t.do(m, 'cashier', 'wanted.add', { shift, sku, qty: free + 1 }); assert.equal((await line(m, sku))!.asked, 3)
  await refuses(t.do(m, 'manager', 'wanted.drop', { id: b.id }), 'WANTED'); await t.do(m, 'cashier', 'wanted.drop', { id: b.id }); assert.equal((await line(m, sku))!.asked, 2)
  await refuses(t.do(m, 'cashier', 'wanted.add', { shift, sku: t.w[m === 'ID' ? 'MY' : 'ID'].sku.S01, qty: 99 }), 'SKU')
  assert.deepEqual(Object.keys((await t.db.one('SELECT * FROM wanted WHERE id=?', a.id))!).sort(), ['at', 'entity', 'id', 'location', 'qty', 'shift', 'sku'], 'nothing says who asked')
})
test('a short line names the other stores that hold the rest, and not how much', async () => {
  // Goods move between stores here, so this test has a company of its own.
  const all = t; t = await open(); try {
  const w = t.w.ID, move = async (from: string, to: string, held = false) => { const x = await t.do('ID', 'warehouse', 'transfer.send', { lot: w.lot.S02, from, to, qty: 5 }); if (!held) await t.do('ID', 'warehouse', 'transfer.receive', { id: x.id, received: 5 }); return x.id }; await shiftOf('ID'); const ask = async (qty: number, m: M = 'ID') => ((await t.view(m, 'cashier', 'price', { lines: JSON.stringify([{ sku: t.w[m].sku.S02, qty }]) })).lines as Row[])[0]!
  assert.deepEqual((await ask(99)).near, [], 'the other store is empty')
  await t.do('ID', 'owner', 'location.source', { store: w.second, warehouse: w.warehouse }); await move(w.store, w.warehouse); assert.deepEqual((await ask((await ask(1)).free + 1)).near, [], 'a warehouse is no place to send a customer')
  const id = await move(w.warehouse, w.second!, true); assert.deepEqual((await ask((await ask(1)).free + 1)).near, [], 'goods on the way are not there yet'); await t.do('ID', 'warehouse', 'transfer.receive', { id, received: 5 })
  const free = (await ask(1)).free as number; assert.deepEqual((await ask(free)).near, [], 'nothing is said while there is enough here'); assert.deepEqual((await ask(free + 5)).near, ['Seminyak']); assert.deepEqual((await ask(free + 6)).near, [], 'one more than it holds')
  await t.db.batch([t.db.q("UPDATE location SET state='closed' WHERE id=?", w.second!)]); assert.deepEqual((await ask(free + 5)).near, [], 'a closed store sends nobody away in vain')
  await shiftOf('MY'); assert.deepEqual((await ask(99, 'MY')).near, [], 'no store of the other country')
  } finally { await t.close(); t = all }
})
test('a set asked for in vain counts for its parts', async () => {
  const w = t.w.ID, shift = await shiftOf('ID'), parts = await t.db.all('SELECT component,units FROM recipe WHERE entity=? AND kit=?', w.entity, w.sku.D01), was = await Promise.all(parts.map(async p => (await line('ID', p.component))?.asked ?? 0)), a = await t.do('ID', 'cashier', 'wanted.add', { shift, sku: w.sku.D01, qty: 99 })
  for (const [i, p] of parts.entries()) assert.equal((await line('ID', p.component))!.asked, was[i] + a.units * p.units)
})
test('an old request leaves the list after four weeks and the database after sixty days', async () => {
  // The night's work also ends sessions, so this test has a company of its own.
  const all = t; t = await open(); try {
  const w = t.w.MY, shift = await shiftOf('MY'), a = await t.do('MY', 'cashier', 'wanted.add', { shift, sku: w.sku.S02, qty: 99 }), at = t.now, asked = (await line('MY', w.sku.S02))!.asked; assert.equal(asked, a.units)
  t.now = at + 29 * DAY; assert.equal((await line('MY', w.sku.S02))?.asked ?? 0, 0); assert(await t.db.one('SELECT 1 FROM wanted WHERE id=?', a.id))
  const quarter = 900000, once = Math.floor((at + 62 * DAY) / DAY) * DAY + 76 * quarter; await sweep(t.env, once); assert.equal(await t.db.one('SELECT 1 FROM wanted WHERE id=?', a.id), null)
  } finally { await t.close(); t = all }
})
for (const m of markets) test(`${m}: a store's target stands beside what it sold`, async () => {
  const w = t.w[m], mine = async (who = 'owner', ym?: string) => (await t.view(m, who, 'goals', ym ? { ym } : {})) as Row, of = (x: Row) => (x.items as Row[]).find(l => l.id === w.store)!
  const start = await mine(); assert.equal(start.ym, '2026-12'); assert.equal(start.days, 31); assert.equal(start.left, 22, 'the tenth is still a day to sell on'); assert.equal(of(start).goal, null)
  await t.do(m, 'manager', 'goal.set', { location: w.store, ym: '2026-12', amount: 5000000 }); await t.sale(m, w.sku.S02)
  const now = of(await mine()), rep = (await t.view(m, 'owner', 'report', { from: '2026-12-01', to: '2026-12-31' })).lines as Row[]; assert.equal(now.goal, 5000000); assert(now.sales > of(start).sales); assert(rep.length)
  const all = ((await mine()).items as Row[]).reduce((a, l) => a + l.sales, 0); assert.equal(all, rep.filter(l => l.channel !== 'trade').reduce((a, l) => a + l.sales, 0), 'the stores add up to the report')
  await refuses(t.do(m, 'manager', 'goal.set', { location: w.store, ym: '2026-11', amount: 1 }), 'GOAL_PAST'); await refuses(t.do(m, 'manager', 'goal.set', { location: w.store, ym: '2026-13', amount: 1 }), 'INPUT'); await refuses(t.do(m, 'owner', 'goal.set', { location: w.warehouse, ym: '2026-12', amount: 1 }), 'GOAL_STORE')
  const next = await mine('owner', '2027-02'); assert.equal(next.left, 28); assert.equal(of(next).goal, null); const old = await mine('owner', '2026-11'); assert.equal(old.left, 0); assert.equal(old.open, false)
  await t.do(m, 'owner', 'goal.set', { location: w.store, ym: '2026-12', amount: 0 }); assert.equal(of(await mine()).goal, null)
})
test('a manager of one store sees and sets only that store', async () => {
  const x = (await t.view('ID', 'manager', 'goals')).items as Row[], places = t.w.ID.who.manager.grants.filter((g: Row) => g.role === 'manager').map((g: Row) => g.location)
  if (!places.includes('*')) { assert(x.every(l => places.includes(l.id))); await refuses(t.do('ID', 'manager', 'goal.set', { location: t.w.ID.second!, ym: '2026-12', amount: 1 }), 'LOCATION') }
  await refuses(t.view('ID', 'cashier', 'goals'), 'FORBIDDEN')
})
