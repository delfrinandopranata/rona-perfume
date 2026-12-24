// Shows the first scent's colour and asks for its bottle and the catalogue while the app's own code is still on its way.
// lib/api.ts picks the catalogue up. Without this file the shop only starts later.
(() => {
  // The scents a first visit most often opens on. A wrong or missing line costs time, never correctness: the catalogue decides what is shown.
  const known = { '': 'fresh', pagi: 'fresh', sela: 'floral', bara: 'woody' }
  let kept = null; try { kept = localStorage.getItem('rona.market.v1') } catch { /* storage is off */ }
  const at = /^\/(id|my)\/(?:id|ms|en)(?:\/(\w+)(?:\/([\w-]+))?)?\/?$/.exec(location.pathname) ?? (location.pathname === '/' ? ['', /MY/.test(kept ?? '') ? 'MY' : 'ID'] : null); if (!at) return
  const home = !at[2], slug = home ? '' : at[2] === 'scent' ? at[3] : undefined; let asking = ''
  // The same address and sizes as Bottle in shop/stage.tsx, so the browser uses one download for both.
  const bottle = family => {
    if (!family || family === asking) return; asking = family
    const l = document.createElement('link'), file = '/assets/scent/bottle-' + family; l.rel = 'preload'; l.as = 'image'; l.fetchPriority = 'high'
    l.imageSizes = home ? '(min-width: 1024px) 34vw, 60vw' : '(min-width: 1024px) 40vw, 60vw'; l.imageSrcset = `${file}-480.webp 480w, ${file}.webp 998w`; document.head.append(l)
  }
  const first = slug === undefined ? undefined : known[slug]
  // The shell takes this off again once the page itself stands.
  if (first) { document.documentElement.dataset.field = first; bottle(first) }
  const url = '/api/v1/shop/catalogue?market=' + at[1].toUpperCase(), asked = fetch(url, { credentials: 'same-origin' }); window.ronaEarly = { [url]: asked }
  asked.then(r => r.clone().json()).then(({ items }) => {
    const own = items.filter(i => i.own && i.kind === 'bottle'); if (slug !== undefined) bottle((home ? own.sort((a, b) => b.brightness - a.brightness)[0] : own.find(i => i.slug === slug))?.family)
  }).catch(() => {})
})()
