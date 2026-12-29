// What a promotion leaves: the same sum as the sale it leads to, and only for prices it really lowers.
import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { iso, open, refuses } from './rig.ts'
import type { Rig } from './rig.ts'
import { DAY } from '../server/core.ts'
import type { Row } from '../server/core.ts'
import { lowered } from '../server/promo-leaves.ts'
import { priceQuote } from '../server/policy.ts'

let t: Rig
before(async () => { t = await open() }); after(async () => { await t.close() })
const promo = (more: object = {}) => ({ type: 'percent', value: 1000, min_basket: 0, priority: 1, stackable: false, skus: [], exclude: [], channels: ['*'], funded_by: 'seller', starts: iso(t.now - DAY), expires: iso(t.now + 30 * DAY), ...more })
test('an amount off is spread over the smallest basket that gets it', () => {
  assert.deepEqual(lowered({ type: 'percent', value: 1500, min_basket: 900000 }, 389000), { units: 1, gross: 389000, cut: 58350 })
  assert.deepEqual(lowered({ type: 'amount', value: 100000, min_basket: 900000 }, 389000), { units: 3, gross: 1167000, cut: 100000 })
  assert.deepEqual(lowered({ type: 'amount', value: 50000, min_basket: 0 }, 20000), { units: 1, gross: 20000, cut: 20000 }); assert.equal(lowered({ type: 'amount', value: 5, min_basket: 10 }, 0).units, 1)
})
for (const m of ['ID', 'MY'] as const) test(`${m}: finance sees before approving what a sale will leave`, async () => {
  const w = t.w[m], sku = w.sku.S01!, save = (more: object) => t.do(m, 'marketing', 'doc.save', { kind: 'promotion', data: promo(more) }) as Promise<Row>, see = (id: string, who = 'finance') => t.view(m, who, 'promo.leaves', { id }) as Promise<Row>, mine = (x: Row) => (x.items as Row[]).filter(i => i.sku === sku)
  const price = ((await t.view(m, 'finance', 'leaves')).items as Row[]).find(x => x.sku === sku && x.channel === '*' && x.place === null)!
  const draft = await save({ skus: [sku], value: 2000 }), x = await see(draft.id), [row] = mine(x)
  assert.equal(x.items.length, 1); assert.deepEqual([row!.was, row!.before, row!.loses], [price.pays, price.left, undefined]); assert.equal(x.loses, 0); assert.ok(row!.left < price.left)
  for (const who of ['marketing', 'buyer', 'manager']) await refuses(see(draft.id, who), 'FORBIDDEN')
  // The quote of the shop, once approved, says the same to the last unit.
  const quote = (qty: number, promo?: string) => priceQuote(t.db, { entity: w.entity, market: m, currency: x.currency, location: w.store, channel: 'pos', lines: [{ sku, qty }], now: t.now, day: iso(t.now), promo })
  const id = await t.approve(m, 'marketing', 'finance', 'promotion', '', promo({ skus: [sku], value: 2000, code: 'DUA' })), line = (await quote(1, 'DUA')).lines[0]!, on = mine(await see(id))[0]!
  assert.deepEqual([on.pays, on.tax, on.cost], [line.net, line.tax, price.cost]); assert.equal(on.left, line.net - line.tax - price.cost)
  const amount = await t.approve(m, 'marketing', 'finance', 'promotion', '', promo({ skus: [sku], type: 'amount', value: 5000, min_basket: price.pays * 2 - 10, code: 'TIGA' })), two = (await quote(2, 'TIGA')).lines[0]!, both = mine(await see(amount))[0]!
  assert.deepEqual([both.units, both.pays, both.tax, both.cost], [2, two.net, two.tax, price.cost * 2])
  // Everything off leaves the cost. A product that is left out does not show.
  const free = await see((await save({ value: 10000, exclude: [sku] })).id); assert.equal(mine(free).length, 0); assert.ok(free.prices > 0); assert.equal(free.loses + free.already + free.open, free.prices); assert.ok((free.items as Row[]).filter(i => i.left !== null).every(i => i.left === -i.cost && i.share === null))
})
test('only prices that a sale on its channels would use, on its first day', async () => {
  const w = t.w.ID, sku = w.sku.S01!, save = async (more: object) => (await t.do('ID', 'marketing', 'doc.save', { kind: 'promotion', data: promo({ skus: [sku], ...more }) })).id as string, see = async (id: string) => await t.view('ID', 'finance', 'promo.leaves', { id }) as Row, of = (x: Row) => (x.items as Row[]).map(i => [i.channel, i.was]).sort()
  const web = await save({ channels: ['web'] }), pos = await save({ channels: ['pos'] }), all = await save({}), soon = await save({ channels: ['web'], starts: iso(t.now + 5 * DAY) }), general = of(await see(web))
  assert.equal(general[0]![0], '*'); await t.do('ID', 'finance', 'price.set', { sku, channel: 'web', amount: 401000, reason: 'Web' })
  assert.deepEqual(of(await see(web)), [['web', 401000]]); assert.deepEqual(of(await see(pos)), general); assert.equal((await see(all)).prices, 2)
  await t.do('ID', 'finance', 'price.set', { sku, channel: 'web', amount: 411000, starts: t.now + 3 * DAY, reason: 'Next week' })
  assert.deepEqual(of(await see(web)), [['web', 401000]]); const x = await see(soon); assert.deepEqual([of(x), x.day], [[['web', 411000]], iso(t.now + 5 * DAY)])
  await t.db.batch([t.db.q("UPDATE doc SET data=json_set(data,'$.starts',?,'$.expires',?) WHERE id=?", iso(t.now - 5 * DAY), iso(t.now - 2 * DAY), web)]); await refuses(see(web), 'PERIOD'); await refuses(see('nothing'), 'DOC')
})
