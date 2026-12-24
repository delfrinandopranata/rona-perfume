// Keeps the public page shell available offline. The API, staff data and anything with a query are never stored.
const name = 'rona-shell-1'
self.addEventListener('install', e => { self.skipWaiting(); e.waitUntil(caches.open(name).then(c => c.addAll(['/', '/assets/mark.svg']))) })
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== name).map(k => caches.delete(k)))).then(() => self.clients.claim())))
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url)
  if (e.request.method !== 'GET' || u.origin !== location.origin || u.search || u.pathname.startsWith('/api/')) return
  if (e.request.mode === 'navigate') return e.respondWith(fetch(e.request).catch(async () => (await caches.match('/')) ?? Response.error()))
  if (!/^\/(app|assets)\//.test(u.pathname)) return
  e.respondWith(caches.open(name).then(async c => { const hit = await c.match(e.request); if (hit) return hit; const r = await fetch(e.request); if (r.ok) c.put(e.request, r.clone()); return r }))
})
