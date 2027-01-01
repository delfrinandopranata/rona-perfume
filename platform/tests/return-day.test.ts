// A customer who can't bring a return back in time gets a later day. The order page shows the same day.
import test, { afterEach, beforeEach } from 'node:test'
import assert from 'node:assert/strict'
import { open, refuses } from './rig.ts'
import type { Rig } from './rig.ts'
import * as pub from '../server/public.ts'
import { localDay } from '../server/core.ts'
import type { Row } from '../server/core.ts'

let t: Rig; beforeEach(async () => { t = await open() }); afterEach(() => t.close())
type M = 'ID' | 'MY'
const DAY = 86400000, tz = { ID: 'Asia/Jakarta', MY: 'Asia/Kuala_Lumpur' }, see = (secret: string) => pub.lookup(t.env, { secret }, '1.2.3.4', t.now) as Promise<Row>, on = (m: M, n: number) => localDay(tz[m], t.now + n * DAY)
const asks = async (m: M) => { const w = await t.web(m, [{ sku: t.w[m].sku.S01!, qty: 1 }], {}, { contact: 'ayu@example.test', contact_kind: 'email', name: 'Ayu' }); await t.pay(m, w.o.id, w.q.total); await t.pick(m, w.o.id); await t.do(m, 'cashier', 'order.collect', { code: (await see(w.secret)).pickup }); const l = (await t.db.one('SELECT id FROM order_line WHERE order_id=?', w.o.id))!.id; return { ...w, rma: (await t.do(m, 'cashier', 'rma.open', { order: w.o.id, line: l, qty: 1, reason: 'Unwanted', seal: 'sealed' })).id as string } }
const due = async (id: string) => (await t.db.one('SELECT due FROM rma WHERE id=?', id))!.due as number, move = (m: M, id: string, day: string, who = 'manager') => t.do(m, who, 'rma.extend', { id, day, reason: 'On a trip' })

for (const m of ['ID', 'MY'] as const) test(`R089 ${m}: a return gets a later day, to the end of that day in the store`, async () => {
  const a = await asks(m), was = await due(a.rma), day = on(m, 30); await move(m, a.rma, day, 'care'); const now = await due(a.rma)
  assert(now > was); assert.equal(localDay(tz[m], now), day); assert.notEqual(localDay(tz[m], now + 1), day); assert.equal((await see(a.secret)).returns[0].due, now)
  const row = ((await t.view(m, 'manager', 'returns')).items as Row[]).find(r => r.id === a.rma)!; assert.equal(row.movable, true); assert.equal(row.last, on(m, 90))
  await move(m, a.rma, on(m, 90)); await refuses(move(m, a.rma, on(m, 91)), 'RETURN_DAY'); await refuses(move(m, a.rma, on(m, 20)), 'RETURN_DAY'); await refuses(move(m, a.rma, on(m, 90)), 'RETURN_DAY')
})
test('R089 a day that has passed is moved too, and only people who decide on returns do it', async () => {
  const a = await asks('ID'); await t.db.q('UPDATE rma SET due=?,at=at-? WHERE id=?', t.now - 2 * DAY, 16 * DAY, a.rma).run()
  await refuses(move('ID', a.rma, on('ID', -1)), 'RETURN_DAY'); await refuses(move('ID', a.rma, on('ID', 5), 'cashier'), 'FORBIDDEN'); await refuses(move('MY', a.rma, on('MY', 5)), 'RETURN'); await move('ID', a.rma, on('ID', 0)); assert(await due(a.rma) >= t.now)
})
test('R089 goods that arrived, a refused return and a marketplace order keep their day', async () => {
  const a = await asks('ID'), b = await asks('ID'), c = await asks('ID'), lot = (await t.db.one("SELECT lot FROM hold WHERE order_id=? AND state='done'", a.o.id))!.lot
  await t.do('ID', 'cashier', 'rma.receive', { id: a.rma, lot, location: t.w.ID.store, seal: 'sealed' }); await t.do('ID', 'manager', 'rma.refuse', { id: b.rma, reason: 'Too late' }); for (const x of [a, b]) await refuses(move('ID', x.rma, on('ID', 30)), 'RETURN')
  await t.db.q("UPDATE orders SET pay='external',origin='shopee',channel='shopee' WHERE id=?", c.o.id).run(); await refuses(move('ID', c.rma, on('ID', 30)), 'RETURN'); assert.equal(((await t.view('ID', 'manager', 'returns')).items as Row[]).find(r => r.id === c.rma)!.movable, false)
})
