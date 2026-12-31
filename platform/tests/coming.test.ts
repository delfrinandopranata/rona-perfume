// The day on which a customer will collect a paid order: who may say it, which days there are, and what the store reads.
import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { open, refuses } from './rig.ts'
import { DAY, localDay } from '../server/core.ts'
import { come } from '../server/coming.ts'
import { cancel, lookup } from '../server/public.ts'
import type { Rig } from './rig.ts'
import type { Row } from '../server/core.ts'

let t: Rig
before(async () => { t = await open() }); after(async () => { await t.close() })
const plus = (day: string, n: number) => new Date(Date.parse(day) + n * DAY).toISOString().slice(0, 10)
for (const m of ['ID', 'MY'] as const) test(`${m}: a customer says when they will collect a paid order`, async () => {
  const w = t.w[m], tz = m === 'ID' ? 'Asia/Jakarta' : 'Asia/Kuala_Lumpur', today = localDay(tz, t.now), o = await t.web(m, [{ sku: w.sku.S01!, qty: 1 }]), see = async () => (await lookup(t.env, { secret: o.secret }, '1', t.now) as Row).coming, say = (day?: string, secret = o.secret) => come(t.env, { secret, ...(day ? { day } : {}) }, '1.2.3.4', t.now)
  const staff = async () => { const list = (await t.view(m, 'warehouse', 'dispatch')).orders.find((x: Row) => x.id === o.o.id), one = await t.view(m, 'cashier', 'order', { id: o.o.id }); assert.equal(list.coming, one.coming); assert.equal(list.tz, undefined); return list }
  // Nobody plans a visit for an order that is not paid.
  assert.equal(await see(), undefined); await refuses(say(today), 'COME_CLOSED'); await t.pay(m, o.o.id, o.q.total)
  const first = o.q.promise as string; let now = await see(); assert.equal(now.day, null); assert.equal(now.days.length, 14); assert.equal(now.days[0].day, first, 'not before it is ready'); assert.equal(now.days[0].open, null, 'no hours that nobody gave')
  await refuses(say('2026-02-31'), 'INPUT'); await refuses(say(plus(first, -1)), 'COME_DAY'); await refuses(say(plus(first, 14)), 'COME_DAY'); await refuses(say(first, 'x'.repeat(48)), 'ORDER')
  await t.pick(m, o.o.id); assert.equal((await see()).days[0].day, today); await say(plus(today, 3)); assert.equal((await see()).day, plus(today, 3)); assert.deepEqual([(await staff()).coming, (await staff()).missed], [plus(today, 3), false])
  // The store closes on that day after all, so it is no longer offered and the page says so.
  const hours = (op: string, input: Row) => t.do(m, 'manager', 'hours.' + op, { location: w.store, ...input }); await hours('week', { week: Array(7).fill('10:00-22:00') }); assert.deepEqual((await see()).days.at(-1).open, ['10:00', '22:00'])
  await hours('day', { day: plus(today, 3), shut: true }); now = await see(); assert.equal(now.shut, true); assert(!now.days.some((d: Row) => d.day === plus(today, 3))); await refuses(say(plus(today, 3)), 'COME_DAY')
  // Today counts until the store closes.
  const at = t.now; t.now = Date.parse(today + 'T21:59:00' + (m === 'ID' ? '+07:00' : '+08:00')); assert.equal((await see()).days[0].day, today); t.now += 60000; assert.equal((await see()).days[0].day, plus(today, 1)); await refuses(say(today), 'COME_DAY'); t.now = at
  // They do not come. The store sees it, and the customer can choose again or take it back.
  await say(plus(today, 1)); t.now += 2 * DAY; assert.equal((await staff()).missed, true); assert.equal((await see()).day, null); await say(); assert.equal((await staff()).coming, null); assert.equal((await staff()).missed, false); t.now = at
  assert.equal((await t.db.one("SELECT count(*) n FROM audit WHERE op='order.come' AND person='customer' AND object=?", o.o.id))!.n, 3)
  await say(plus(today, 1)); await t.do(m, 'cashier', 'order.collect', { code: (await lookup(t.env, { secret: o.secret }, '1', t.now) as Row).pickup }); assert.equal(await see(), undefined); await refuses(say(plus(today, 2)), 'COME_CLOSED')
})
test('an order that was cancelled is not collected', async () => { const o = await t.web('ID', [{ sku: t.w.ID.sku.S01!, qty: 1 }]); await cancel(t.env, { secret: o.secret }, t.now); await refuses(come(t.env, { secret: o.secret, day: localDay('Asia/Jakarta', t.now) }, '1', t.now), 'COME_CLOSED') })
test('a customer who is refused reads why', async () => {
  const { copy } = await import('../web/src/shop/copy.ts'), { readFileSync } = await import('node:fs'), codes = new Set([...readFileSync(new URL('../server/coming.ts', import.meta.url), 'utf8').matchAll(/'(COME_[A-Z]+)'/g)].map(x => x[1]))
  assert.equal(codes.size, 2); for (const c of codes) assert.equal((copy as Record<string, unknown[]>)['e_' + c]?.length, 3, c)
})
