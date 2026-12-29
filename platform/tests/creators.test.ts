// What a creator brings in: the orders that carry their code, month by month, and a takedown that is no longer needed once the agreement is approved again.
import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { iso, open, refuses } from './rig.ts'
import type { Rig } from './rig.ts'
import { DAY } from '../server/core.ts'
import type { Row } from '../server/core.ts'

let t: Rig, n = 0
before(async () => { t = await open() }); after(async () => { await t.balanced(); await t.close() })
const markets = ['ID', 'MY'] as const, day = (d: number) => iso(t.now + d * DAY)
const deal = (more: object = {}) => ({ creator: 'Dewi', rights: 'Reels', gifted: [], disclosure: 'Ad', affiliate: 'dewi10', starts: day(-5), expires: day(60), channels: ['web'], ...more })
const agree = (m: 'ID' | 'MY', more: object = {}) => t.approve(m, 'marketing', 'editor', 'creator', 'c' + ++n, deal(more))
const code = (m: 'ID' | 'MY', code: string) => t.approve(m, 'marketing', 'finance', 'promotion', '', { type: 'percent', value: 1000, min_basket: 0, priority: 1, stackable: false, skus: [], exclude: [], channels: ['*'], funded_by: 'seller', starts: day(-5), expires: day(60), code })

for (const m of markets) test(`R114 ${m}: a creator's orders are those with their code at our tills and web shop or on a marketplace, after returns`, async () => {
  const w = t.w[m], ym = (await t.sale(m, w.sku.S01), (await t.db.one('SELECT day FROM orders WHERE entity=? ORDER BY at DESC LIMIT 1', w.entity))!.day.slice(0, 7)), read = (id: string, more: object = {}, who = 'marketing') => t.view(m, who, 'creator.sales', { id, ym, ...more })
  const bare = await agree(m, { affiliate: undefined }); assert.equal((await read(bare)).linked, false)
  const id = await agree(m), none = await read(id); assert.deepEqual([none.linked, none.promotion, none.orders, none.sales], [true, false, 0, 0])
  await code(m, 'DEWI10'); const till = await t.db.one("SELECT id FROM shift WHERE entity=? AND state='open'", w.entity), shift = till?.id ?? (await t.do(m, 'cashier', 'shift.open', { till: w.till, float: 0 })).id, lines = [{ sku: w.sku.S01, qty: 2 }], q = await t.view(m, 'cashier', 'price', { lines: JSON.stringify(lines), promo: 'dewi10' })
  const own = await t.do(m, 'cashier', 'pos.sale', { shift, lines, promo: 'dewi10', expect: q.total, tenders: [{ kind: 'cash', amount: q.total }] })
  // A marketplace names the creator on a line of the order, in its own spelling.
  const far = await t.sale(m, w.sku.S02), l = (await t.db.one('SELECT id,net,tax FROM order_line WHERE order_id=?', far.id))!, conn = (await t.db.one('SELECT id FROM connection WHERE entity=? LIMIT 1', w.entity))!.id
  await t.db.batch([t.db.q("INSERT INTO ext_line(entity,namespace,shop,ext_order,ext_line,connection,origin,order_id,line,fingerprint,revision,state,attribution) VALUES(?,'t','s','E1','1',?,'shopee',?,?,'x',1,'accepted','Dewi10')", w.entity, conn, far.id, l.id)])
  const x = await read(id), o = (await t.db.one('SELECT id,net,tax FROM order_line WHERE order_id=?', own.id))!; assert.deepEqual([x.promotion, x.orders, x.units, x.returned, x.sales], [true, 2, 3, 0, o.net - o.tax + l.net - l.tax]); assert.equal(x.items.length, 2)
  assert(!/customer|contact|cost|address/.test(JSON.stringify(x)))
  const r = await t.do(m, 'cashier', 'rma.open', { order: own.id, line: o.id, qty: 1, reason: 'Unwanted', seal: 'sealed' }), lot = (await t.db.one('SELECT lot FROM hold WHERE line=?', o.id))!.lot; await t.do(m, 'warehouse', 'rma.receive', { id: r.id, lot, location: w.store, seal: 'sealed' })
  const y = await read(id); assert.equal(y.returned, 1); assert(y.sales < x.sales); assert.equal(y.sales, (y.items as Row[]).reduce((a, i) => a + i.sales, 0))
  // Orders outside the agreement do not count, and two creators with one code are named.
  const late = await agree(m, { creator: 'Sari', starts: day(1) }); assert.equal((await read(late)).orders, 0); assert.deepEqual((await read(late)).shared, ['Dewi'])
  assert.deepEqual((await read(id)).shared, ['Sari']); assert.equal((await read(id, { ym: '2020-01' })).orders, 0)
  for (const who of ['cashier', 'manager', 'warehouse']) await refuses(read(id, {}, who), 'FORBIDDEN'); await refuses(t.view(m === 'ID' ? 'MY' : 'ID', 'marketing', 'creator.sales', { id, ym }), 'CREATOR')
})

for (const m of markets) test(`R114 ${m}: a takedown closes without proof only while the agreement is approved again`, async () => {
  const id = await agree(m), move = async (doc: string, to: string, who = 'marketing') => t.do(m, who, 'doc.move', { id: doc, rev: (await t.db.one('SELECT rev FROM doc WHERE id=?', doc))!.rev, to, reason: 'Checked' })
  await t.do(m, 'marketing', 'doc.save', { id, kind: 'creator', subject: 'c' + n, rev: 1, data: deal({ expires: day(90) }) }); const down = (await t.db.one("SELECT id FROM doc WHERE kind='takedown' AND subject=?", id))!.id, seen = async () => ((await t.view(m, 'marketing', 'docs', { kind: 'takedown' })).items as Row[]).find(r => r.id === down)!
  await refuses(move(down, 'closed'), 'VERIFY_TAKEDOWN'); assert.equal((await seen()).again, undefined); await move(id, 'review'); await refuses(move(down, 'closed'), 'VERIFY_TAKEDOWN'); await move(id, 'approved', 'editor')
  assert.equal((await seen()).again, day(90)); assert.equal((await move(down, 'closed')).state, 'closed')
  await move(id, 'suspended'); const next = (await t.db.one("SELECT id FROM doc WHERE kind='takedown' AND subject=? AND state='open'", id))!.id; await refuses(move(next, 'closed'), 'VERIFY_TAKEDOWN')
})
