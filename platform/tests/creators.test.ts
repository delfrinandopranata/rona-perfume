// What a creator brings in: the orders that carry their code, month by month, and a takedown that is no longer needed once the agreement is approved again.
import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { iso, open, refuses } from './rig.ts'
import type { Rig } from './rig.ts'
import { DAY } from '../server/core.ts'
import { sweep } from '../server/jobs.ts'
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

for (const m of markets) test(`R114 ${m}: a creator earns their share of the sales, at the share that was agreed and in force`, async () => {
  const w = t.w[m], id = await agree(m, { affiliate: 'pay10', share_bp: 750 }), of = 'c' + n, far = await t.sale(m, w.sku.S02), l = (await t.db.one('SELECT id,net,tax FROM order_line WHERE order_id=?', far.id))!, conn = (await t.db.one('SELECT id FROM connection WHERE entity=? LIMIT 1', w.entity))!.id, ym = (await t.db.one('SELECT day FROM orders WHERE id=?', far.id))!.day.slice(0, 7), read = (of = id, month = ym) => t.view(m, 'marketing', 'creator.sales', { id: of, ym: month })
  await t.db.batch([t.db.q("INSERT INTO ext_line(entity,namespace,shop,ext_order,ext_line,connection,origin,order_id,line,fingerprint,revision,state,attribution) VALUES(?,'t','s','P1','1',?,'shopee',?,?,'x',1,'accepted','PAY10')", w.entity, conn, far.id, l.id)])
  const x = await read(), sales = l.net - l.tax; assert.deepEqual([x.sales, x.share_bp, x.earned], [sales, 750, Math.floor(sales * 750 / 10000)])
  const go = async (to: string, who = 'marketing') => t.do(m, who, 'doc.move', { id, rev: (await t.db.one('SELECT rev FROM doc WHERE id=?', id))!.rev, to, reason: 'Checked' })
  await t.do(m, 'marketing', 'doc.save', { id, kind: 'creator', subject: of, rev: 1, data: deal({ affiliate: 'pay10', share_bp: 2000 }) }); assert.equal((await read()).share_bp, 750, 'a higher share that nobody agreed to pays nothing more')
  await go('review'); await go('approved', 'editor'); assert.deepEqual([(await read()).share_bp, (await read()).earned], [2000, Math.floor(sales * 2000 / 10000)]); await go('suspended'); assert.equal((await read()).share_bp, 2000, 'what was earned is still owed')
  // A share agreed in a later month leaves the months before as they were.
  await t.db.batch([t.db.q("UPDATE doc_rev SET at=at+? WHERE id=? AND rev=2", 40 * DAY, id)]); assert.equal((await read()).share_bp, 750)
  const plain = await read(await agree(m, { affiliate: 'pay10' })); assert.deepEqual([plain.sales, plain.share_bp, plain.earned], [sales, undefined, undefined]); await refuses(agree(m, { share_bp: 10001 }), 'INPUT')
})

for (const m of markets) test(`R114 ${m}: a takedown closes without proof only while the agreement is approved again`, async () => {
  const id = await agree(m), move = async (doc: string, to: string, who = 'marketing') => t.do(m, who, 'doc.move', { id: doc, rev: (await t.db.one('SELECT rev FROM doc WHERE id=?', doc))!.rev, to, reason: 'Checked' })
  await move(id, 'suspended'); await t.do(m, 'marketing', 'doc.save', { id, kind: 'creator', subject: 'c' + n, rev: 1, data: deal({ expires: day(90) }) }); const down = (await t.db.one("SELECT id FROM doc WHERE kind='takedown' AND subject=?", id))!.id, seen = async () => ((await t.view(m, 'marketing', 'docs', { kind: 'takedown' })).items as Row[]).find(r => r.id === down)!
  await refuses(move(down, 'closed'), 'VERIFY_TAKEDOWN'); assert.equal((await seen()).again, undefined); await move(id, 'review'); await refuses(move(down, 'closed'), 'VERIFY_TAKEDOWN'); await move(id, 'approved', 'editor')
  assert.equal((await seen()).again, day(90)); assert.equal((await move(down, 'closed')).state, 'closed')
  await move(id, 'suspended'); const next = (await t.db.one("SELECT id FROM doc WHERE kind='takedown' AND subject=? AND state='open'", id))!.id; await refuses(move(next, 'closed'), 'VERIFY_TAKEDOWN')
})

const downs = (id: string) => t.db.all("SELECT id,state,data FROM doc WHERE kind='takedown' AND subject=? AND state<>'closed'", id)
for (const m of markets) test(`R114 ${m}: the approved agreement stays in force while a new version is written, and content comes down only when it ends`, async () => {
  const id = await agree(m), of = 'c' + n, step = async (to: string, who = 'marketing') => t.do(m, who, 'doc.move', { id, rev: (await t.db.one('SELECT rev FROM doc WHERE id=?', id))!.rev, to, reason: 'Checked' }), edit = async (more: object) => t.do(m, 'marketing', 'doc.save', { id, kind: 'creator', subject: of, rev: (await t.db.one('SELECT rev FROM doc WHERE id=?', id))!.rev, data: deal(more) })
  await edit({ rights: 'Reels and stories' }); assert.equal((await downs(id)).length, 0, 'an edit takes nothing down'); assert.equal((await t.view(m, 'marketing', 'doc', { id })).live.data.rights, 'Reels', 'the version in force can still be read')
  await step('review'); await step('rejected', 'editor'); assert.equal((await downs(id)).length, 0, 'only the new version was turned down')
  await edit({ rights: 'Stories' }); await step('review'); await step('approved', 'editor'); assert.equal((await downs(id)).length, 0)
  await edit({ rights: 'Nothing' }); await step('retired'); assert.equal((await downs(id)).length, 1, 'giving up the agreement ends what was in force')
})
for (const m of markets) test(`R114 ${m}: rights that run out while a new version is being written still open one takedown`, async () => {
  const deals = await agree(m, { expires: day(3) }), of = 'c' + n; await t.do(m, 'marketing', 'doc.save', { id: deals, kind: 'creator', subject: of, rev: 1, data: deal({ expires: day(200) }) })
  const old = (await t.db.one('SELECT data,subject FROM doc WHERE id=?', t.w[m].doc.media))!, art = { ...JSON.parse(old.data), channels: ['web', 'shopee'], expires: day(3) }, picture = await t.approve(m, 'marketing', 'editor', 'media', old.subject, art)
  await t.do(m, 'marketing', 'doc.save', { id: picture, kind: 'media', subject: old.subject, rev: 1, data: { ...art, expires: day(200) } })
  await sweep(t.env, t.now); for (const id of [deals, picture]) assert.equal((await downs(id)).length, 0, 'not before the last day')
  for (let i = 0; i < 6; i++) await sweep(t.env, t.now + 5 * DAY + i); for (const id of [deals, picture]) assert.equal((await downs(id)).length, 1)
})
for (const m of markets) test(`R020 ${m}: a picture turned down or given up after an edit is asked back from marketplaces`, async () => {
  const old = (await t.db.one('SELECT data,subject FROM doc WHERE id=?', t.w[m].doc.media))!, art = { ...JSON.parse(old.data), channels: ['web', 'shopee'], expires: day(60) }
  for (const [data, to, want] of [[{ ...art, channels: ['web'] }, 'rejected', 1], [{ ...art, channels: ['web'] }, 'retired', 1]] as const) {
    const id = await t.approve(m, 'marketing', 'editor', 'media', old.subject, art), go = (to: string, who: string) => t.do(m, who, 'doc.move', { id, rev: 2, to, reason: 'Checked' }); await t.do(m, 'marketing', 'doc.save', { id, kind: 'media', subject: old.subject, rev: 1, data }); assert.equal((await downs(id)).length, 0)
    if (to === 'rejected') await go('review', 'marketing'); await go(to, to === 'rejected' ? 'editor' : 'marketing'); assert.equal((await downs(id)).length, want)
  }
})
