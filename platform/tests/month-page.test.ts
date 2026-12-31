// One month on one page agrees with the profit page, the books and the orders.
import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { open, refuses } from './rig.ts'
import type { Rig } from './rig.ts'
import type { Row } from '../server/core.ts'
import { shift, standing } from '../server/month-page.ts'

let t: Rig
before(async () => { t = await open() }); after(async () => { await t.close() })
const sum = (rows: Row[], k: string) => rows.reduce((a, r) => a + r[k], 0)
test('months before and after, and what stood in the accounts', () => {
  assert.deepEqual([shift('2027-01', -1), shift('2026-12', 1), shift('2026-03', -12), shift('2026-05', 0)], ['2026-12', '2027-01', '2025-03', '2026-05'])
  assert.deepEqual(standing([['bank', 50], ['safe', 5], ['cash', 3], ['bank_fee', 99], ['inventory', 70], ['receivable:trade:x', 4], ['clearing:qris', 6], ['payable:supplier', -30], ['tax_payable', -8], ['revenue', -500]].map(([account, n]) => ({ account: account as string, n: n as number }))), { money: 58, stock: 70, ours: 10, theirs: 30 })
})
for (const m of ['ID', 'MY'] as const) test(`${m}: a month beside the one before`, async () => {
  const w = t.w[m], see = (ym = '', who = 'finance') => t.view(m, who, 'monthpage', { ym }) as Promise<Row>, set = (sql: string, ...a: unknown[]) => t.db.batch([t.db.q(sql, ...a)]); await t.sale(m, w.sku.P01!, 2)
  // The month that runs agrees with the profit page, and stands alone.
  const p = await t.view(m, 'finance', 'profit', {}) as Row, now = p.now as string, x = await see(now), mine = (p.months as Row[]).find(r => r.ym === now)!; assert.equal(x.state, 'now'); assert.deepEqual([x.was, x.year, x.books.length, x.fell], [null, null, 1, []])
  for (const k of ['sales', 'goods', 'gross', 'fees', 'running', 'result']) assert.equal(x.books[0][k], mine[k], k); assert.ok(x.books[0].orders > 0 && x.books[0].units >= 2)
  for (const list of ['channels']) assert.equal(sum(x[list], 'sales'), x.sold); assert.ok(x.best.some((r: Row) => r.id === w.sku.P01 && r.units >= 2 && r.name && r.was === null)); assert.equal(x.end.stock, (await t.db.one("SELECT sum(amount) n FROM running WHERE entity=? AND kind='ledger' AND key='inventory'", w.entity))!.n)
  // Made-up entries of earlier months. A month without any entry in between still counts.
  const entry = (ym: string, key: string, n: number) => set("INSERT INTO running(entity,kind,key,period,n,amount) VALUES(?,'ledger',?,?,1,?) ON CONFLICT DO UPDATE SET amount=amount+excluded.amount", w.entity, key, ym, n), last = shift(now, -1), old = shift(now, -13); const had = (await see(last)).books[0]
  await entry(last, 'revenue', -9000); await entry(last, 'cogs', 4000); await entry(last, 'expense:rent', 1000); await entry(last, 'bank', 4000); await entry(old, 'revenue', -700); await entry(old, 'bank', 700)
  const y = await see(); assert.equal(y.ym, last, 'the last whole month opens by itself'); assert.equal(y.state, 'open'); assert.deepEqual([y.was, y.year], [shift(last, -1), old]); assert.deepEqual(y.books.map((b: Row) => b.ym), [last, shift(last, -1), old]); assert.equal(y.books[0].sales, (had.sales ?? 0) * +(had.ym === last) + 9000); assert.equal(y.books[0].result - had.result * +(had.ym === last), 4000); assert.equal(y.books[2].sales, 700); assert.ok(y.months.includes(old) && !y.months.includes(shift(old, -1)))
  assert.equal((await see(now)).end.money - x.end.money, 4700, 'what stood at the end carries all months before')
  // Goods sold last month and not in the one after are among those that fell: an order moved back shows it.
  const later = shift(last, -1), o = await t.db.one("SELECT id FROM orders WHERE entity=? AND origin='pos' AND day LIKE ? ORDER BY at DESC LIMIT 1", w.entity, now + '%'); await t.db.batch([t.db.q('UPDATE orders SET day=? WHERE id=?', later + '-28', o!.id)])
  const z = await see(last); assert.ok(z.fell.length > 0); assert.ok(z.fell.every((r: Row) => r.sales < r.was && r.name)); assert.equal(z.books[1].orders, y.books[1].orders + 1); assert.equal(sum(z.places, 'was'), sum(z.channels.filter((r: Row) => r.id !== 'trade'), 'was'))
  // An address with another month shows the last whole one instead of nothing.
  for (const bad of ['2199-01', 'x', '2026-13']) assert.equal((await see(bad)).ym, last)
  assert.equal((await see(last, 'owner')).ym, last); for (const who of ['manager', 'buyer', 'cashier', 'marketing']) await refuses(see(last, who), 'FORBIDDEN')
})
