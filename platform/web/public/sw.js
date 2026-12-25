// Keeps the app's own code, fonts and pictures for offline use. The API, staff data and anything with a query are never stored.
// The build writes its number here, so a new release has its own store and an old one is removed.
const name = 'rona-__BUILD__', own = p => /^\/(app|assets)\/[^?]+$/.test(p)
const keep = async (c, paths) => { for (const p of paths) if (own(p) && !await c.match(p)) { const r = await fetch(p).catch(() => null); if (good(r)) await c.put(p, r) } }
// A missing file answers with the page itself, which must not be stored as code.
const good = r => r?.ok && !/text\/html/.test(r.headers.get('content-type') ?? '')
self.addEventListener('install', e => e.waitUntil(caches.open(name).then(async c => {
  const page = await fetch('/', { cache: 'reload' }); if (!page.ok) throw new Error('no page'); const html = await page.clone().text(); await c.put('/', page)
  await keep(c, ['/assets/mark.svg', ...[...html.matchAll(/(?:src|href)="([^"]+)"/g)].map(m => m[1])])
})))
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== name).map(k => caches.delete(k)))).then(() => self.clients.claim())))
self.addEventListener('message', e => {
  // A new release waits until the person says so, or until every Rona page is closed.
  if (e.data === 'now') return self.skipWaiting()
  if (Array.isArray(e.data?.files)) e.waitUntil(caches.open(name).then(c => keep(c, e.data.files.filter(f => typeof f === 'string').slice(0, 60))))
})
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url)
  if (e.request.method !== 'GET' || u.origin !== location.origin || u.search || u.pathname.startsWith('/api/')) return
  // Without a connection, and when the host itself refuses (its daily limit, or a fault), the kept page opens and says so in the shop's own words.
  if (e.request.mode === 'navigate') return e.respondWith((async () => { const r = await fetch(e.request).catch(() => null); return r && r.status !== 429 && r.status < 500 ? r : (await (await caches.open(name)).match('/')) ?? r ?? Response.error() })())
  if (own(u.pathname)) e.respondWith(caches.open(name).then(async c => { const hit = await c.match(e.request); if (hit) return hit; const r = await fetch(e.request); if (good(r)) await c.put(e.request, r.clone()); return r }))
})
