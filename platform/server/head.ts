// The shop's pages for whoever does not run the app: chat apps that draw a link preview and search engines.
// The page itself stays the static one. Only its head is filled in, from the same list the shop shows, so a hidden product can't appear here.
import { Fail } from './core.ts'
import type { Env, Row } from './core.ts'
import { closed, journal } from './public.ts'
import { headOf, missing } from '../web/src/shop/lib/head.ts'
import { alternates, codes, href, indexable, mend, parse } from '../web/src/shop/lib/route.ts'
import type { Route } from '../web/src/shop/lib/route.ts'
import { copy } from '../web/src/shop/copy.ts'

/** Addresses that reach the Worker before the static files, exactly as in wrangler.example.jsonc. Bag, checkout, orders and staff pages stay static and cost no request. */
export const first = ['/api/*', '/', '/robots.txt', '/sitemap.txt', '/sitemap.xml', ...['id', 'my'].flatMap(m => [`/${m}`, ...codes.map(l => `/${m}/${l}`), ...['collection', 'sets', 'help', 'journal', 'journal/*', 'scent/*'].map(p => `/${m}/*/${p}`)])]
const firsts = first.map(p => new RegExp('^' + p.replace(/\./g, '\\.').replace(/\*/g, '.*') + '$'))
export const workerFirst = (path: string) => firsts.some(r => r.test(path))
/** The same as the first block of web/public/_headers, which covers static files only. A test compares the two. */
export const secure: Record<string, string> = {
  'X-Content-Type-Options': 'nosniff', 'X-Frame-Options': 'DENY', 'Referrer-Policy': 'no-referrer', 'Strict-Transport-Security': 'max-age=31536000', 'Cross-Origin-Opener-Policy': 'same-origin', 'Permissions-Policy': 'camera=(self), microphone=(), geolocation=(), payment=()',
  'Content-Security-Policy': "default-src 'self'; img-src 'self' data: blob:; style-src 'self'; script-src 'self'; font-src 'self'; worker-src 'self'; connect-src 'self'; object-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'"
}
const locale = ['id_ID', 'ms_MY', 'en_US'], safe = (t: string) => t.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!)
const price = (n: number, currency: string) => currency === 'MYR' ? (n / 100).toFixed(2) : String(n)
/** Rona's own bottle never stands for a partner, so a partner shows its approved picture or a plain card. */
const picture = (x: Row | null | undefined, home: boolean) => !x ? home ? 'home' : 'house' : x.own ? x.family : 'house'

function product(x: Row[], cat: Row, url: string, image: string, text: string) {
  const k = x[0]
  return { '@context': 'https://schema.org', '@type': 'Product', name: k.name, description: text, image, url, brand: { '@type': 'Brand', name: k.house },
    offers: x.map(i => ({ '@type': 'Offer', name: `${k.name}, ${i.kind === 'kit' ? 'set' : i.ml + ' ml'}`, url, price: price(i.price, cat.currency), priceCurrency: cat.currency, availability: 'https://schema.org/' + (cat.checkout && i.stock.some((s: Row) => s.level !== 'none') ? 'InStock' : 'OutOfStock'), seller: { '@type': 'Organization', name: cat.seller } })) }
}
/** What belongs in the head of one address, and whether the page exists. */
export async function describe(env: Env, route: Route | null, origin: string, now: number, list: (market: string) => Promise<string>, lang = 0) {
  const synthetic = env.PROFILE !== 'live', cat = route?.page === 'scent' ? JSON.parse(await list(route.market)) as Row : null
  const items = cat?.items.filter((i: Row) => i.slug === route!.slug) as Row[] | undefined, scent = items?.[0] ?? null
  // A closed country keeps its pages for the orders and gifts already made, but offers nothing to a search engine. One that never opened answers the same.
  const shut = !route || (synthetic && !route.slug) ? false : await closed(env, route.market, now).then(x => !!x, e => { if (e instanceof Fail) return true; throw e })
  const piece = route?.page === 'journal' && route.slug && !shut ? (await journal(env, route.market, now)).items.find(a => a.slug === route.slug) ?? null : null
  const l = route?.lang ?? lang, found = route ? headOf(route, scent as any, piece as any) : null, { title, text } = found ?? missing(l), clean = route && found ? href({ market: route.market, lang: l as 0 }, route.page, route.slug) : null
  const media = scent && !scent.own && /^\/assets\/[\w./-]+$/.test(scent.media?.path ?? '') ? scent.media : null, image = origin + (media?.path ?? `/assets/share/${picture(scent, route?.page === '')}.jpg`), about = (synthetic ? copy.demo[l] + ' ' : '') + text
  const tag = (k: 'name' | 'property', n: string, v: string) => `<meta ${k}="${n}" content="${safe(v)}">`, index = !!found && !synthetic && !shut && indexable({ ...route!, query: '' })
  const out = [`<title>${safe(title)}</title>`, tag('name', 'description', about), tag('name', 'robots', index ? 'index,follow' : 'noindex,nofollow'),
    tag('property', 'og:site_name', 'Rona'), tag('property', 'og:type', scent ? 'product' : piece ? 'article' : 'website'), tag('property', 'og:title', title), tag('property', 'og:description', about), tag('property', 'og:locale', locale[l]!),
    tag('property', 'og:image', image), ...(media ? [tag('property', 'og:image:alt', media.alt[l])] : [tag('property', 'og:image:width', '1200'), tag('property', 'og:image:height', '630')]), tag('name', 'twitter:card', 'summary_large_image')]
  if (clean) out.push(tag('property', 'og:url', origin + clean), `<link rel="canonical" href="${origin + clean}" data-shop>`, ...alternates(route!).map(a => `<link rel="alternate" hreflang="${a.hreflang}" href="${origin + a.href}" data-shop>`))
  // Only what the page shows too. `<` is written as an escape, so no text can end the element.
  if (scent) out.push(`<script type="application/ld+json">${JSON.stringify(product(items!, cat!, origin + clean, image, text)).replace(/</g, '\\u003c')}</script>`)
  return { head: out.join('\n'), lang: codes[l]!, status: found ? 200 : 404, index }
}
/** Fills the head of the static page. */
export const fill = (html: string, head: string, lang: string) => html.replace(/<html lang="\w+">/, () => `<html lang="${lang}">`).replace(/<meta name="description"[^>]*>\s*/, '').replace(/<title>[^<]*<\/title>/, () => head)

async function sitemap(env: Env, origin: string, now: number, list: (market: string) => Promise<string>) {
  const out: string[] = []
  for (const market of ['ID', 'MY'] as const) {
    // A country that has no shop yet has no pages to offer.
    let cat: Row; try { cat = JSON.parse(await list(market)) } catch (e) { if (e instanceof Fail) continue; throw e }
    if (cat.closed) continue
    const pages: [Route['page'], string][] = [['', ''], ['collection', ''], ['sets', ''], ['help', ''], ['journal', ''], ...[...new Set<string>(cat.items.map((i: Row) => i.slug))].map((x): [Route['page'], string] => ['scent', x]), ...(await journal(env, market, now)).items.map((a): [Route['page'], string] => ['journal', a.slug])]
    for (const [page, slug] of pages) for (const lang of [0, 1, 2] as const) out.push(origin + href({ market, lang }, page, slug))
  }
  return out.join('\n') + '\n'
}
/** A name that only a file can have. */
const fileName = /^\/(app|assets)\/|^\/[^/]+\.\w+$/
/** Answers a page address, and says so when a file is not there. Null for the API. */
export async function page(req: Request, env: Env, now: number, list: (market: string) => Promise<string>): Promise<Response | null> {
  const url = new URL(req.url), path = url.pathname; if (path.startsWith('/api/') || !['GET', 'HEAD'].includes(req.method)) return null
  const origin = env.ORIGIN ?? url.origin, synthetic = env.PROFILE !== 'live', say = (body: string, status: number, type: string, extra: Record<string, string> = {}) => new Response(req.method === 'HEAD' ? null : body, { status, headers: { ...secure, 'content-type': type + '; charset=utf-8', 'cache-control': 'public, max-age=0, must-revalidate', ...(synthetic ? { 'x-robots-tag': 'noindex, nofollow' } : {}), ...extra } })
  // Right after a release one server can already send the new page while another does not have its files yet. That answer must not stay in a browser, where files under /app/ are kept for a year.
  if (!workerFirst(path) && fileName.test(path)) return say('', 404, 'text/plain', { 'cache-control': 'no-store' })
  // Example pages may be read, because only then a search engine sees that they are not to be listed.
  if (path === '/robots.txt') return say(`User-agent: *\nAllow: /api/v1/shop/\nDisallow: /api/\nDisallow: /staff\n${synthetic ? '' : `Sitemap: ${origin}/sitemap.txt\n`}`, 200, 'text/plain')
  // Search engines ask for this name by themselves.
  if (path === '/sitemap.xml') return synthetic ? say('', 404, 'text/plain') : say('', 301, 'text/plain', { location: origin + '/sitemap.txt' })
  if (path === '/sitemap.txt') return synthetic ? say('', 404, 'text/plain') : say(await sitemap(env, origin, now, list), 200, 'text/plain', { 'cache-control': 'public, max-age=3600' })
  const file = await env.ASSETS!.fetch(new Request(url.origin + '/')), html = await file.text(); if (!file.ok) return new Response(html, { status: file.status, headers: secure })
  // The bag, the checkout and the staff side need no words for a preview.
  if (!workerFirst(path)) return say(html, 200, 'text/html')
  // `/my` names no language, so it stays as it is and the browser picks one. A preview shows the page in the country's own language.
  const bare = /^\/(id|my)$/.exec(path)?.[1], route = bare ? parse(`/${bare}/${bare === 'my' ? 'ms' : 'id'}`) : parse(path)
  // A link copied together with the full stop of its sentence, or in capitals, goes to the page it means.
  const right = route ? null : mend(path, { market: 'ID', lang: 0 }); if (right) return say('', 302, 'text/plain', { location: right + url.search })
  // A preview is never worth a page that does not open, so without the database the shop's own page goes out as it is.
  try { const { head, lang, status } = await describe(env, route, origin, now, list, Math.max(0, (codes as readonly string[]).indexOf(path.split('/')[2] ?? ''))); return say(fill(html, head, lang), status, 'text/html') } catch (e) {
    if (!(e instanceof Fail)) console.error(JSON.stringify({ at: now, path: 'page', type: (e as Error).name })); return say(html, 200, 'text/html')
  }
}
