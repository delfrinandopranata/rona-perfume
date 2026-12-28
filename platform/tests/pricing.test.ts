// Prices, promotions, credits, points and the database budget of a sale, checked on a real D1 engine.
import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { open, refuses } from './rig.ts'
import type { Rig } from './rig.ts'
import { DAY, meter } from '../server/core.ts'
import { creditCode } from '../server/books.ts'
import { applyPromotions } from '../server/policy.ts'

let t: Rig
before(async () => { t = await open() })
after(async () => { await t.close() })
const calls = async (work: () => Promise<unknown>) => { const from = meter.calls; await work(); return meter.calls - from }

test('R041 a price cannot end before it starts', async () => {
  const w = t.w.ID
  await refuses(t.do('ID', 'finance', 'price.set', { sku: w.sku.S01, amount: 389000, starts: t.now + DAY, ends: t.now, reason: 'Typing slip' }), 'PERIOD')
  await refuses(t.do('ID', 'finance', 'price.set', { sku: w.sku.S01, amount: 389000, ends: t.now - DAY, reason: 'Typing slip' }), 'PERIOD')
})

test('R042 input order does not change a promotion and codes ignore case', () => {
  const rule = (id: string, data: object) => ({ id, data: { type: 'percent', value: 1000, min_basket: 0, priority: 1, stackable: true, skus: [], exclude: [], channels: ['*'], funded_by: 'seller', starts: '2026-01-01', expires: '2027-01-01', ...data } })
  const promos = [rule('a', { code: 'PAGI10' }), rule('b', { type: 'amount', value: 1001, priority: 2 })], lines = [{ sku: 'x', gross: 389000 }, { sku: 'y', gross: 429000 }, { sku: 'z', gross: 99000 }]
  const one = applyPromotions(lines, promos, 'web', '2026-12-10', 'pagi10'), two = applyPromotions([...lines].reverse(), [...promos].reverse(), 'web', '2026-12-10', 'PAGI10')
  for (const l of lines) assert.equal(one.left.get(l.sku), two.left.get(l.sku))
  assert.equal([...one.left.values()].reduce((a, b) => a + b, 0), 917000 - 91700 - 1001)
})

test('R040 a discovery credit works at the counter in small letters, once', async () => {
  const w = t.w.ID, kit = await t.sale('ID', w.sku.D01), b = (await t.db.one('SELECT * FROM benefit WHERE source_order=?', kit.id))!, code = (await creditCode(t.env, b.id)).toLowerCase()
  const q = await t.view('ID', 'cashier', 'price', { lines: JSON.stringify([{ sku: w.sku.S01, qty: 1 }]), credit: code })
  assert.equal(q.total, 290000)
  const sale = () => t.do('ID', 'cashier', 'pos.sale', { shift: kit.shift, lines: [{ sku: w.sku.S01, qty: 1 }], expect: 290000, credit: code, tenders: [{ kind: 'cash', amount: 290000 }] })
  const both = await Promise.allSettled([sale(), sale()])
  assert.equal(both.filter(x => x.status === 'fulfilled').length, 1)
})

test('R097 points follow a member into the merged profile, both ways', async () => {
  const w = t.w.ID
  for (const id of ['cu_old', 'cu_new']) await t.db.batch([t.db.q('INSERT INTO customer(id,entity,name,verified,at) VALUES(?,?,?,1,?)', id, w.entity, id, t.now)])
  const balance = async (id: string) => (await t.db.one('SELECT COALESCE(sum(delta),0) n FROM points WHERE customer=?', id))!.n
  const sale = await t.sale('ID', w.sku.S02, 1, { customer: 'cu_old' }), earned = await balance('cu_old'); assert(earned > 0)
  await t.dual('ID', 'care', 'manager', 'customer.merge', { from: 'cu_old', into: 'cu_new', evidence: 'Both verified in store' })
  assert.equal(await balance('cu_new'), earned)
  const h = (await t.db.one('SELECT * FROM hold WHERE order_id=?', sale.id))!, r = await t.do('ID', 'cashier', 'rma.open', { order: sale.id, line: h.line, qty: 1, reason: 'Changed mind', seal: 'sealed' })
  await t.do('ID', 'cashier', 'rma.receive', { id: r.id, lot: h.lot, location: w.store, seal: 'sealed' })
  assert.equal(await balance('cu_new'), 0); assert.equal(await balance('cu_old'), 0)
})

test('R013 a larger basket does not use more database calls than a small one', async () => {
  const w = t.w.ID, codes = ['S01', 'S02', 'S03', 'V01', 'V02', 'V03', 'P01', 'P02']
  const shift = (await t.view('ID', 'cashier', 'till')).shift.id
  const sell = async (list: string[]) => {
    const lines = list.map(c => ({ sku: w.sku[c], qty: 1 })), q = await t.view('ID', 'cashier', 'price', { lines: JSON.stringify(lines) })
    return calls(() => t.do('ID', 'cashier', 'pos.sale', { shift, lines, expect: q.total, tenders: [{ kind: 'cash', amount: q.total }] }))
  }
  assert.equal(await sell(codes), await sell(['S01']))
  const pick = async (list: string[]) => { const { o, q } = await t.web('ID', list.map(c => ({ sku: w.sku[c], qty: 1 }))); await t.pay('ID', o.id, q.total); const items: object[] = []
    for (const x of await t.db.all("SELECT h.id,l.code,x.sku FROM hold h JOIN lot l ON l.id=h.lot JOIN order_line x ON x.id=h.line WHERE h.order_id=?", o.id)) items.push({ hold: x.id, lot_code: x.code, barcode: (await t.db.one("SELECT value FROM alias WHERE target=? AND kind='barcode'", x.sku))!.value, seal_ok: true, leak_ok: true })
    const n = await calls(() => t.do('ID', 'warehouse', 'pick.confirm', { order: o.id, items })); return [n, await calls(() => t.do('ID', 'manager', 'order.cancel', { id: o.id, reason: 'Customer asked' }))] }
  assert.deepEqual(await pick(codes), await pick(['S01']))
})

test('every journal balances and no stock is negative', () => t.balanced())
test('a replaced price is over and has no margin line, one for a single channel stands beside it, and a planned one waits', async () => {
  const t = await open()
  try {
    const sku = t.w.ID.sku.S01, set = (amount: number, more = {}) => t.do('ID', 'finance', 'price.set', { sku, amount, reason: 'New season', ...more }), look = async () => { const x = await t.view('ID', 'finance', 'sku', { id: sku }); return { margin: x.margin.map((m: any) => [m.location, m.channel, m.price]).sort(), stages: Object.fromEntries(x.prices.map((p: any) => [p.amount, p.stage])) } }
    const was = (await look()).margin; assert.equal(was.length, 1); t.now += 1000; await set(399000); t.now += 1000; await set(405000, { channel: 'shopee-id' }); await set(450000, { starts: t.now + DAY })
    const x = await look(); assert.deepEqual(x.margin, [['*', '*', 399000], ['*', 'shopee-id', 405000]]); assert.deepEqual(x.stages, { [was[0][2]]: 'over', 399000: 'now', 405000: 'now', 450000: 'later' })
    assert.deepEqual((await t.view('ID', 'finance', 'prices')).items.find((k: any) => k.id === sku).prices.map((p: any) => p.amount), [405000, 399000, 450000])
    t.now += DAY + 1; const y = await look(); assert.equal(y.stages[450000], 'now'); assert.equal(y.stages[399000], 'over'); assert.deepEqual((await t.view('ID', 'finance', 'prices')).items.find((k: any) => k.id === sku).prices.map((p: any) => p.amount), [450000, 405000]); assert.equal((await t.web('ID', [{ sku, qty: 1 }])).q.total, 450000)
  } finally { await t.close() }
})

test('an approval names the price that is in force at that outlet and channel: the outlet counts more than the channel', async () => {
  const t = await open()
  try {
    const sku = t.w.ID.sku.S01, location = t.w.ID.store, set = (amount: number, more = {}) => t.do('ID', 'finance', 'price.set', { sku, amount, reason: 'New season', ...more })
    t.now += 1000; await set(401000, { location }); t.now += 1000; await set(402000, { channel: 'pos' }); t.now += 1000
    await set(1000, { location, channel: 'pos' })
    const a = (await t.view('ID', 'owner', 'approvals')).items.find((x: any) => x.op === 'price.set' && x.summary.amount === 1000); assert.equal(a.was, 401000)
  } finally { await t.close() }
})
