// Asks for the catalogue and the first bottle while the app's own code is still on its way. lib/api.ts picks the answer up; without this file the shop only starts later.
(() => {
  const at = /^\/(id|my)\/(?:id|ms|en)(?:\/(\w+)(?:\/([\w-]+))?)?\/?$/.exec(location.pathname); if (!at) return
  const url = '/api/v1/shop/catalogue?market=' + at[1].toUpperCase(), asked = fetch(url, { credentials: 'same-origin' })
  window.ronaEarly = { [url]: asked }
  asked.then(r => r.clone().json()).then(({ items }) => {
    const own = items.filter(i => i.own && i.kind === 'bottle'), first = !at[2] ? own.sort((a, b) => b.brightness - a.brightness)[0] : at[2] === 'scent' && own.find(i => i.slug === at[3])
    if (!first) return
    // The same address and sizes as Bottle in shop/stage.tsx, so the browser uses one download for both.
    const l = document.createElement('link'), file = '/assets/scent/bottle-' + first.family; l.rel = 'preload'; l.as = 'image'; l.fetchPriority = 'high'
    l.imageSizes = at[2] ? '(min-width: 1024px) 40vw, 60vw' : '(min-width: 1024px) 34vw, 60vw'; l.imageSrcset = `${file}-480.webp 480w, ${file}.webp 998w`; document.head.append(l)
  }).catch(() => {})
})()
