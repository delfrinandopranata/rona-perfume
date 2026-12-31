// Paid orders that stand ready and that nobody collects.
import assert from 'node:assert/strict'
import test from 'node:test'
import { lookup } from '../server/public.ts'
import { localDay } from '../server/core.ts'
import { open, refuses } from './rig.ts'

const DAY = 86400000
for (const m of ['ID', 'MY'] as const) test(`${m}: an order that nobody collects is listed until the customer names a day, and again when that day has passed`, async () => {
  const t = await open()
  try {
    const w = t.w[m], zone = m === 'ID' ? 'Asia/Jakarta' : 'Asia/Kuala_Lumpur', on = (n: number) => localDay(zone, t.now + n * DAY)
    const job = async (who: string) => (await t.view(m, who, 'console')).work.find((x: any) => x.id === 'uncollected'), row = async () => (await t.view(m, 'cashier', 'dispatch')).orders.find((x: any) => x.id === o.id), ask = (day: string, who = 'cashier') => t.do(m, who, 'order.expect', { order: o.id, day })
    const { o, q, secret } = await t.web(m, [{ sku: w.sku.S01, qty: 1 }]); await refuses(ask(on(1)), 'COME_CLOSED')
    await t.pay(m, o.id, q.total); t.now += 4 * DAY; assert.equal(await job('cashier'), undefined, 'an order that is not ready is the work of the store')
    await t.pick(m, o.id); assert.equal((await row()).uncollected, 0); t.now += 3 * DAY; assert.equal(await job('cashier'), undefined, 'three days are no reason to ask')
    t.now += 60000; assert.equal((await row()).uncollected, 1); for (const who of ['cashier', 'manager']) assert.equal((await job(who)).n, 1); assert.equal((await job('manager')).late, 0)
    await refuses(ask(on(-1)), 'COME_DAY'); await refuses(ask(on(20)), 'COME_DAY'); await refuses(ask(on(1), 'finance'), 'FORBIDDEN')
    await ask(on(2)); assert.equal(await job('cashier'), undefined); assert.equal((await row()).uncollected, 0); assert.equal((await lookup(t.env, { secret }, '1', t.now) as any).coming.day, on(2), 'the customer sees the day')
    t.now += 3 * DAY; assert.equal((await job('cashier')).n, 1); assert.equal((await row()).missed, true); t.now += 9 * DAY; assert.equal((await job('cashier')).late, 1)
    await t.do(m, 'manager', 'order.collect', { order: o.id, exception: 'Phone broken' }); assert.equal(await job('cashier'), undefined); await refuses(ask(on(1)), 'COME_CLOSED')
  } finally { await t.close() }
})
