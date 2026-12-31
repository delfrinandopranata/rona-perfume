// A customer says that they have sent the money. The store hears of it, and nothing counts as paid.
import test, { afterEach, beforeEach } from 'node:test'
import assert from 'node:assert/strict'
import { open, refuses } from './rig.ts'
import type { Rig } from './rig.ts'
import * as pub from '../server/public.ts'
import { sent } from '../server/sent.ts'
import type { Row } from '../server/core.ts'

let t: Rig; const HOUR = 3600000
beforeEach(async () => { t = await open() }); afterEach(() => t.close())
for (const [m, kind, foreign] of [['ID', 'qris', 'duitnow'], ['MY', 'duitnow', 'qris']] as const) test(`${m}: the store sees which orders customers say they paid, and they stay unpaid until the money is seen`, async () => {
  const w = await t.web(m, [{ sku: t.w[m].sku.S01!, qty: 1 }]), tell = (x: Row = {}, secret = w.secret) => sent(t.env, { secret, ...x }, '1.2.3.6', t.now), seen = () => pub.lookup(t.env, { secret: w.secret }, '1', t.now) as Promise<Row>, said = async (who = 'finance') => (await t.view(m, who, 'tenders')).said as Row[], job = async (who = 'finance') => (await t.view(m, who, 'work')).work.find((x: Row) => x.id === 'sent') as Row | undefined, log = async () => (await t.db.one("SELECT count(*) n FROM audit WHERE op='order.sent' AND person='customer' AND object=?", w.o.id))!.n
  assert.equal((await seen()).sent, null); assert.deepEqual(await said(), []); assert.equal(await job(), undefined)
  await refuses(tell({ kind: foreign }), 'INPUT'); await refuses(tell({ kind: 'cash' }), 'INPUT'); await refuses(tell({ kind }, 'x'.repeat(50)), 'ORDER')
  const until = (await seen()).expires; await tell({ kind }); await tell({ kind }); assert.equal(await log(), 1, 'the same word twice is one')
  const now = await seen(); assert.deepEqual(now.sent, { at: t.now, kind }); assert.equal(now.pay, 'unpaid'); assert.equal(now.expires, until, 'the stock is not kept longer')
  assert.deepEqual((await said()).map(r => [r.id, r.due, r.kind, r.at, r.expires]), [[w.o.id, w.q.total, kind, t.now, until]]); assert.equal((await said('manager')).length, 1); assert.deepEqual((await t.view(m, 'warehouse', 'order', { id: w.o.id })).sent, { at: t.now, kind })
  assert.deepEqual([(await job())!.n, (await job())!.late], [1, 0]); assert.equal((await job('manager'))!.n, 1); assert.equal(await job('warehouse'), undefined)
  await refuses(pub.cancel(t.env, { secret: w.secret }, t.now), 'ASK_STORE'); assert.deepEqual((await t.view(m === 'ID' ? 'MY' : 'ID', 'finance', 'tenders')).said, [], 'the other country sees nothing')
  // A slip of the finger is taken back.
  await tell(); assert.equal((await seen()).sent, null); assert.deepEqual(await said(), []); assert.equal(await log(), 2); await tell({ kind: 'transfer' }); assert.equal((await said())[0]!.kind, 'transfer')
  await t.pay(m, w.o.id, w.q.total); assert.equal((await seen()).pay, 'paid'); assert.equal((await seen()).sent, null); assert.deepEqual(await said(), []); assert.equal(await job(), undefined); await refuses(tell({ kind }), 'SENT_CLOSED')
})
test('whoever is too late reads why, in every language', async () => { const { copy } = await import('../web/src/shop/copy.ts'); assert.equal(new Set((copy as Record<string, string[]>).e_SENT_CLOSED).size, 3) })
test('an order about to lose its stock comes first, and one that lost it is no longer asked about', async () => {
  const one = () => t.web('ID', [{ sku: t.w.ID.sku.S01!, qty: 1 }]), a = await one(); t.now += 3 * HOUR; const b = await one()
  for (const w of [b, a]) await sent(t.env, { secret: w.secret, kind: 'transfer' }, '1.2.3.6', t.now); const list = async () => ((await t.view('ID', 'finance', 'tenders')).said as Row[]).map(r => r.id); assert.deepEqual(await list(), [a.o.id, b.o.id])
  t.now += 18 * HOUR; const job = (await t.view('ID', 'finance', 'work')).work.find((x: Row) => x.id === 'sent'); assert.deepEqual([job.n, job.late], [2, 1])
  t.now += 4 * HOUR; await refuses(sent(t.env, { secret: a.secret }, '1.2.3.6', t.now), 'SENT_CLOSED'); await pub.cancel(t.env, { secret: (await one()).secret }, t.now)
})
