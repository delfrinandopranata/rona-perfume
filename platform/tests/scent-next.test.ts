// A change of a published fragrance waits beside it. The shop and the till go on selling what was approved until the change is published.
import { afterEach, beforeEach, test } from 'node:test'
import assert from 'node:assert/strict'
import { open, refuses } from './rig.ts'
import type { Rig } from './rig.ts'

let t: Rig; beforeEach(async () => { t = await open() }); afterEach(async () => { await t.close() })
type M = 'ID' | 'MY'
const see = (m: M, who = 'marketing') => t.view(m, who, 'scent', { id: t.w[m].scent.pagi })
const input = (x: any, more: Record<string, unknown> = {}) => ({ id: x.id, house: x.house, name: x.name, slug: x.slug, family: x.family, concentration: x.concentration, intensity: x.intensity, brightness: x.brightness, warmth: x.warmth, perfumer: x.perfumer, occasion: x.occasion, copy: x.copy, ...more })
const publish = (m: M, next?: string, who = 'marketing') => t.do(m, who, 'scent.publish', { id: t.w[m].scent.pagi, state: 'published', reason: 'Read', ...(next ? { next } : {}) })

for (const m of ['ID', 'MY'] as const) test(`R018 ${m}: a correction does not take a fragrance off sale`, async () => {
  const x = await see(m), k = t.w[m].sku.S01!, story = 'A corrected story.'; assert.equal(x.state, 'published'); assert.equal(x.next, null)
  const r = await t.do(m, 'marketing', 'scent.save', input(x, { occasion: 'Morning', copy: x.copy.filter((c: any) => c.lang === 2).map((c: any) => ({ ...c, story })) })); assert.equal(r.waits, true)
  let y = await see(m); assert.equal(y.state, 'published'); assert.equal(y.occasion, x.occasion); assert.deepEqual(y.copy, x.copy); assert.equal(y.rev, x.rev); await t.sale(m, k)
  assert.equal(y.next.data.occasion, 'Morning'); assert.equal(y.next.data.copy.length, 3, 'the other languages are there as they are'); assert.equal(y.next.data.copy[2].story, story); assert(y.next.by); assert.equal((await see(m, 'cashier')).next, null, 'the till reads only what is approved')
  assert.equal((await t.view(m, 'marketing', 'catalogue')).scents.find((s: any) => s.id === x.id).next, 1)
  // Whoever publishes has read exactly this version.
  await refuses(publish(m), 'STALE'); const first = y.next.id; await t.do(m, 'buyer', 'scent.save', input(y, { ...y.next.data, perfumer: 'Example' })); await refuses(publish(m, first), 'STALE')
  y = await see(m); assert.equal(y.next.data.occasion, 'Morning'); await publish(m, y.next.id, 'safety'); y = await see(m); assert.deepEqual([y.state, y.occasion, y.perfumer, y.copy[2].story, y.copy[0], y.rev, y.next], ['published', 'Morning', 'Example', story, x.copy[0], x.rev + 1, null]); await t.sale(m, k)
})
test('R018 a waiting change is dropped, refused for its claims, or kept while the fragrance is withdrawn', async () => {
  const x = await see('ID'), id = x.id; await refuses(t.do('ID', 'marketing', 'scent.drop', { id }), 'SCENT_NEXT')
  await t.do('ID', 'marketing', 'scent.save', input(x, { occasion: 'Relieves stress' })); await refuses(publish('ID', (await see('ID')).next.id), 'CLAIM_REFUSED'); await refuses(t.do('ID', 'cashier', 'scent.drop', { id }), 'FORBIDDEN'); await t.do('ID', 'marketing', 'scent.drop', { id }); assert.equal((await see('ID')).next, null)
  // Saved without any difference, nothing waits. This also takes back what waited.
  await t.do('ID', 'marketing', 'scent.save', input(x, { occasion: 'Evening' })); await t.do('ID', 'marketing', 'scent.save', input(x)); assert.equal((await see('ID')).next, null)
  const other = (await t.view('ID', 'marketing', 'catalogue')).scents.find((s: any) => s.id !== id); await refuses(t.do('ID', 'marketing', 'scent.save', input(x, { slug: other.slug })), 'DUPLICATE')
  await t.do('ID', 'marketing', 'scent.save', input(x, { occasion: 'Evening' })); await t.do('ID', 'marketing', 'scent.publish', { id, state: 'withdrawn', reason: 'x' }); let y = await see('ID'); assert.equal(y.state, 'withdrawn'); assert.equal(y.next.data.occasion, 'Evening')
  await t.do('ID', 'marketing', 'scent.save', input(y, { ...y.next.data, occasion: 'Night' })); y = await see('ID'); assert.equal(y.occasion, x.occasion); await publish('ID', y.next.id); y = await see('ID'); assert.deepEqual([y.state, y.occasion, y.next], ['published', 'Night', null])
})
test('R018 a fragrance with products keeps its house', async () => {
  const x = await see('ID'), h = (await t.view('ID', 'marketing', 'catalogue')).houses.find((h: any) => h.id !== x.house)
  await refuses(t.do('ID', 'marketing', 'scent.save', input(x, { house: h.id })), 'SCENT_HOUSE')
  const n = await t.do('ID', 'buyer', 'scent.save', input(x, { id: undefined, slug: 'new-one', name: 'New' })); await t.do('ID', 'buyer', 'scent.save', input(x, { id: n.id, slug: 'new-one', name: 'New', house: h.id })); assert.equal((await t.view('ID', 'buyer', 'scent', { id: n.id })).house, h.id)
})
