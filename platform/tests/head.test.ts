// What a link preview and a search engine read: the head that the Worker writes into the shop's pages.
import test, { after, before } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import worker from '../server/index.ts'
import { fill, first, secure, workerFirst } from '../server/head.ts'
import { checkConfig, checkSource, parse } from '../tools/gate.ts'
import { short } from '../web/src/shop/lib/head.ts'
import { open } from './rig.ts'
import type { Rig } from './rig.ts'

const web = import.meta.dirname + '/../web/', shell = String(readFileSync(web + 'index.html'))
let t: Rig; before(async () => { t = await open(Math.floor(Date.now() / 86400000) * 86400000) }); after(() => t.close())
const ask = async (path: string, extra: Record<string, unknown> = {}, init: RequestInit = {}) => {
  const r = await worker.fetch(new Request('https://rona.test' + path, init) as any, { ...t.env, ASSETS: { fetch: async () => new Response(shell) }, ...extra } as any, { waitUntil() {}, passThroughOnException() {} } as any), html = await r.text()
  const meta = (n: string) => new RegExp(`<meta (?:name|property)="${n}" content="([^"]*)">`).exec(html)?.[1] ?? null, ld = /<script type="application\/ld\+json">(.*?)<\/script>/s.exec(html)?.[1]
  return { status: r.status, headers: r.headers, html, meta, title: /<title>(.*?)<\/title>/.exec(html)?.[1], ld: ld ? JSON.parse(ld) : null }
}
const live = { PROFILE: 'live' }, relist = () => t.db.batch([t.db.q('DELETE FROM shop_page')])

test('R048 a shared product link names the product in the language and country of its address', async () => {
  for (const [path, lang, title, currency] of [['/id/id/scent/pagi', 'id', 'Pagi | Rona', 'IDR'], ['/my/ms/scent/pagi', 'ms', 'Pagi | Rona', 'MYR'], ['/my/en/scent/pagi', 'en', 'Pagi | Rona', 'MYR']] as const) {
    const p = await ask(path, live); assert.equal(p.status, 200); assert.equal(p.title, title); assert(p.html.includes(`<html lang="${lang}">`)); assert(p.html.includes('<div id="root">')); assert.equal(p.html.match(/<title>/g)!.length, 1); assert.equal(p.html.match(/name="description"/g)!.length, 1)
    assert.equal(p.meta('og:url'), 'https://rona.test' + path); assert.equal(p.meta('robots'), 'index,follow'); assert.equal(p.headers.get('x-robots-tag'), null); assert.equal(p.html.match(/hreflang=/g)!.length, 3)
    const list = JSON.parse(await (await worker.fetch(new Request('https://rona.test/api/v1/shop/catalogue?market=' + path.slice(1, 3).toUpperCase()) as any, t.env, { waitUntil() {} } as any)).text()), mine = list.items.filter((i: any) => i.slug === 'pagi'); assert.equal(p.ld.offers.length, mine.length)
    for (const [i, o] of p.ld.offers.entries()) { assert.equal(o.priceCurrency, currency); assert.equal(Math.round(Number(o.price) * (currency === 'MYR' ? 100 : 1)), mine[i].price); assert.equal(o.availability.endsWith('/InStock'), mine[i].stock.some((s: any) => s.level !== 'none')) }
    assert.equal(p.meta('og:description'), p.ld.description)
  }
})
test('R048 every preview picture exists, and a partner never gets the Rona bottle', async () => {
  const list = JSON.parse(await (await worker.fetch(new Request('https://rona.test/api/v1/shop/catalogue?market=ID') as any, t.env, { waitUntil() {} } as any)).text()); let partners = 0
  for (const i of list.items) { const src = new URL((await ask('/id/en/scent/' + i.slug)).meta('og:image')!).pathname; assert(existsSync(web + 'public' + src), src); if (!i.own) { partners++; assert(src.endsWith('/house.jpg'), src) } }
  assert(partners > 0); for (const p of ['/', '/my/en', '/id/ms/collection', '/my/id/sets', '/id/en/journal']) { const x = await ask(p); assert.equal(x.status, 200, p); assert(existsSync(web + 'public' + new URL(x.meta('og:image')!).pathname), p) }
})
test('R048 a withdrawn or unknown product answers like one that never was', async () => {
  const strip = (h: string) => h.replaceAll('sela', 'x').replaceAll('nothing', 'x'); await relist(); assert.equal((await ask('/id/en/scent/sela', live)).status, 200)
  await t.db.batch([t.db.q("UPDATE scent SET state='withdrawn' WHERE id=?", t.w.ID.scent.sela)]); await relist()
  try {
    const gone = await ask('/id/en/scent/sela', live), never = await ask('/id/en/scent/nothing', live); assert.equal(gone.status, 404); assert.equal(gone.meta('robots'), 'noindex,nofollow'); assert.equal(gone.ld, null); assert(!/canonical/.test(gone.html)); assert.equal(strip(gone.html), strip(never.html))
    const map = (await ask('/sitemap.txt', live)).html; assert(!map.includes('/id/en/scent/sela')); assert(map.includes('/my/en/scent/sela'))
  } finally { await t.db.batch([t.db.q("UPDATE scent SET state='published' WHERE id=?", t.w.ID.scent.sela)]); await relist() }
})
test('R048 the site map lists what the shop lists, once each, and only pages that open', async () => {
  const r = await ask('/sitemap.txt', live), urls = r.html.trim().split('\n'); assert.match(r.headers.get('content-type')!, /text\/plain/); assert.equal(new Set(urls).size, urls.length)
  for (const u of urls) { const p = await ask(new URL(u).pathname, live); assert.equal(p.status, 200, u); assert.equal(p.meta('robots'), 'index,follow', u) }
  assert(!urls.some(u => /bag|checkout|order|member|gift|visit|staff/.test(u))); assert((await ask('/robots.txt', live)).html.includes('Sitemap: https://rona.test/sitemap.txt'))
})
test('R113 a journal piece is previewed by its own title, and one under embargo is not there', async () => {
  const p = await ask('/id/en/journal/wear-first', live); assert.equal(p.title, 'Wear it before you choose | Rona'); assert.equal(p.meta('og:type'), 'article')
  await t.approve('ID', 'marketing', 'editor', 'article', 'later', { slug: 'later-on', type: 'story', title_id: 'Nanti saja', title_ms: 'Nanti dahulu', title_en: 'Secret launch', body_id: 'Isi nanti.', body_ms: 'Isi nanti.', body_en: 'Text for later.', markets: ['ID'], embargo: new Date(t.now + 9 * 86400000).toISOString().slice(0, 10), expires: new Date(t.now + 90 * 86400000).toISOString().slice(0, 10) })
  const q = await ask('/id/en/journal/later-on', live); assert.equal(q.status, 404); assert(!q.html.includes('Secret')); assert(!(await ask('/sitemap.txt', live)).html.includes('later-on'))
})
test('R048 example data is never offered to search engines and says what it is', async () => {
  const p = await ask('/id/en/scent/pagi'); assert.equal(p.meta('robots'), 'noindex,nofollow'); assert.match(p.headers.get('x-robots-tag')!, /noindex/); assert.match(p.meta('og:description')!, /^Preview\. Every product/); assert.equal((await ask('/sitemap.txt')).status, 404); assert.equal((await ask('/sitemap.xml')).status, 404); const moved = await ask('/sitemap.xml', live); assert.equal(moved.status, 301); assert.equal(moved.headers.get('location'), 'https://rona.test/sitemap.txt'); assert(!(await ask('/robots.txt')).html.includes('Sitemap'))
})
test('R048 text in a product can not break out of the head', async () => {
  const bad = `Pa"><script>alert(1)</script>$&$'`; const was = (await t.db.one('SELECT name FROM scent WHERE id=?', t.w.ID.scent.pagi))!.name
  await t.db.batch([t.db.q('UPDATE scent SET name=? WHERE id=?', bad, t.w.ID.scent.pagi)]); await relist()
  try { const p = await ask('/id/en/scent/pagi'); assert(!p.html.includes('<script>alert')); assert.equal(p.ld.name, bad); assert(p.meta('og:title')!.includes('&lt;script&gt;')); assert(p.meta('og:title')!.includes("$&amp;$'")) } finally { await t.db.batch([t.db.q('UPDATE scent SET name=? WHERE id=?', was, t.w.ID.scent.pagi)]); await relist() }
})
test('R015 the shop page still opens when the database does not answer', async () => {
  const p = await ask('/id/en/scent/pagi', { DB: { prepare() { throw new Error('down') } } }); assert.equal(p.status, 200); assert(p.html.includes('<div id="root">')); assert.match(p.headers.get('x-robots-tag')!, /noindex/)
  const h = await ask('/id/en/scent/pagi', {}, { method: 'HEAD' }); assert.equal(h.status, 200); assert.equal(h.html, '')
})
test('R048 an address typed without its language, in capitals or with a full stop previews the page it means', async () => {
  for (const [path, lang] of [['/my', 'ms'], ['/id', 'id']] as const) { const p = await ask(path, live), full = await ask(`${path}/${lang}`, live); assert.equal(p.status, 200, path); assert.equal(p.html, full.html); assert.equal(p.meta('og:url'), `https://rona.test${path}/${lang}`) }
  for (const [path, to] of [['/my/en/scent/Pagi', '/my/en/scent/pagi'], ['/id/en/scent/pagi.', '/id/en/scent/pagi'], ['/id/EN/collection?from=chat', '/id/en/collection?from=chat']] as const) { const p = await ask(path, live); assert.equal(p.status, 302, path); assert.equal(p.headers.get('location'), to); assert.equal((await ask(to, live)).status, 200) }
  // Never away from the shop, and never round in a circle.
  for (const path of ['/id/xx/scent/pagi', '/id//evil.example/scent/pagi', '/id/en/scent/a_b']) { const p = await ask(path, live); assert.equal(p.status, 404, path); assert.equal(p.headers.get('location'), null) }
})
test('R005 pages from the Worker carry the security headers of the static files', async () => {
  const block = String(readFileSync(web + 'public/_headers')).split(/\n(?=\/)/)[0]!.split('\n').slice(1).filter(Boolean).map(l => { const i = l.indexOf(':'); return [l.slice(0, i).trim(), l.slice(i + 1).trim()] }); assert.deepEqual(Object.fromEntries(block), secure)
  const p = await ask('/id/en'); for (const [k, v] of Object.entries(secure)) assert.equal(p.headers.get(k), v)
})
test('R013 a file that is not there answers 404 and is never kept, while every page address still opens', async () => {
  for (const path of ['/app/index-gone.js', '/app/shell-gone.css', '/assets/none.webp', '/favicon.ico']) for (const method of ['GET', 'HEAD']) { const p = await ask(path, {}, { method }); assert.equal(p.status, 404, path); assert.equal(p.headers.get('cache-control'), 'no-store'); assert.equal(p.html, ''); assert(!/html/.test(p.headers.get('content-type')!)) }
  for (const path of ['/staff', '/staff/orders/or_1', '/id/en/checkout', '/my/ms/bag?b=sk_1.2']) { const p = await ask(path); assert.equal(p.status, 200, path); assert(p.html.includes('<div id="root">')); assert.equal(p.headers.get('cache-control'), 'public, max-age=0, must-revalidate'); for (const [k, v] of Object.entries(secure)) assert.equal(p.headers.get(k), v) }
  assert.equal((await ask('/staff/orders', {}, { method: 'POST' })).status, 403)
})
test('R013 only pages that need a head cost a request, and the configuration names exactly those', () => {
  const c = parse(String(readFileSync(import.meta.dirname + '/../wrangler.example.jsonc'))); assert.deepEqual(c.assets.run_worker_first, first); assert(first.length <= 100); assert.equal(checkConfig({ ...c, assets: { ...c.assets, run_worker_first: true } }).length, 1); assert.equal(checkConfig({ ...c, assets: { ...c.assets, not_found_handling: 'single-page-application' } }).length, 1, 'a missing script would arrive as a page and stay for a year')
  for (const p of ['/id/en/bag', '/my/ms/checkout', '/id/id/order', '/staff', '/staff/orders', '/app/index.js', '/assets/share/home.jpg', '/sw.js', '/my/en/member']) assert(!workerFirst(p), p); for (const p of ['/', '/my/en', '/id/id/scent/pagi', '/api/v1/health']) assert(workerFirst(p), p)
  assert.deepEqual(checkSource('server/head.ts', "'https://schema.org'"), []); assert.equal(checkSource('server/public.ts', "'https://schema.org'").length, 1); assert.equal(checkSource('server/head.ts', "'https://schema.org.example'").length, 1)
})
test('a preview text ends at a sentence or a word', () => { assert.equal(short('Short.'), 'Short.'); const long = 'One sentence that runs on for a good while so that it counts here. ' + 'word '.repeat(60); assert(short(long).endsWith('here.')); assert(short('word '.repeat(60)).length <= 201); assert(!fill(shell, 'X', 'ms').includes('<title>')) })
