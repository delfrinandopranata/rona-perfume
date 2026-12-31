// The report for a brand's owner: units only, one brand only, and nothing internal in the answer.
import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { open, refuses } from './rig.ts'
import type { Rig } from './rig.ts'
import type { Row } from '../server/core.ts'

let t: Rig
before(async () => { t = await open() }); after(async () => { await t.close() })
for (const m of ['ID', 'MY'] as const) test(`${m}: one brand in units`, async () => {
  const w = t.w[m], sku = w.sku.P01!, set = (sql: string, ...a: unknown[]) => t.db.batch([t.db.q(sql, ...a)]), house = (await t.db.one('SELECT z.house id FROM sku k JOIN scent z ON z.id=k.scent WHERE k.id=?', sku))!.id, see = (who = 'finance', p = {}) => t.view(m, who, 'brand', { house, ...p }) as Promise<Row>, mine = async (p = {}) => ((await see('finance', p)).items as Row[]).find(r => r.id === sku)!
  const was = await mine(); assert.deepEqual([was.sold, was.back], [0, 0]); assert.ok(was.stock > 0)
  const a = await t.sale(m, sku, 2) as Row, b = await t.sale(m, sku, 1) as Row; await t.sale(m, w.sku.S01!, 1); const x = await see(), r = await mine()
  assert.equal(x.months.length, 4); assert.deepEqual(r.by, [0, 0, 0, 3]); assert.deepEqual([r.sold, r.stock], [3, was.stock - 3]); assert.equal(x.sold, 3, 'only this brand counts'); assert.deepEqual((x.places as Row[]).map(p => [p.id, p.sold]), [[w.store, 3]])
  // An order of two months ago stands in its month. One before the first month is out, and six months bring it back.
  const month = (back: number) => { const d = new Date(x.months[3] + '-01'); d.setUTCMonth(d.getUTCMonth() - back); return d.toISOString().slice(0, 7) }
  await set('UPDATE orders SET day=? WHERE id=?', month(2) + '-05', a.id); assert.deepEqual((await mine()).by, [0, 2, 0, 1]); await set('UPDATE orders SET day=? WHERE id=?', month(5) + '-05', a.id); assert.deepEqual((await mine()).by, [0, 0, 0, 1]); const six = await mine({ months: '6' }); assert.deepEqual(six.by, [0, 2, 0, 0, 0, 0, 1]); assert.equal((await see('finance', { months: '99' })).span, 3)
  // What comes back is named beside the sales, and is on hand again.
  const h = (await t.db.one('SELECT * FROM hold WHERE order_id=?', b.id))!, back = await t.do(m, 'cashier', 'rma.open', { order: b.id, line: h.line, qty: 1, reason: 'Changed mind', seal: 'sealed' }); await t.do(m, 'warehouse', 'rma.receive', { id: back.id, lot: h.lot, location: w.store, seal: 'sealed' }); const y = await mine(); assert.deepEqual([y.sold, y.back, y.stock], [1, 1, was.stock - 2])
  // It leaves the company, so no money and no names of people may be in it.
  assert.doesNotMatch(JSON.stringify(await see()), /cost|margin|price|net|amount|currency|customer|supplier|commission/i)
  const own = (await t.db.one("SELECT id FROM house WHERE entity=? AND kind='own'", w.entity))!.id, other = t.w[m === 'ID' ? 'MY' : 'ID'].entity, far = (await t.db.one("SELECT id FROM house WHERE entity=? AND kind='partner'", other))!.id
  for (const id of [own, far, 'ho_none']) await refuses(see('finance', { house: id }), 'NOT_FOUND'); for (const who of ['manager', 'warehouse', 'marketing', 'cashier']) await refuses(see(who), 'FORBIDDEN'); for (const who of ['buyer', 'owner']) assert.equal((await see(who)).sold, 1)
})
