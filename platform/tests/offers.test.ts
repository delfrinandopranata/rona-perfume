// Prices, promotions, sets and approved content when they start, end or are stopped midway.
import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { iso, open, refuses } from './rig.ts'
import type { Rig } from './rig.ts'
import * as pub from '../server/public.ts'
import { DAY } from '../server/core.ts'

let t: Rig
before(async () => { t = await open() })
after(async () => { await t.balanced(); await t.close() })
const promo = (more: object = {}) => ({ type: 'percent', value: 1000, min_basket: 0, priority: 1, stackable: false, skus: [], exclude: [], channels: ['*'], funded_by: 'seller', starts: iso(t.now - DAY), expires: iso(t.now + 30 * DAY), ...more })
const stop = async (id: string, by = 'finance') => t.do('ID', by, 'doc.move', { id, rev: 1, to: 'suspended', reason: 'Stopped' })

test('R041 a price needs a real channel, cannot be over before it is saved, and ends only once', async () => {
  const w = t.w.ID, set = (more: object) => t.do('ID', 'finance', 'price.set', { sku: w.sku.S01, amount: 399000, reason: 'New season', ...more })
  await refuses(set({ channel: 'shopee-idd' }), 'CHANNEL'); await refuses(set({ channel: 'shopee-my' }), 'CHANNEL'); await refuses(t.do('ID', 'finance', 'price.load', { channel: 'shopee-idd', reason: 'List', rows: [{ sku: w.sku.S01, amount: 399000 }] }), 'CHANNEL')
  await refuses(set({ starts: t.now - 3 * DAY, ends: t.now - DAY }), 'PERIOD')
  const p = await set({ channel: 'pos' }), end = async () => (await t.db.one('SELECT ends FROM price WHERE id=?', p.id))!.ends; await t.do('ID', 'finance', 'price.retire', { id: p.id, reason: 'Typing slip' }); const at = await end()
  t.now += 60000; await refuses(t.do('ID', 'finance', 'price.retire', { id: p.id, reason: 'Again' }), 'PRICE'); assert.equal(await end(), at)
})

test('R042 a promotion with a code works at the counter, and a code that changes nothing is said', async () => {
  const w = t.w.ID, id = await t.approve('ID', 'marketing', 'finance', 'promotion', '', promo({ code: 'TOKO10', channels: ['pos'] })), lines = [{ sku: w.sku.S01, qty: 1 }], look = (promo?: string) => t.view('ID', 'cashier', 'price', { lines: JSON.stringify(lines), ...(promo ? { promo } : {}) })
  const shift = (await t.do('ID', 'cashier', 'shift.open', { till: w.till, float: 0 })).id, full = (await look()).total, q = await look('toko10'); assert.equal(q.total, full * .9)
  await refuses(look('TOKO11'), 'PROMO')
  const sale = (more: object) => t.do('ID', 'cashier', 'pos.sale', { shift, lines, expect: q.total, tenders: [{ kind: 'cash', amount: q.total }], ...more }); await refuses(sale({}), 'PRICE_CHANGED')
  assert.equal((await sale({ promo: 'toko10' })).total, q.total)
  await stop(id); await refuses(sale({ promo: 'toko10' }), 'PROMO')
})

test('R042 a promotion names real products, ends after it starts and takes 100% at most; an old wrong one can still be stopped', async () => {
  const save = (more: object) => t.do('ID', 'marketing', 'doc.save', { kind: 'promotion', data: promo(more) })
  await refuses(save({ exclude: ['sk_typo'] }), 'SKU'); await refuses(save({ skus: [t.w.MY.sku.S01] }), 'SKU'); await refuses(save({ starts: iso(t.now + 40 * DAY) }), 'PERIOD'); await refuses(save({ value: 10001 }), 'PERCENT')
  await save({ type: 'amount', value: 50000 })
  const id = await t.approve('ID', 'marketing', 'finance', 'promotion', '', promo({ code: 'OLD' })); await t.db.batch([t.db.q("UPDATE doc SET data=json_set(data,'$.value',20000) WHERE id=?", id)]); assert.equal((await stop(id)).state, 'suspended')
})

test('R116 no audience is prepared for a campaign whose promotion was stopped', async () => {
  const promotion = await t.approve('ID', 'marketing', 'finance', 'promotion', '', promo({ code: 'KIRIM' })), id = await t.approve('ID', 'marketing', 'finance', 'campaign', '', { audience: 'Members', purpose: 'marketing', channel: 'email', exclusions: 'None', budget: 0, budget_owner: 'Lead', holdout_bp: 0, starts: iso(t.now - DAY), expires: iso(t.now + 20 * DAY), promotion })
  assert.equal((await t.do('ID', 'marketing', 'campaign.prepare', { id })).sent, 0); await stop(promotion); await refuses(t.do('ID', 'marketing', 'campaign.prepare', { id }), 'PROMOTION_OFF')
})

test('R037 a set stops selling while something inside it is on hold, and staff read why', async () => {
  const w = t.w.ID, hold = (state: string, by = 'safety') => t.do('ID', by, 'switch.set', { scope: 'sku', target: w.sku.V02, state, reason: 'Check', evidence: 'Report 4' }), shown = async () => (await pub.catalogue(t.env, 'ID', t.now)).items.some((x: any) => x.id === w.sku.D01), why = async () => (await t.view('ID', 'manager', 'sku', { id: w.sku.D01 })).blockers
  assert(await shown()); assert.deepEqual(await why(), []); t.now += 1000; await hold('held'); t.now += 1000
  assert(!await shown()); assert.deepEqual(await why(), ['HELD_PART']); await refuses(t.web('ID', [{ sku: w.sku.D01, qty: 1 }]), 'NOT_AVAILABLE')
  await t.dual('ID', 'safety', 'owner', 'switch.set', { scope: 'sku', target: w.sku.V02, state: 'open', reason: 'Fine', evidence: 'Report 5' }); t.now += 1000; assert(await shown())
})

test('R029 supplier rights in two papers, one for each channel, do not leave the product marked as blocked', async () => {
  const w = t.w.ID, old = (await t.db.one('SELECT * FROM doc WHERE id=?', w.doc['supplier.ember']))!, why = async (channel = 'web') => (await t.view('ID', 'manager', 'sku', { id: w.sku.P01!, channel })).blockers; assert.deepEqual(await why(), [])
  await t.db.batch([t.db.q("UPDATE doc SET data=json_set(data,'$.channels',json('[\"pos\"]')) WHERE id=?", old.id)]); assert.deepEqual(await why(), ['SUPPLIER_CHANNEL'])
  await t.approve('ID', 'buyer', 'finance', 'supplier', old.subject, { ...JSON.parse(old.data), channels: ['web'] }); assert.deepEqual([await why(), await why('pos')], [[], []]); assert((await pub.catalogue(t.env, 'ID', t.now)).items.some((x: any) => x.id === w.sku.P01))
  await t.do('ID', 'safety', 'switch.set', { scope: 'sku', target: w.sku.S01, state: 'held', reason: 'Check' }); t.now += 1000; assert.deepEqual((await t.view('ID', 'manager', 'sku', { id: w.sku.S01 })).blockers, ['HELD_SKU'])
})

test('R114 two published articles never share an address, and an address always opens', async () => {
  const old = JSON.parse((await t.db.one('SELECT data FROM doc WHERE id=?', t.w.ID.doc.article))!.data), write = (more: object) => t.do('ID', 'marketing', 'doc.save', { kind: 'article', data: { ...old, ...more } })
  await refuses(write({ slug: 'Wear First!' }), 'SLUG'); await refuses(write({ embargo: '2099-01-01' }), 'PERIOD')
  const d = await write({ title_en: 'Second' }); await t.do('ID', 'marketing', 'doc.move', { id: d.id, rev: 1, to: 'review', reason: 'Ready' }); const publish = () => t.do('ID', 'editor', 'doc.move', { id: d.id, rev: 1, to: 'approved', reason: 'Checked' })
  await refuses(publish(), 'SLUG_TAKEN'); await t.do('ID', 'marketing', 'doc.move', { id: t.w.ID.doc.article, rev: 1, to: 'retired', reason: 'Replaced' }); await publish()
  assert.deepEqual((await pub.journal(t.env, 'ID', t.now)).items.filter(x => x.slug === old.slug).map(x => x.title[2]), ['Second'])
})

test('R025 the shop shows the picture approved last, and only pictures it can load', async () => {
  const w = t.w.ID, old = JSON.parse((await t.db.one('SELECT data FROM doc WHERE id=?', w.doc.media!))!.data), add = (more: object) => t.approve('ID', 'marketing', 'editor', 'media', w.scent.pagi, { ...old, ...more })
  await refuses(add({ path: 'https://pictures.example/a.jpg' }), 'MEDIA_PATH'); await add({ path: 'https://pictures.example/a.jpg', channels: ['shopee-id'] })
  t.now += 1000; await add({ path: '/assets/new.webp' }); assert.equal((await pub.catalogue(t.env, 'ID', t.now)).items.find((x: any) => x.media)!.media!.path, '/assets/new.webp')
})

test('R029 a fragrance name or occasion cannot carry a health claim into the shop', async () => {
  const id = t.w.ID.scent.pagi; await t.db.batch([t.db.q("UPDATE scent SET occasion='Relieves stress' WHERE id=?", id)]); await refuses(t.do('ID', 'marketing', 'scent.publish', { id, state: 'published', reason: 'Ready' }), 'CLAIM_REFUSED')
})

test('R083 a manager sees on the start page that a delivery approval runs out', async () => {
  const count = async () => (await t.view('ID', 'manager', 'work')).work.find((x: any) => x.id === 'renew')?.n ?? 0, was = await count()
  await t.approve('ID', 'warehouse', 'safety', 'lane', '', { carrier: 'Example', service: 'Road', direction: 'outward', mode: 'road', from: 'Jakarta', to: 'Java', max_ml: 100, max_units: 4, fee: 20000, classification: 'Example', contract: 'Example', accepted: true, promise_days: 3, expires: iso(t.now + 10 * DAY) }); assert.equal(await count(), was + 1)
})
