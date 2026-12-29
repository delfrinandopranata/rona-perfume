// What was taken off the price, by promotion and by store.
import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { iso, open, refuses } from './rig.ts'
import { staff } from '../tools/seed.ts'
import type { Rig } from './rig.ts'
import type { Row } from '../server/core.ts'
import { DAY } from '../server/core.ts'

let t: Rig
before(async () => { t = await open() }); after(async () => { await t.close() })
for (const m of ['ID', 'MY'] as const) test(`${m}: every discount stands under what gave it, and the sums agree with the order lines`, async () => {
  const w = t.w[m], see = (q = {}, who = 'marketing') => t.view(m, who, 'discounts', q), row = (x: Row, k: string) => (x.items as Row[]).find(r => r.id === k), lines = async () => (await t.db.one("SELECT COALESCE(sum(l.discount*l.fulfilled/l.qty),0) n FROM order_line l JOIN orders o ON o.id=l.order_id WHERE o.entity=? AND o.pay<>'external'", w.entity))!.n
  const plain = await t.sale(m, w.sku.S01!), full = (await t.db.one('SELECT total FROM orders WHERE id=?', plain.id))!.total as number, a = await see(); assert.equal(row(a, 'counter'), undefined)
  const promo = await t.approve(m, 'marketing', 'finance', 'promotion', '', { type: 'percent', value: 1000, min_basket: 0, priority: 1, stackable: false, skus: [], exclude: [], channels: ['pos'], funded_by: 'partner', starts: iso(t.now - DAY), expires: iso(t.now + 30 * DAY), code: 'TEN' })
  const price = (await t.view(m, 'cashier', 'price', { lines: JSON.stringify([{ sku: w.sku.S01, qty: 2 }]), promo: 'TEN' })).total as number, o = await t.sale(m, w.sku.S01!, 2, { promo: 'TEN', expect: price, tenders: [{ kind: 'cash', amount: price }] })
  const cut = (await t.db.one('SELECT sum(discount) n FROM order_line WHERE order_id=?', o.id))!.n as number; assert.equal(cut, full * 2 / 10); let x = await see(); const p = row(x, promo)!
  assert.deepEqual([p.amount, p.sales, p.orders, p.funded_by, p.code, p.type, p.value], [cut, full * 2 - cut, 1, 'partner', 'TEN', 'percent', 1000]); assert.deepEqual([x.amount - a.amount, x.full - a.full, x.orders - a.orders, x.cut - a.cut], [cut, full * 2, 1, 1])
  // A discount that a manager agrees to at the till, on top of nothing else.
  const less = m === 'ID' ? 9000 : 900, sh = (await t.view(m, 'cashier', 'till')).shift.id; await t.dual(m, 'cashier', 'manager', 'pos.sale', { shift: sh, lines: [{ sku: w.sku.S01, qty: 1 }], discount: less, reason: 'Scratched box', expect: full - less, tenders: [{ kind: 'cash', amount: full - less }] })
  x = await see(); assert.deepEqual([row(x, 'counter')!.amount, row(x, 'counter')!.sales, row(x, 'counter')!.orders], [less, full - less, 1])
  // The credit of a discovery kit stands apart from the promotions.
  const line = (await t.db.one('SELECT id FROM order_line WHERE order_id=?', plain.id))!.id; await t.db.batch([t.db.q("UPDATE order_line SET discount=700,snapshot=json_set(snapshot,'$.credit',700) WHERE id=?", line)]); x = await see(); assert.equal(row(x, 'credit')!.amount, 700)
  // An online order counts once it is handed over.
  const web = (await t.web(m, [{ sku: w.sku.S02, qty: 1 }])).o; assert(web.id); assert.equal((await see()).orders, x.orders)
  const sum = (l: Row[], k = 'amount') => l.reduce((n, r) => n + r[k], 0); assert.equal(sum(x.items), x.amount); assert.equal(sum(x.places), x.amount); assert.equal(sum(x.places, 'full'), x.full); assert.equal(x.amount, await lines()); assert((x.places as Row[]).every(l => l.name))
  assert.deepEqual((await see({ from: '2020-01-01', to: '2020-01-31' })).items, []); await refuses(see({}, 'cashier'), 'FORBIDDEN')
})
test('a manager sees only their own store', async () => {
  const w = t.w.ID; w.who.away = await staff(t.env, w.entity, 'id.away', [['manager', w.second!]], t.now); assert.deepEqual((await t.view('ID', 'away', 'discounts')).items, []); assert((await t.view('ID', 'manager', 'discounts')).items.length >= 3)
})
