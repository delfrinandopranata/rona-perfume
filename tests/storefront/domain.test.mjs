import test from 'node:test'
import assert from 'node:assert/strict'
import { scents } from '../../web/storefront/dev/fixtures.ts'
import { search, facets, noFilters, sellable, toQuery, fromQuery, slips } from '../../web/storefront/src/domain/search.ts'
import { recommend, answered } from '../../web/storefront/src/domain/quiz.ts'
import * as basket from '../../web/storefront/src/domain/basket.ts'
import { money, perMl } from '../../web/storefront/src/domain/money.ts'
import { parse, href, indexable, alternates } from '../../web/storefront/src/domain/route.ts'
const ID = scents('ID'), MY = scents('MY')
const find = (q, extra = {}, all = ID) => search(all, { ...noFilters, q, ...extra }).map(s => s.slug)

test('R048 local synonyms find the same scent in every language', () => {
  for (const q of ['jasmine', 'melati', 'melur']) assert(find(q).includes('sela'), q)
})
test('R048 tolerates one slip but not nonsense', () => {
  assert(find('jasmin').includes('sela')); assert(find('cendnaa').includes('bara')); assert.equal(find('pgai')[0], 'pagi')
  assert.deepEqual(find('zzzzqq'), []); assert.equal(slips('abc', 'abcdefgh', 1), 2)
})
test('R048 hidden, restricted and tester variants never reach results or facets', () => {
  assert(!find('').includes('lama')); assert(!facets(ID).houses.includes('Withdrawn Example'))
  assert(!find('', {}, MY).includes('veil-07')); assert(!facets(MY).houses.includes('Studio Example'))
  assert(!sellable(ID[0]).some(o => o.kind === 'tester'))
})
test('R048 format, budget and stock must hold for the same offer', () => {
  assert(!find('', { format: 'bottle', max: 100000 }).includes('pagi'))
  assert(!find('', { format: 'sample', available: true }).includes('bara'))
})
test('R048 filters survive the address bar and reject junk', () => {
  const f = { ...noFilters, q: 'teh hijau', family: 'fresh', max: 400000, available: true }
  assert.deepEqual(fromQuery(toQuery(f)), f)
  assert.deepEqual(fromQuery('family=hack&max=-1&intensity=9'), noFilters)
})
test('R045 skipping every question gives an unranked list with no reasons', () => {
  const r = recommend(ID, { dislikes: [] })
  assert(!answered({ dislikes: [] })); assert.equal(r.length, 5); assert(r.every(x => x.score === 0 && !x.reasons.length))
})
test('R045 a disliked note lowers rank even against a full match', () => {
  const like = { brightness: 'bright', warmth: 'cool', family: 'fresh', occasion: 'day' }
  assert.equal(recommend(ID, { ...like, dislikes: [] })[0].scent.slug, 'pagi')
  assert.equal(recommend(ID, { ...like, dislikes: ['greentea'] }).at(-1).scent.slug, 'pagi')
})
test('R049 each country keeps its own basket', () => {
  let b = basket.setQty(basket.emptyBaskets(), 'ID', 'S01', 2); b = basket.setQty(b, 'MY', 'S02', 1)
  assert.deepEqual(b, { ID: [{ sku: 'S01', qty: 2 }], MY: [{ sku: 'S02', qty: 1 }] })
  assert.deepEqual(basket.setQty(b, 'ID', 'S01', 0).MY, b.MY); assert.throws(() => basket.setQty(b, 'ID', 'S01', 1.5))
})
test('R047 withdrawn, tester and over-limit lines are flagged, not dropped', () => {
  assert.deepEqual(basket.stale(ID, [{ sku: 'X01', qty: 1 }, { sku: 'T01', qty: 1 }, { sku: 'P01', qty: 3 }, { sku: 'S01', qty: 1 }, { sku: 'gone', qty: 1 }]), ['X01', 'T01', 'P01', 'gone'])
})
test('R049 a changed quote lists what changed', () => {
  const q = (t, total = t) => ({ lines: [{ sku: 'S01', qty: 1, total: t }], total })
  assert.deepEqual(basket.quoteChanges(q(5), q(5)), []); assert.deepEqual(basket.quoteChanges(q(5), q(7)), [{ sku: 'S01', from: 5, to: 7 }])
  assert.deepEqual(basket.quoteChanges(q(5), q(5, 9)), [{ sku: '', from: 5, to: 9 }])
})
test('a tampered device basket is cleaned', () => {
  const store = v => ({ getItem: () => v })
  assert.deepEqual(basket.loadBaskets(store('{')), basket.emptyBaskets())
  assert.deepEqual(basket.loadBaskets(store(JSON.stringify({ ID: [{ sku: 'S01', qty: 1, price: 1 }, { sku: 'S01', qty: 2 }, { sku: 'S02', qty: 99 }] }))).ID, [{ sku: 'S01', qty: 1 }])
})
test('language never changes the currency', () => {
  for (const l of ['id', 'ms', 'en']) { assert.match(money(389000, 'ID', l), /389[.,]000/); assert.match(money(11900, 'MY', l), /119[.,]00/) }
  assert.throws(() => money(1.5, 'ID', 'en')); assert.equal(perMl(99000, 2, 3), 16500); assert.throws(() => perMl(1, 0))
})
test('clean addresses keep country and language apart', () => {
  const r = parse('/my/en/scent/pagi'); assert.equal(r.market, 'MY'); assert.equal(r.lang, 'en'); assert.equal(href(r, 'scent', 'pagi'), '/my/en/scent/pagi')
  assert.equal(parse('/xx/en'), null); assert.equal(parse('/my/en/scent/<x>'), null)
  assert(indexable(r)); assert(!indexable(parse('/my/en/order'))); assert.equal(alternates(r).length, 3)
})
