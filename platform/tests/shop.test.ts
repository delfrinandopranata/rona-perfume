// Customer rules that run in the browser, checked against the catalogue the real server sends.
import { fitting, takesCredit, usable } from '../web/src/shop/lib/credit.ts'
import test, { after, before } from 'node:test'
import assert from 'node:assert/strict'
import { remindOn, reminder } from '../web/src/shop/lib/calendar.ts'
import { open } from './rig.ts'
import type { Rig } from './rig.ts'
import * as pub from '../server/public.ts'
import { bestStore, findItem, group, isSet } from '../web/src/shop/lib/catalogue.ts'
import { cheaper, emptyBaskets, join, maxLines, packed, quoteChanges, setQty, shift, stale, unpacked } from '../web/src/shop/lib/basket.ts'
import * as device from '../web/src/shop/lib/device.ts'
import { perMl } from '../web/src/shop/lib/money.ts'
import { answered, recommend } from '../web/src/shop/lib/quiz.ts'
import { alternates, href, indexable, mend, parse, shared, sharing } from '../web/src/shop/lib/route.ts'
import { near, sameSet, steps } from '../web/src/shop/lib/near.ts'
import { closest, facets, fromQuery, leftOut, noFilters, priced, refused, search, shown, slips, toQuery } from '../web/src/shop/lib/search.ts'
import type { Filters } from '../web/src/shop/lib/search.ts'
import { copy } from '../web/src/shop/copy.ts'
import type { Catalogue, Quote, Scent } from '../web/src/shop/lib/types.ts'

let t: Rig, cat: Record<'ID' | 'MY', Catalogue>, all: Record<'ID' | 'MY', Scent[]>
before(async () => {
  t = await open(); const get = async (m: string) => ({ ...(await pub.catalogue(t.env, m, t.now)), checkout: true }) as unknown as Catalogue
  cat = { ID: await get('ID'), MY: await get('MY') }; all = { ID: group(cat.ID.items), MY: group(cat.MY.items) }
})
after(() => t.close())
const find = (q: string, extra: Partial<Filters> = {}, m: 'ID' | 'MY' = 'ID') => search(all[m], { ...noFilters, q, ...extra }, t.w[m].store, m).map(s => s.slug)
const memory = (start: Record<string, string> = {}) => { const m = new Map(Object.entries(start)); return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => { m.set(k, v) }, removeItem: (k: string) => { m.delete(k) }, m } }

test('R048 the list says what buyers gave each perfume, and sorts by it', async () => {
  const e = t.w.ID.entity, scents = (await t.db.all("SELECT id,slug FROM scent WHERE entity=? AND slug IN ('pagi','sela','bara')", e)), of = (slug: string) => scents.find(x => x.slug === slug)!.id
  const add = (id: string, slug: string, rating: number, state = 'approved') => t.db.q("INSERT INTO doc(id,entity,kind,subject,state,rev,live_rev,data,expires,editor,reviewer,updated) VALUES(?,?,'review',?,?,1,1,?,NULL,'customer',NULL,?)", 'rv_rated_' + id, e, of(slug), state, JSON.stringify({ rating, text: 'Example review.', lang: 2, order: 'o' }), t.now)
  const list = async (m: string) => group(((await pub.catalogue(t.env, m, t.now)) as unknown as Catalogue).items), before = await list('ID'), was = (slug: string) => before.find(x => x.slug === slug)!.rated
  assert.equal(was('sela'), undefined); assert.equal(was('bara'), undefined)
  // One that waits and one that was refused count for nothing.
  await t.db.batch([add('1', 'sela', 5), add('2', 'sela', 4), add('3', 'sela', 4), add('4', 'sela', 1, 'review'), add('5', 'sela', 1, 'rejected'), add('6', 'bara', 5)])
  try {
    const now = await list('ID'), got = (slug: string) => now.find(x => x.slug === slug)!.rated; assert.deepEqual(got('sela'), { average: 4.3, n: 3 }); assert.deepEqual(got('bara'), { average: 5, n: 1 }); assert.equal((await list('MY')).find(x => x.slug === 'sela')!.rated, undefined, 'another country')
    const slugs = (a: Scent[]) => search(a, { ...noFilters, sort: 'rated' }, t.w.ID.store).map(x => x.slug); assert.deepEqual(slugs(now).slice(0, 2), ['bara', 'sela']); assert.equal(slugs(now).length, now.length)
    // Among equals the one that more people rated goes first.
    assert.deepEqual(slugs(now.map(x => x.slug === 'sela' ? { ...x, rated: { average: 5, n: 3 } } : x)).slice(0, 2), ['sela', 'bara']); assert.equal(fromQuery('sort=rated').sort, 'rated'); assert.equal(toQuery({ ...noFilters, sort: 'rated' }), 'sort=rated')
  } finally { await t.db.batch([t.db.q("DELETE FROM doc WHERE id LIKE 'rv_rated_%'")]) }
})
test('R048 local names for one smell find the same scent', () => { for (const q of ['jasmine', 'melati', 'melur']) assert(find(q).includes('sela'), q) })
test('R048 a search written as a sentence finds what a shopper means, in all three languages', () => {
  const daily = all.ID.filter(x => x.occasion === 'day').map(x => x.slug), evening = all.ID.filter(x => x.occasion === 'evening').map(x => x.slug)
  for (const q of ['parfum segar untuk siang', 'minyak wangi segar untuk pejabat', 'a fresh scent for the office']) { const got = find(q); assert.equal(got[0], 'pagi', q); assert(got.every(k => daily.includes(k)), q) }
  for (const q of ['wangi untuk malam', 'perfume for evening']) assert.deepEqual(find(q).sort(), [...evening].sort(), q)
  const strong = all.ID.filter(x => !isSet(x) && x.intensity > 3).map(x => x.slug); for (const q of ['parfum kuat', 'something strong']) assert.deepEqual(find(q).sort(), [...strong].sort(), q)
  assert.equal(find('parfum').length, find('').length, 'words that say nothing about a scent leave the list whole'); assert(find('akar wangi').length > 0 && find('akar wangi').length < find('').length); assert.equal(find('parfum xyzzy').length, 0)
})
test('R048 search forgives one slip but not nonsense', () => {
  assert(find('jasmin').includes('sela')); assert(find('cendnaa').includes('bara')); assert.equal(find('pgai')[0], 'pagi')
  assert.deepEqual(find('zzzzqq'), []); assert.equal(slips('abc', 'abcdefgh', 1), 2)
})
test('R048 a house not released in a country appears in no result, filter or choice', () => {
  assert(find('').includes('veil')); assert(!find('', {}, 'MY').includes('veil')); assert(facets(all.MY).houses.length < facets(all.ID).houses.length)
  assert(![...all.ID, ...all.MY].some(s => s.items.some(i => !['bottle', 'partner', 'vial', 'kit'].includes(i.kind))))
})
test('R048 everyday searches for a person, a gift, a size or a low price lead somewhere', () => {
  for (const q of ['parfum pria', 'minyak wangi lelaki', 'perfume for women']) assert.equal(find(q).length, all.ID.length, q)
  for (const q of ['hadiah', 'kado', 'gift', 'hadiah ibu', 'kado untuk pacar', 'gift for my wife']) assert.deepEqual(find(q), ['trio'], q)
  for (const q of ['30ml', '30 ml', 'parfum 30 ml']) { const got = find(q); assert(got.includes('pagi') && got.every(k => all.ID.find(x => x.slug === k)!.items.some(i => i.ml === 30)), q) }
  const price = (k: string) => all.ID.find(x => x.slug === k)!.items[0]!.price
  for (const q of ['murah', 'cheap perfume']) { const got = find(q).map(price); assert.equal(got.length, all.ID.length, q); assert.deepEqual(got, [...got].sort((a, b) => a - b), q) }
  assert(find('murah', { sort: 'high' }).map(price)[0]! >= price(find('murah')[0]!)); assert.deepEqual(find('pgi'), ['pagi']); assert.deepEqual(find('zzz'), [])
})
test('R048 a price in the search is a limit, in the money of the country', () => {
  for (const [q, m, max] of [['di bawah 100 ribu', 'ID', 100000], ['parfum dibawah 400rb', 'ID', 400000], ['under 100k', 'ID', 100000], ['Rp 100.000', 'ID', 100000], ['maksimal 1,5 juta', 'ID', 1500000], ['under 100', 'ID', 100000], ['bawah RM50', 'MY', 5000], ['under RM 49.90', 'MY', 4990], ['120 ringgit', 'MY', 12000], ['30 ml di bawah 400 ribu', 'ID', 400000]] as const) assert.equal(priced(q, m).max, max, q)
  for (const q of ['30 ml', 'parfum 30ml', '212', 'melati', 'no 5']) assert.deepEqual(priced(q, 'ID'), { q, max: null }, q)
  for (const m of ['ID', 'MY'] as const) { const q = m === 'ID' ? 'di bawah 100 ribu' : 'bawah RM50', got = find(q, {}, m), max = priced(q, m).max!; assert(got.length > 0, q); assert(got.every(k => all[m].find(x => x.slug === k)!.items.some(i => i.price <= max)), q) }
  assert.deepEqual(find('kayu di bawah 400 ribu'), find('kayu', { max: 400000 }))
})
test('R048 a search that finds nothing still shows scents, and says which kind they are', () => {
  const near = (q: string, f: Partial<Filters> = {}) => { const c = closest(all.ID, { ...noFilters, ...f, q }, t.w.ID.store); return [c.some, c.scents.map(x => x.slug)] as const }
  assert.deepEqual(find('melati oud'), []); assert.deepEqual(near('melati oud'), [true, find('melati')]); assert.deepEqual(near('bvlgari'), [false, find('')])
  assert.deepEqual(near('oud', { family: 'fresh' }), [false, find('', { family: 'fresh' })], 'the other filters stay'); assert.deepEqual(near('', { max: 1 }), [false, []])
})
test('R048 what a shopper does not want is left out, and an unknown word is never taken for a promise', () => {
  const whole = find('').sort(), jasmine = find('melati'), less = whole.filter(k => !jasmine.includes(k) && k !== 'trio'); assert(jasmine.includes('sela') && less.length > 0, 'the set holds a vial of Sela')
  for (const q of ['tanpa melati', 'parfum tanpa aroma melur', 'without jasmine', 'no jasmin', 'perfume without any jasmine']) assert.deepEqual(find(q).sort(), less, q)
  assert.deepEqual(find('segar tanpa melati'), find('segar').filter(k => less.includes(k))); assert.deepEqual(find('tanpa melati di bawah 100 ribu').sort(), find('', { max: 100000 }).filter(k => less.includes(k)).sort()); assert(find('not too strong').every(k => !find('strong').includes(k)))
  assert.deepEqual(refused('fresh without jasmine or musk'), { q: 'fresh', out: ['jasmine', 'musk'] }); assert.deepEqual(refused('no 5'), { q: 'no 5', out: [] }); assert.deepEqual(refused('nona manis'), { q: 'nona manis', out: [] }); assert.deepEqual(refused('segar tanpa'), { q: 'segar', out: [] }); assert.deepEqual(find('tidak mahal'), find('murah'))
  assert.deepEqual(leftOut(all.ID, 'tanpa melati dan alkohol', 'ID'), { out: ['melati'], unknown: ['alkohol'] }); assert.deepEqual(find('tanpa alkohol').sort(), whole)
  const c = closest(all.ID, { ...noFilters, q: 'bvlgari tanpa melati' }, t.w.ID.store); assert.deepEqual(c.scents.map(x => x.slug).sort(), less, 'the nearest scents leave it out too')
})
test('R048 size, budget and stock must hold for the same format', () => {
  assert(!find('', { format: 'bottle', max: 100000 }).includes('pagi')); assert(find('', { format: 'vial', max: 100000 }).includes('pagi'))
  assert.deepEqual(search(all.ID, { ...noFilters, available: true }, 'no-such-store'), [])
})
test('R048 a tile sells the size that was asked for', () => {
  const pagi = all.ID.find(x => x.slug === 'pagi')!, tile = (f: Partial<Filters>) => shown(pagi, { ...noFilters, ...f }, t.w.ID.store, 'ID')
  assert.equal(tile({}), pagi.items[0]); for (const f of [{ q: 'di bawah 100 ribu' }, { max: 100000 }, { format: 'vial' }] as const) { assert.equal(tile(f).kind, 'vial'); assert(tile(f).price <= 100000) }
  assert.equal(tile({ max: 1 }), pagi.items[0], 'a scent shown beside the search keeps its first size')
})
test('R048 filters survive the address bar and junk is ignored', () => {
  const f: Filters = { ...noFilters, q: 'teh hijau', family: 'fresh', max: 400000, available: true, sort: 'high' }
  assert.deepEqual(fromQuery(toQuery(f)), f); assert.deepEqual(fromQuery('family=hack&max=-1&intensity=9&sort=x'), noFilters)
})
test('a returning customer is offered the credit that ends first, and only for a Rona bottle', () => {
  const credit = (expires: number, state = 'granted', code: string | null = 'C' + expires) => ({ value: 1, state, expires, code }), of = (...credits: any[]) => ({ credits }) as any
  assert.equal(usable([of(credit(900)), of(credit(500), credit(100))], 200)?.code, 'C500'); assert.equal(usable([of(credit(500, 'redeemed'), credit(500, 'granted', null))], 200), null)
  const id = (own: boolean, kind: string) => all.ID.flatMap(x => x.items).find(i => i.own === own && i.kind === kind)!.id; assert(takesCredit(all.ID, [id(true, 'vial'), id(true, 'bottle')])); assert(!takesCredit(all.ID, [id(true, 'vial'), id(true, 'kit'), id(false, 'partner')]))
  // One made from points also fits a partner's bottle, and the one that ends first steps aside when it does not fit the bag.
  const both = [{ credits: [credit(500)], spare: [{ ...credit(900), any: true }] }] as any; assert.equal(usable(both, 200)?.code, 'C500'); assert.equal(fitting(both, all.ID, [id(true, 'bottle')], 200)?.code, 'C500'); assert.equal(fitting(both, all.ID, [id(false, 'partner')], 200)?.code, 'C900'); assert.equal(fitting(both, all.ID, [id(true, 'vial'), id(true, 'kit')], 200), null)
})
test('three vials that are also a ready-made set are offered as that set, and nothing else is', () => {
  for (const m of ['ID', 'MY'] as const) {
    const store = t.w[m].store, vial = (name: string) => all[m].find(x => x.name === name)!.items.find(i => i.kind === 'vial')!, three = ['Bara', 'Pagi', 'Sela'].map(vial), ids = three.map(v => v.id), got = sameSet(all[m], ids, store)!
    assert.equal(got.kit.kind, 'kit'); assert.equal(got.sum, three.reduce((a, v) => a + v.price, 0)); assert(got.kit.price <= got.sum); assert(sameSet(all[m], [...ids].reverse(), store))
    for (const no of [[], ids.slice(1), [ids[0]!, ids[0]!, ids[1]!], [...ids.slice(1), got.kit.id], ['gone', ...ids.slice(1)]]) assert.equal(sameSet(all[m], no, store), null); assert.equal(sameSet(all[m], ids, 'another store'), null, 'only a set that is there')
    const dear = all[m].map(x => (isSet(x) ? { ...x, items: x.items.map(i => ({ ...i, price: got.sum + 1 })) } : x)); assert.equal(sameSet(dear, ids, store), null, 'never for more money')
  }
})
test('R048 the collection sorts by the price its tiles show, and a search still narrows it', () => {
  for (const m of ['ID', 'MY'] as const) { const prices = (sort: 'low' | 'high') => find('', { sort }, m).map(k => all[m].find(x => x.slug === k)!.items[0]!.price), low = prices('low'); assert.deepEqual(low, [...low].sort((a, b) => a - b)); assert.deepEqual(prices('high'), [...low].reverse()) }
  assert(find('kayu', { sort: 'low' }).length < find('', { sort: 'low' }).length)
})
test('R045 skipping every question ranks nothing', () => { const r = recommend(all.ID, { dislikes: [] }); assert(!answered({ dislikes: [] })); assert(r.length >= 4); assert(r.every(x => x.score === 0 && !x.reasons.length)) })
test('a product page leads on to the nearest scents and says truly how they differ', () => {
  for (const m of ['ID', 'MY'] as const) for (const of of all[m]) {
    const got = near(all[m], of); assert(got.length > 0 && got.length <= 3); assert(!got.includes(of)); assert(got.every(x => !isSet(x))); if (isSet(of)) assert.deepEqual(got.map(x => x.name), [of.copy[2]!.opening, of.copy[2]!.heart, of.copy[2]!.drydown], 'a set shows exactly its own vials')
    for (const to of got) for (const k of steps(of, to)) assert({ softer: to.intensity < of.intensity, stronger: to.intensity > of.intensity, brighter: to.brightness > of.brightness, deeper: to.brightness < of.brightness, warmer: to.warmth > of.warmth, cooler: to.warmth < of.warmth }[k], `${of.slug} to ${to.slug}: ${k}`)
  }
  const pagi = all.ID.find(x => x.slug === 'pagi')!; assert.deepEqual(steps(pagi, pagi), [])
})
test('R045 one disliked note outweighs a full match', () => {
  const like = { brightness: 'bright', warmth: 'cool', family: 'fresh', occasion: 'day' } as const
  assert.equal(recommend(all.ID, { ...like, dislikes: [] })[0]!.scent.slug, 'pagi'); assert.equal(recommend(all.ID, { ...like, dislikes: ['green tea'] }).at(-1)!.scent.slug, 'pagi')
})
test('R049 each country keeps its own bag', () => {
  let b = setQty(emptyBaskets(), 'ID', 'a', 2); b = setQty(b, 'MY', 'b', 1)
  assert.deepEqual(b, { ID: [{ sku: 'a', qty: 2 }], MY: [{ sku: 'b', qty: 1 }] }); assert.deepEqual(setQty(b, 'ID', 'a', 0).MY, b.MY); assert.throws(() => setQty(b, 'ID', 'a', 1.5)); assert.equal(setQty(b, 'ID', 'a', 50).ID[0]!.qty, 9)
})
test('R049 a bag that was sent reads back as it was, junk stays out, and it joins a bag only once', () => {
  const sent = [{ sku: 'sk_A-b_9', qty: 2 }, { sku: 'sk_c', qty: 1 }]; assert.deepEqual(unpacked(packed(sent)), sent); assert.deepEqual(unpacked(packed(sent) + '.'), sent, 'a full stop behind the link'); assert.deepEqual(unpacked(''), [])
  assert.deepEqual(unpacked('b=a.0,a.12,<b>.1,a,.3,b.2,b.5,' + 'x'.repeat(41) + '.1'), [{ sku: 'b', qty: 2 }]); assert.equal(unpacked('b=' + Array.from({ length: 50 }, (_, i) => `a${i}.1`).join()).length, 20)
  const mine = [{ sku: 'sk_c', qty: 3 }, { sku: 'z', qty: 1 }], once = join(mine, sent); assert.deepEqual(once, { lines: [...mine, sent[0]], left: 0 }); assert.deepEqual(join(once.lines, sent), once)
  const full = Array.from({ length: 19 }, (_, i) => ({ sku: 'f' + i, qty: 1 })); assert.deepEqual([join(full, sent).lines.length, join(full, sent).left], [20, 1])
})
test('R047 lines that cannot be bought are flagged, not dropped', () => {
  const s01 = t.w.ID.sku.S01!; assert.deepEqual(stale(all.ID, [{ sku: s01, qty: 1 }, { sku: 'gone', qty: 1 }], t.w.ID.store), ['gone']); assert.deepEqual(stale(all.ID, [{ sku: s01, qty: 1 }], 'elsewhere'), [s01]); assert.equal(findItem(all.ID, 'gone'), null)
})
test('R049 a new quote lists exactly what changed', () => {
  const q = (net: number, total = net) => ({ lines: [{ sku: 'a', name: 'Pagi', qty: 1, net }], total }) as unknown as Quote
  assert.deepEqual(quoteChanges(q(5), q(5)), []); assert.deepEqual(quoteChanges(q(5), q(7)), [{ sku: 'a', name: 'Pagi', from: 5, to: 7 }]); assert.deepEqual(quoteChanges(q(5), q(5, 9)), [{ sku: '', name: '', from: 5, to: 9 }])
})
test('a tampered or full device store never breaks the shop', () => {
  assert.deepEqual(device.loadBaskets(memory({ 'rona.bag.v1': '{' })), emptyBaskets())
  assert.deepEqual(device.loadBaskets(memory({ 'rona.bag.v1': JSON.stringify({ ID: [{ sku: 'a', qty: 1, price: 1 }, { sku: 'a', qty: 2 }, { sku: 'b', qty: 99 }] }) })).ID, [{ sku: 'a', qty: 1 }])
  const shelf = memory({ 'rona.told.v1': '[5,"x"]' }); device.addTold(shelf, 7); device.addTold(shelf, 7); device.addTold(shelf, null); assert.deepEqual(device.loadTold(shelf), [7, 5])
  const row = [{ key: 'a', market: 'ID', at: 2 }, { key: 'b', market: 'ID', at: 1 }] as const; assert.deepEqual(['', device.nthOf(1), 'n=3', 'n=0', 'x'].map(q => device.fromNth(q, [...row])), ['a', 'b', '', 'a', 'a'])
  assert.deepEqual(device.loadWait(memory({ 'rona.wait.v1': JSON.stringify(['a', 1, '', 'x'.repeat(90), 'b']) })), ['a', 'b']); assert.deepEqual(device.loadWait(memory({ 'rona.wait.v1': '{' })), [])
  assert.doesNotThrow(() => device.saveList({ ...memory(), setItem() { throw new Error('full') } }, ['pagi']))
})
test('R052 order keys stay for this visit unless the customer agrees, and are forgotten on request', () => {
  const visit = memory(), kept = memory(), key = device.newKey(); assert.equal(key.length, 40); assert.equal(device.readKey(device.showKey(key).toLowerCase()), key); assert.equal(device.readKey('short'), null)
  device.addKey(visit, kept, { key, market: 'ID', at: 1 }, false); assert.equal(kept.m.size, 0); assert.equal(device.loadKeys(visit, kept).length, 1)
  device.addKey(visit, kept, { key, market: 'ID', at: 1 }, true); assert.equal(device.loadKeys(memory(), kept)[0]!.key, key); device.forget(visit, kept); assert.equal(visit.m.size + kept.m.size, 0)
})
test('country and language are separate parts of an address', () => {
  const r = parse('/my/en/scent/pagi')!; assert.equal(r.market, 'MY'); assert.equal(r.lang, 2); assert.equal(href(r, 'scent', 'pagi'), '/my/en/scent/pagi')
  assert.equal(parse('/xx/en'), null); assert.equal(parse('/my/en/scent/<x>'), null); assert(indexable(r)); assert(!indexable(parse('/my/en/order')!)); assert(!indexable(parse('/my/en/member')!)); assert.equal(alternates(r).length, 3)
})
test('an address typed in capitals, cut short or with a full stop behind it still leads to its page', () => {
  const at = { market: 'MY', lang: 2 } as const
  for (const [typed, leads] of [['/id', '/id/en'], ['/my', '/my/en'], ['/MY/MS', '/my/ms'], ['/ID/EN/scent/Pagi', '/id/en/scent/pagi'], ['/my/en/scent/pagi.', '/my/en/scent/pagi'], ['/scent/pagi', '/my/en/scent/pagi'], ['/collection', '/my/en/collection'], ['/en', '/my/en']] as const) assert.equal(mend(typed, at), leads, typed)
  for (const lost of ['/xx/yy', '/id/id/nope', '/my/en/scent/a/b', '/my/en/scent/<x>']) assert.equal(mend(lost, at), null, lost)
})
test('price per ml is for comparison and never fractional', () => { assert.equal(perMl(99000, 2), 49500); assert.equal(perMl(389000, 30), 12967); assert.throws(() => perMl(1, 0)) })
test('the first visit opens on the store that has stock', () => { assert.equal(bestStore(cat.ID), t.w.ID.store); assert.equal(bestStore({ stores: [], items: [] }), ''); assert.equal(all.ID.filter(isSet).length, 1) })
test('every customer phrase exists in three languages with the same blanks', () => {
  const holes = (x: string) => [...x.matchAll(/\{\w+\}/g)].map(m => m[0]).sort().join()
  for (const [k, v] of Object.entries(copy)) { assert.equal(v.length, 3, k); assert(v.every(x => x.trim()), k); assert(v.every(x => holes(x) === holes(v[0])), k); assert(!v.some(x => /—/.test(x)), k) }
})

test('a shared list reads back what was sent, and nothing else gets in', () => {
  assert.deepEqual(shared(sharing(['pagi', 'sela'])), ['pagi', 'sela']); assert.deepEqual(shared('s=Pagi%2CSELA.'), ['pagi', 'sela']); assert.deepEqual(shared('s=pagi,pagi,<b>,' + 'x'.repeat(61)), ['pagi', 'b'])
  assert.deepEqual(shared(''), []); assert.deepEqual(shared('size=vial'), []); assert.equal(shared('s=' + Array.from({ length: 50 }, (_, i) => 'a' + i).join()).length, 30); assert(!indexable(parse('/id/en/compare', 's=pagi')!))
})
test('the collection is filtered by daytime or evening', () => {
  const at = (occasion: 'day' | 'evening') => search(all.ID, { ...noFilters, occasion }, '', 'ID'), day = at('day'), evening = at('evening'); assert(day.length && evening.length)
  assert(day.every(x => x.occasion === 'day') && evening.every(x => x.occasion === 'evening')); assert.deepEqual(facets(all.ID).occasions, ['day', 'evening'])
  assert.deepEqual(facets(day).occasions, ['day'], 'a moment without a scent is not offered'); assert.deepEqual(facets(day.map(x => ({ ...x, occasion: 'Weddings' }))).occasions, [], 'nor one the shop has no word for')
  assert.equal(toQuery({ ...noFilters, occasion: 'evening' }), 'occasion=evening'); assert.equal(fromQuery('occasion=evening').occasion, 'evening'); assert.equal(fromQuery('occasion=night').occasion, '')
})
test('a credit reminder falls a week before the end, on the country\'s own day, and never after it', () => {
  const now = Date.parse('2026-12-29T03:00:00Z'), tz = 'Asia/Jakarta'
  assert.equal(remindOn(Date.parse('2027-02-01T16:59:00Z'), tz, now), '20270125'); assert.equal(remindOn(Date.parse('2027-02-01T17:00:00Z'), tz, now), '20270126', 'midnight in Jakarta')
  assert.equal(remindOn(now + 3 * 86400000, tz, now), '20261230'); assert.equal(remindOn(now + 3600000, tz, now), null); assert.equal(remindOn(now - 1, tz, now), null)
  const text = reminder({ day: '20270125', id: 'credit-1', title: 'RONA; a, b', about: 'x\ny' }, now); assert(text.includes('DTSTART;VALUE=DATE:20270125\r\n')); assert(text.includes('SUMMARY:RONA\\; a\\, b\r\n')); assert(text.includes('DESCRIPTION:x y\r\n')); assert(text.endsWith('END:VCALENDAR\r\n'))
})
test('a line moves between the bag and later, adds up to nine and never pushes another out', () => {
  const full = Array.from({ length: maxLines }, (_, i) => ({ sku: 'x' + i, qty: 1 })), a = [{ sku: 'a', qty: 6 }]
  assert.deepEqual(shift(a, [], 'a'), { from: 0, to: 6 }); assert.deepEqual(shift(a, [{ sku: 'a', qty: 5 }], 'a'), { from: 0, to: 9 }); assert.equal(shift(a, full, 'a'), null); assert.deepEqual(shift([{ sku: 'x1', qty: 2 }], full, 'x1'), { from: 0, to: 3 }); assert.equal(shift(a, [], 'b'), null)
  const s = memory({ 'rona.later.v1': JSON.stringify({ ID: [{ sku: 'a', qty: 2 }, { sku: 'a', qty: 1 }, { sku: 'b', qty: 99 }], MY: 'x' }) }); assert.deepEqual(device.loadLater(s), { ID: [{ sku: 'a', qty: 2 }], MY: [] }); device.forget(s); assert.deepEqual(device.loadLater(s), { ID: [], MY: [] })
  // The price goes with the product, and junk is no price.
  device.saveWas(s, { a: 100, b: 200 }, { ID: [{ sku: 'a', qty: 1 }], MY: [] }); assert.deepEqual(device.loadWas(s), { a: 100 }); assert.deepEqual(device.loadWas(memory({ 'rona.was.v1': '{"a":-1,"b":"9","c":1.5,"d":7}' })), { d: 7 }); assert.deepEqual(device.loadWas(memory({ 'rona.was.v1': '[1]' })), {})
  // A lower price is told once. A price that falls further is news again.
  const i = all.ID.find(x => x.slug === 'pagi')!.items[0]!, kept = [{ sku: i.id, qty: 1 }], by = (was: number, read = {}) => cheaper(all.ID, kept, { [i.id]: was }, read).map(x => x.by)
  assert.deepEqual([by(i.price + 5), by(i.price), by(i.price - 5), by(i.price + 5, { [i.id]: i.price }), by(i.price + 5, { [i.id]: i.price + 1 })], [[5], [], [], [], [5]]); device.addLow(s, { a: 5 }); device.addLow(s, { b: 6 }); assert.deepEqual(device.loadLow(s), { a: 5, b: 6 })
})
