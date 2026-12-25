// What a chat app or a search engine reads from an address of the shop, without running the page.
import { readFileSync } from 'node:fs'
import worker from '../../../platform/server/index.ts'
import { assert, check } from '../lib/platform.ts'
import type { Rig, Row } from '../lib/platform.ts'

type M = 'ID' | 'MY'
const shell = String(readFileSync(import.meta.dirname + '/../../../platform/web/index.html')), DAY = 86400000, low = (m: M) => m.toLowerCase()
const fresh = (r: Rig) => r.db.batch([r.db.q('DELETE FROM shop_page')])
/** A page as a live shop answers it. The shop's list is made anew first, as it is after a staff change. */
async function read(r: Rig, path: string, env: Row = { PROFILE: 'live' }) {
  await fresh(r); const a = await worker.fetch(new Request('https://rona.test' + path) as any, { ...r.env, ASSETS: { fetch: async () => new Response(shell) }, ...env } as any, { waitUntil() {}, passThroughOnException() {} } as any), html = await a.text(), one = (x: RegExp) => x.exec(html)?.[1] ?? null
  return { status: a.status, html, title: one(/<title>(.*?)<\/title>/s), robots: one(/name="robots" content="([^"]*)"/), image: one(/property="og:image" content="([^"]*)"/), product: /application\/ld\+json/.test(html) }
}
const map = async (r: Rig) => (await read(r, '/sitemap.txt')).html.split('\n').filter(Boolean), index = (p: Row) => p.status === 200 && /(^|,)index/.test(p.robots ?? 'index') && !/noindex/.test(p.robots ?? '')
const hidden = (p: Row, name: string) => [...(p.status === 404 ? [] : [`answers ${p.status}`]), ...(p.html.toLowerCase().includes(name.toLowerCase() + '<') || p.title?.includes(name) ? ['names it'] : []), ...(p.product ? ['has product details'] : []), ...(index(p) ? ['is offered to search engines'] : [])]

for (const m of ['ID', 'MY'] as M[]) {
  check('R048.1 R047.1', `${m}: a product that is not on sale here has no preview, no product details and no line in the site map`, async r => {
    const w = r.w[m], other = m === 'ID' ? 'MY' : 'ID', bad: string[] = [], at = `/${low(m)}/en/scent/pagi`, name = (await r.db.one('SELECT name FROM scent WHERE id=?', w.scent.pagi))!.name as string
    assert(index(await read(r, at))); assert((await map(r)).some(u => u.endsWith(at)))
    const cases: [string, string[], string[]][] = [['a draft', ["UPDATE scent SET state='draft' WHERE id=?1"], ["UPDATE scent SET state='published' WHERE id=?1"]], ['withdrawn', ["UPDATE scent SET state='withdrawn' WHERE id=?1"], ["UPDATE scent SET state='published' WHERE id=?1"]], ['without a product file', [`UPDATE doc SET state='retired' WHERE kind='dossier.${m}' AND subject IN (SELECT id FROM sku WHERE scent=?1)`], [`UPDATE doc SET state='approved' WHERE kind='dossier.${m}' AND subject IN (SELECT id FROM sku WHERE scent=?1)`]], ['without a price', ['UPDATE price SET starts=starts+9000000000000 WHERE sku IN (SELECT id FROM sku WHERE scent=?1)'], ['UPDATE price SET starts=starts-9000000000000 WHERE sku IN (SELECT id FROM sku WHERE scent=?1)']]]
    for (const [what, off, on] of cases) { await r.db.batch(off.map(s => r.db.q(s, w.scent.pagi))); for (const l of ['id', 'ms', 'en']) for (const f of hidden(await read(r, `/${low(m)}/${l}/scent/pagi`), name)) bad.push(`${what}, ${l}: ${f}`); const u = await map(r); if (u.some(x => new RegExp(`^/${low(m)}/\\w+/scent/pagi$`).test(new URL(x).pathname))) bad.push(what + ': in the site map'); if (!u.some(x => x.endsWith(`/${low(other)}/en/scent/pagi`))) bad.push(what + ': gone in the other country too'); await r.db.batch(on.map(s => r.db.q(s, w.scent.pagi))) }
    // A hold made by the safety team, through the product itself.
    w.who.safety.stepUp = r.now + 300000; const skus = await r.db.all('SELECT id FROM sku WHERE scent=?', w.scent.pagi); for (const k of skus) await r.do(m, 'safety', 'switch.set', { scope: 'sku', target: k.id, state: 'held', reason: 'Label question', starts: Date.now() - 1000, review_day: '2027-01-30' }); for (const f of hidden(await read(r, at), name)) bad.push('on hold: ' + f); if ((await map(r)).some(x => x.endsWith(at))) bad.push('on hold: in the site map')
    assert.deepEqual(bad, [])
  })
  check('R048.1', `${m}: a country whose shop is closed is not offered to search engines, and the other country stays`, async r => {
    const w = r.w[m], other = m === 'ID' ? 'MY' : 'ID', bad: string[] = []; w.who.owner.stepUp = r.now + 300000; await r.do(m, 'owner', 'shop.open', { open: false, reason: 'Closing' })
    const u = await map(r); if (u.some(x => new URL(x).pathname.startsWith(`/${low(m)}/`))) bad.push('the site map lists the closed country'); assert(u.some(x => new URL(x).pathname.startsWith(`/${low(other)}/`)))
    for (const p of ['', '/collection', '/sets', '/journal', '/journal/wear-first', '/scent/pagi']) { const x = await read(r, `/${low(m)}/en${p}`); if (x.status >= 500) bad.push(`${p}: ${x.status}`); if (index(x)) bad.push(`${p || '/'} is offered to search engines (${x.status}, robots ${x.robots})`); if (x.product) bad.push(p + ': product details') }
    assert(index(await read(r, `/${low(other)}/en`))); assert(index(await read(r, `/${low(other)}/en/scent/pagi`))); await r.db.batch([r.db.q("UPDATE setting SET value='0' WHERE key='storefront'")]); const none = await read(r, '/sitemap.txt'); if (none.status !== 200 || none.html.trim()) bad.push(`both closed: ${none.status}`); assert.deepEqual(bad, [])
  })
  check('R020.1 R113.1', `${m}: a preview uses no picture whose rights ended and no journal piece before its day`, async r => {
    const w = r.w[m], at = `/${low(m)}/en/scent/pagi`, was = await read(r, at), media = JSON.parse((await r.db.one('SELECT data FROM doc WHERE id=?', w.doc.media))!.data) as Row; assert(was.image)
    await r.db.batch([r.db.q('UPDATE doc SET expires=? WHERE id=?', Date.now() - DAY, w.doc.media)]); const now = await read(r, at); assert(now.image && now.status === 200); for (const p of Object.values(media)) if (typeof p === 'string' && p.startsWith('/')) assert(!now.html.includes(p), 'an expired picture: ' + p)
    const day = (n: number) => new Date(Date.now() + n * DAY).toISOString().slice(0, 10), piece = (slug: string, more: Row) => r.approve(m, 'marketing', 'editor', 'article', slug, { slug, type: 'story', title_id: 'Rahsia ' + slug, title_ms: 'Rahsia ' + slug, title_en: 'Rahsia ' + slug, body_id: 'Isi rahsia.', body_ms: 'Isi rahsia.', body_en: 'Isi rahsia.', markets: [m], embargo: day(-3), expires: day(60), ...more })
    await piece('early', { embargo: day(5) }); await piece('open', {}); const u = await map(r), early = await read(r, `/${low(m)}/en/journal/early`), foreign = await read(r, `/${m === 'ID' ? 'my' : 'id'}/en/journal/open`); assert(index(await read(r, `/${low(m)}/en/journal/open`))); assert(u.some(x => x.endsWith('/journal/open')))
    assert.equal(early.status, 404); assert(!/rahsia/i.test(early.html)); assert(!u.some(x => x.endsWith('/journal/early'))); assert.equal(foreign.status, 404, 'a piece for the other country'); assert(!/rahsia/i.test(foreign.html))
  })
  check('R048.1', `${m}: an odd address is answered as an unknown page, never with an error`, async r => {
    const bad: string[] = []; for (const p of ['/scent/nothing', '/scent/', '/scent/__proto__', '/scent/constructor', '/scent/PAGI', '/scent/%E0%A4%A', '/scent/%00', '/scent/pagi/more', '/scent/pagi%22%3E%3Cscript%3Ealert(1)%3C/script%3E', '/journal/nothing', '/scent/' + 'a'.repeat(3000)]) { const x = await read(r, `/${low(m)}/en${p}`).catch(e => ({ status: 'crash ' + e.message, html: '', robots: null, product: false }) as any); if (typeof x.status !== 'number' || x.status >= 500) bad.push(`${p.slice(0, 40)}: ${x.status}`); else if (index(x)) bad.push(`${p.slice(0, 40)}: offered to search engines`); if (/<script>alert/.test(x.html)) bad.push(p + ': runs') } assert.deepEqual(bad, [])
  })
}
