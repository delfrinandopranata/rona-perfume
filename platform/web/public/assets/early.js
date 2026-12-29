// Shows the first scent on its colour and asks for its bottle and the catalogue while the app's own code is still on its way.
// lib/api.ts picks the catalogue up, and shop/shell.tsx takes the picture off once the page's own stands in the same place. Without this file the shop only starts later.
// First of all, a page whose own code did not arrive tries again by itself. That happens in the first moments after a release, when not every server has the new files yet.
(() => {
  const own = () => [...document.querySelectorAll('script[src^="/app/"],link[href^="/app/"]')], count = 'rona.again', waits = [1500, 3000, 6000, 12000, 24000]; let asked = false
  /** Fetches the files anew, past whatever the browser kept, and opens the page again. False once it has tried enough, or cannot count. */
  window.ronaAgain = () => {
    if (asked) return true; if (!navigator.onLine) return false
    let n; try { n = +(sessionStorage.getItem(count) ?? 0); if (!(n < waits.length)) return false; sessionStorage.setItem(count, String(n + 1)) } catch { return false }
    return asked = !!setTimeout(() => Promise.allSettled(own().map(e => fetch(e.src || e.href, { cache: 'reload' }))).then(() => location.reload()), waits[n])
  }
  // The entry sets the mark as it starts, which is always before the load event. A style sheet that is missing counts as an empty one. The count ends only once all of it is there, or a page could open again for ever.
  const check = () => {
    if (document.readyState !== 'complete' || !own().length) return
    if (!window.ronaUp || own().some(e => e.rel === 'stylesheet' && !e.sheet?.cssRules.length)) window.ronaAgain()
    else if (window.ronaUp === 'open') try { sessionStorage.removeItem(count) } catch { /* Nothing was counted. */ }
  }
  addEventListener('load', () => setTimeout(check)); addEventListener('rona-open', check)
})();
(() => {
  // The scents a first visit most often opens on. A wrong or missing line costs time, never correctness: the catalogue decides what is shown.
  const known = { pagi: 'fresh', sela: 'floral', bara: 'woody' }
  let kept = null; try { kept = localStorage.getItem('rona.market.v1') } catch { /* storage is off */ }
  const at = /^\/(id|my)\/(?:id|ms|en)(?:\/(\w+)(?:\/([\w-]+))?)?\/?$/.exec(location.pathname) ?? (location.pathname === '/' ? ['', /MY/.test(kept ?? '') ? 'MY' : 'ID'] : null); if (!at || location.search === '?size=vial') return
  const home = !at[2], slug = home ? 'pagi' : at[2] === 'scent' ? at[3] : undefined; let asking = ''
  // The same address and sizes as Bottle in shop/stage.tsx, so the browser uses one download for both.
  const sizes = home ? '(min-width: 1024px) 34vw, 60vw' : '(min-width: 1024px) 40vw, 60vw', file = family => '/assets/scent/bottle-' + family, set = family => `${file(family)}-480.webp 480w, ${file(family)}.webp 998w`
  const bottle = family => {
    if (!family || family === asking) return; asking = family
    const l = document.createElement('link'); l.rel = 'preload'; l.as = 'image'; l.fetchPriority = 'high'; l.imageSizes = sizes; l.imageSrcset = set(family); document.head.append(l)
  }
  const first = slug === undefined ? undefined : known[slug], box = (tag, name, ...inside) => { const e = document.createElement(tag); e.className = name; e.append(...inside); return e }
  // The opening of Home and Product, class for class. A narrow phone wraps its menu and a wide product page has two columns, so there the page draws its own. So it does when the visitor's text is not the usual size.
  const stage = () => {
    const img = box('img', 'relative size-full object-contain'), word = box('p', 'absolute inset-x-0 grid h-[.78em] content-center text-center font-display leading-[.78] tracking-[-.02em] whitespace-nowrap text-(--word) uppercase top-[5%] ' + (home ? '[--high:62svh] lg:top-[4%] lg:[--high:min(62svh,(.96*max(36rem,100svh-7.5rem)-21rem)/.78)]' : ''), slug)
    img.width = 998; img.height = 1174; img.alt = ''; img.fetchPriority = 'high'; img.sizes = sizes; img.srcset = set(first); img.src = file(first) + '-480.webp'; word.style.fontSize = `min(${((home ? 92 : 94) / slug.length / .72).toFixed(2)}cqi, ${home ? 'var(--high)' : '50svh'})`
    const all = box('div', '@container pointer-events-none absolute inset-x-0 top-43 z-[1] overflow-clip bg-(--field) sm:top-40 ' + (home ? 'h-[min(46svh,96vw)] lg:top-28 lg:h-[max(36rem,calc(100svh-7.5rem))]' : 'h-[min(48svh,100vw)]'), word,
      box('div', 'absolute inset-x-0 grid place-items-center ' + (home ? 'bottom-[5%] lg:bottom-[7%]' : 'bottom-[6%]'), box('div', 'relative aspect-[998/1174] animate-[set-down_1s_var(--ease-pour)] h-[min(35svh,74vw)] ' + (home ? 'lg:h-[min(62svh,33vw)] xl:h-[min(62svh,40vw)]' : ''), box('span', 'absolute inset-x-[-6%] bottom-[-4%] h-[12%] bg-[radial-gradient(closest-side,rgb(30_6_8/.42),transparent)]'), img)))
    all.id = 'early'; all.ariaHidden = 'true'; all.dataset.field = first
    // Not before the style sheet counts: laid out without it, the drawing would jump into place. And not after the page itself stands, as in a tab opened in the background.
    const put = () => { if (!document.documentElement.dataset.field) return; if (document.body && getComputedStyle(document.documentElement).getPropertyValue('--field')) document.body.append(all); else requestAnimationFrame(put) }; put()
  }
  // The shell takes this off again once the page itself stands.
  if (first) { document.documentElement.dataset.field = first; bottle(first); if (innerWidth >= 360 && (home || innerWidth < 1024) && getComputedStyle(document.documentElement).fontSize === '16px') stage() }
  const url = '/api/v1/shop/catalogue?market=' + at[1].toUpperCase(), asked = fetch(url, { credentials: 'same-origin' }); window.ronaEarly = { [url]: asked }
  asked.then(r => r.clone().json()).then(({ items }) => {
    const own = items.filter(i => i.own && i.kind === 'bottle'); if (slug !== undefined) bottle((home ? own.sort((a, b) => b.brightness - a.brightness)[0] : own.find(i => i.slug === slug))?.family)
  }).catch(() => {})
})()
