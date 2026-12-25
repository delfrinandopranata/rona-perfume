// Storefront shell: address, country, language, bag and what is kept on the device.
import { Suspense, lazy, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import { contact, shop, useLoad } from '../lib/api.ts'
import { install, useApp } from '../lib/app.ts'
import { langs, lang, setLang, useLang } from '../lib/lang.ts'
import type { Lang } from '../lib/lang.ts'
import { Link, go, useUrl } from '../lib/router.tsx'
import { Button, Notice } from '../ui/index.tsx'
import { ShopContext, explain } from './context.tsx'
import type { Act, Shop } from './context.tsx'
import { s } from './lang.ts'
import { Head, Wait } from './parts.tsx'
import { onField } from './stage.tsx'
import { count, emptyBaskets, fit, noSets, setQty } from './lib/basket.ts'
import { bestStore, group } from './lib/catalogue.ts'
import * as device from './lib/device.ts'
import { alternates, href, indexable, parse } from './lib/route.ts'
import type { Page, Route } from './lib/route.ts'
import type { Catalogue, Market } from './lib/types.ts'
import { Collection } from './browse/Collection.tsx'
import { Home } from './browse/Home.tsx'
import { Product } from './browse/Product.tsx'

/** Pages after the choice itself. Their code comes once the first page stands, so it never holds up a picture. */
const loads: (() => Promise<unknown>)[] = [], Lost = () => <div className="py-16"><Notice tone="warn" action={<Button look="plain" size="sm" onClick={() => location.reload()}>{s('retry')}</Button>}>{s('e_OFFLINE')}</Notice></div>
function later(load: () => Promise<() => React.ReactNode>) { loads.push(load); return lazy(() => load().then(x => ({ default: x }), () => ({ default: Lost }))) }
const Finder = later(() => import('./browse/Finder.tsx').then(x => x.Finder)), Sets = later(() => import('./browse/Sets.tsx').then(x => x.Sets)), Bag = later(() => import('./order/Bag.tsx').then(x => x.Bag))
const Compare = later(() => import('./browse/Compare.tsx').then(x => x.Compare)), Checkout = later(() => import('./order/Checkout.tsx').then(x => x.Checkout)), Gift = later(() => import('./order/Gift.tsx').then(x => x.Gift)), Orders = later(() => import('./order/Orders.tsx').then(x => x.Orders)), Journal = later(() => import('./journal/Journal.tsx').then(x => x.Journal)), Member = later(() => import('./member/Member.tsx').then(x => x.Member)), Visit = later(() => import('./member/Visit.tsx').then(x => x.Visit))
const screens: Record<Page, React.ComponentType> = { '': Home, collection: Collection, scent: Product, finder: Finder, compare: Compare, sets: Sets, bag: Bag, checkout: Checkout, order: Orders, member: Member, journal: Journal, gift: Gift, visit: Visit }
const titles: Record<Exclude<Page, '' | 'scent'>, Parameters<typeof s>[0]> = { collection: 'col_t', finder: 'quiz_t', compare: 'cmp_t', sets: 'sets_t', bag: 'bag_t', checkout: 'co_t', order: 'or_t', member: 'me_t', journal: 'jr_t', gift: 'gf_t', visit: 'vi_t' }
const toast = 'inline-flex min-h-11 shrink-0 items-center font-bold whitespace-nowrap underline underline-offset-4'
const kept = window.localStorage, visit = window.sessionStorage

function meta(name: string, value: string) { let m = document.head.querySelector<HTMLMetaElement>(`meta[name="${name}"]`); if (!m) { m = document.createElement('meta'); m.name = name; document.head.append(m) } m.content = value }
function useHead(route: Route | null, cat: Catalogue | null) {
  useEffect(() => {
    const scent = route?.page === 'scent' ? cat?.items.find(i => i.slug === route.slug) : null
    const name = !route || (route.page === 'scent' && !scent) ? '' : route.page === '' ? s('home_t') : scent ? `${scent.name}, ${scent.house}` : s(titles[route.page as Exclude<Page, '' | 'scent'>])
    document.title = name ? `${name} | Rona` : 'Rona'
    meta('description', scent ? scent.copy[route!.lang]!.story : s('home_b'))
    // Example data must never be indexed, and neither may a missing or private page.
    meta('robots', route && cat && !cat.synthetic && !cat.closed && indexable(route) && (route.page !== 'scent' || scent) ? 'index,follow' : 'noindex,nofollow')
    document.head.querySelectorAll('link[data-shop]').forEach(l => l.remove())
    if (route && indexable(route)) for (const a of [{ rel: 'canonical', hreflang: '', href: href(route, route.page, route.slug) }, ...alternates(route).map(x => ({ rel: 'alternate', ...x }))]) {
      const l = document.createElement('link'); l.rel = a.rel; if (a.hreflang) l.hreflang = a.hreflang; l.href = location.origin + a.href; l.dataset.shop = ''; document.head.append(l)
    }
  })
}
/** Takes off the picture that assets/early.js drew: when the page's own bottle is ready in the same place, or at once if the page shows something else or is touched. */
function settle(ready: boolean) {
  const early = document.getElementById('early'); if (!early) return
  const mine = document.querySelector<HTMLImageElement>('main section img'), off = () => early.remove()
  if (!ready || mine?.getAttribute('src') !== early.querySelector('img')!.getAttribute('src')) return off()
  for (const e of ['pointerdown', 'keydown', 'popstate']) addEventListener(e, off, { once: true, capture: true })
  Promise.all([mine!.decode(), ...early.getAnimations({ subtree: true }).map(a => a.finished)]).then(off, off)
}
/** When the control in use disappears or is switched off, the focus would fall back to the top of the page. It goes to the nearest part that is still there instead. */
function keepFocus() {
  let last: Element | null = null, around: HTMLElement[] = []
  const note = (e: FocusEvent) => { last = e.target as Element; around = []; for (let n = last.parentElement; n; n = n.parentElement) if (n.matches('ul,form,section,article,main')) around.push(n) }
  const look = () => {
    if (!last || (last.isConnected && !last.matches(':disabled')) || (document.activeElement ?? document.body) !== document.body) return
    const at = around.find(n => n.isConnected) ?? document.getElementById('main'); last = null; if (!at) return
    if (!at.hasAttribute('tabindex')) { at.tabIndex = -1; at.style.outline = 'none' }
    at.focus({ preventScroll: true })
  }
  const seen = new MutationObserver(() => requestAnimationFrame(look)); seen.observe(document.getElementById('root')!, { childList: true, subtree: true, attributeFilter: ['disabled'] })
  document.addEventListener('focusin', note); return () => { seen.disconnect(); document.removeEventListener('focusin', note) }
}
export default function ShopShell() {
  const url = useUrl(), [path = '/', query = ''] = url.split('?'), current = useLang(), route = parse(path, query, { market: device.loadMarket(kept), lang: lang() })
  const market: Market = route?.market ?? (path.startsWith('/my') ? 'MY' : 'ID')
  useEffect(() => { if (path === '/') go(href({ market: device.loadMarket(kept), lang: current }), true) }, [path])
  useEffect(() => { if (route && path !== '/' && route.lang !== current) setLang(route.lang) }, [route?.lang, path])
  const cat = useLoad<Catalogue>(() => shop.get('catalogue', market) as Promise<Catalogue>, [market])
  const [bags, setBags] = useState(() => device.loadBaskets(kept)), [groups, setGroups] = useState(() => device.loadSets(kept)), [list, setList] = useState(() => device.loadList(kept)), [keys, setKeys] = useState(() => device.loadKeys(visit, kept)), [stores, setStores] = useState<Partial<Record<Market, string>>>({})
  const [field, setField] = useState(''), [said, say] = useState<{ text: string; n: number; act?: Act }>({ text: '', n: 0 }), timer = useRef(0), draft = useRef<Record<string, any>>({})
  useEffect(() => device.saveBaskets(kept, bags), [bags]); useEffect(() => device.saveSets(kept, { ID: fit(bags.ID, groups.ID), MY: fit(bags.MY, groups.MY) }), [bags, groups]); useEffect(() => device.saveList(kept, list), [list])
  const data = cat.data?.market === market ? cat.data : null, scents = useMemo(() => (data ? group(data.items) : []), [data])
  const announce = useCallback((text: string, act?: Act) => { clearTimeout(timer.current); say(x => ({ text, act, n: x.n + 1 })); timer.current = window.setTimeout(hush, act ? 30000 : 8000) }, []), hush = () => say(x => ({ ...x, text: '' }))
  useEffect(() => { if (!said.text) return; const f = (e: KeyboardEvent) => { if (e.key === 'Escape') hush() }; addEventListener('keydown', f); return () => removeEventListener('keydown', f) }, [said.text])
  useEffect(keepFocus, [])
  useEffect(() => announce(''), [path])
  useEffect(() => { if (route && path !== '/') device.saveMarket(kept, market) }, [market, path])
  const app = useApp(), lost = useSyncExternalStore(f => { contact.subs.add(f); addEventListener('offline', f); addEventListener('online', f); return () => { contact.subs.delete(f); removeEventListener('offline', f); removeEventListener('online', f) } }, () => contact.failed || !navigator.onLine)
  useEffect(() => { addEventListener('online', cat.reload); return () => removeEventListener('online', cat.reload) }, [cat.reload])
  useEffect(() => { if (!data) return; const h = setTimeout(() => { for (const f of loads) f().catch(() => {}) }, 2500); return () => clearTimeout(h) }, [!data])
  // The colour that assets/early.js put on the whole page gives way to the page's own.
  useLayoutEffect(() => { if (data || cat.error || !route) { delete document.documentElement.dataset.field; settle(!!data) } }, [data, cat.error, !route])
  useHead(route, data)
  if (path === '/') return null
  const at = { market, lang: route?.lang ?? current }, to = (page: Page = '', slug = '', q = '') => href(at, page, slug, q), n = count(bags[market])
  const store = stores[market] ?? (data ? bestStore(data) : ''), Screen = route ? screens[route.page] : null
  const value: Shop | null = data && route ? {
    route, market, currency: data.currency, cat: data, scents, reload: cat.reload, store, storeName: data.stores.find(x => x.id === store)?.name ?? '', setStore: id => setStores(x => ({ ...x, [market]: id })),
    bags, setQty: (sku, qty) => setBags(b => setQty(b, market, sku, qty)), clearBag: () => setBags(b => ({ ...b, [market]: [] })), say: announce, draft, sets: fit(bags[market], groups[market]), setSets: v => setGroups(g => ({ ...g, [market]: v })),
    list, toggle: slug => setList(l => (l.includes(slug) ? l.filter(x => x !== slug) : [...l, slug])), to, setField,
    keys, hold: (key, m, keep) => { device.addKey(visit, kept, { key, market: m, at: Date.now() }, keep); setKeys(device.loadKeys(visit, kept)) },
    forgetAll: () => { draft.current = {}; device.forget(visit, kept); setBags(emptyBaskets()); setGroups(noSets()); setList([]); setKeys([]); setStores({}) },
  } : null
  const nav: [Page, string][] = [['collection', s('nav_collection')], ['sets', s('nav_sets')], ['finder', s('nav_finder')], ['journal', s('nav_journal')]]
  const swap = (m: Market, l: Lang) => { setLang(l); go(route ? href({ market: m, lang: l }, route.page, route.slug, m === market ? route.query : '') : href({ market: m, lang: l }), true) }
  return <div className="flex min-h-dvh flex-col overflow-x-clip">
    <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:z-20 focus:bg-paper focus:p-3">{s('skip')}</a>
    {(!data || data.synthetic) && <aside aria-label={s('demo')} className="grid min-h-14 content-center bg-wine px-4 py-2 text-center text-sm text-paper sm:min-h-9">{s('demo')}</aside>}
    <div data-field={field || undefined} className="bg-(--field) text-(--on) transition-colors duration-700 ease-pour"><header className="mx-auto flex w-full max-w-7xl flex-wrap items-center gap-x-3 gap-y-1 px-4 pt-4 sm:gap-x-8 pb-2 sm:pb-4 sm:px-8">
      <Link href={to()} className="mr-auto font-display text-3xl leading-11 tracking-[.12em] min-[360px]:text-4xl min-[360px]:tracking-[.18em] text-(--word) lg:mr-0">RONA</Link>
      <nav aria-label={s('nav_main')} className="order-last -mx-1 flex w-full flex-wrap gap-x-1 whitespace-nowrap min-[23.4rem]:flex-nowrap lg:order-none lg:mr-auto lg:w-auto lg:gap-x-3">{nav.map(([p, name]) => <Link key={p} href={to(p)} aria-current={route?.page === p ? 'page' : undefined} className="inline-flex min-h-11 items-center px-1 text-sm underline-offset-8 sm:text-[.9375rem] hover:underline aria-[current=page]:font-bold aria-[current=page]:underline sm:px-2">{name}</Link>)}</nav>
      <div className="flex flex-wrap items-center gap-2">
        <Choice name={s('country')} short={market === 'ID' ? 'Rp' : 'RM'} value={market} onChange={v => swap(v as Market, at.lang)}><option value="ID">Indonesia, Rp</option><option value="MY">Malaysia, RM</option></Choice>
        <Choice name={s('language')} short={langs[at.lang].code.toUpperCase()} value={at.lang} onChange={v => swap(market, Number(v) as Lang)}>{langs.map(l => <option key={l.code} value={l.lang} lang={l.code}>{l.name}</option>)}</Choice>
        <Button asChild className={onField}><Link href={to('bag')} aria-label={s('bag_n', { n })}>{s('bag')} {n > 0 && <span className="tabular-nums">{n}</span>}</Link></Button>
      </div>
    </header></div>
    <main id="main" tabIndex={-1} className={'mx-auto min-h-dvh w-full max-w-7xl flex-1 px-4 pb-20 outline-none sm:px-8'}>
      {(lost || cat.error) && data && <div className="py-3"><Notice tone="warn" title={s('off_t')} action={<Button look="plain" size="sm" onClick={cat.reload}>{s('retry')}</Button>}>{cat.error && !lost ? explain(cat.error) : s('off_b')}</Notice></div>}
      {!route ? <Missing to={to} /> : data?.closed && route && !stays.includes(route.page) ? <Closed to={to} /> : value && Screen ? <ShopContext value={value}><Suspense fallback={<Wait />}><Screen key={market + route.page + (route.page === 'scent' ? route.slug : '')} /></Suspense></ShopContext>
        : cat.error ? <div className="grid gap-4 py-16"><Notice tone="bad" action={<Button look="plain" size="sm" onClick={cat.reload}>{s('retry')}</Button>}>{explain(cat.error)}</Notice></div> : <p role="status" className="py-24 text-(--on) in-[:root[data-field]]:pt-[min(50svh,104vw)]">{s('loading')}</p>}
    </main>
    <div aria-live="polite" role="status" className="pointer-events-none fixed inset-x-0 bottom-4 z-10 [body:has([data-buy])_&]:bottom-24 flex justify-center px-4">{said.text && <p key={said.n} data-said onMouseEnter={() => clearTimeout(timer.current)} onFocus={() => clearTimeout(timer.current)} onMouseLeave={() => { timer.current = window.setTimeout(hush, 8000) }} onBlur={() => { timer.current = window.setTimeout(hush, 8000) }} className="pointer-events-auto flex items-center gap-4 rounded-md bg-ink px-4 py-2 text-sm text-paper shadow-lg">{said.text}{said.act ? <button type="button" className={toast} onClick={() => { said.act!.run(); announce('') }}>{said.act.label}</button> : <Link href={to('bag')} className={toast}>{s('view_bag')}</Link>}</p>}</div>
    <footer className="border-t border-line bg-wash"><div className="mx-auto grid max-w-7xl gap-6 px-4 py-10 sm:grid-cols-[1fr_auto] sm:px-8"><div className="grid content-start gap-1 text-sm">{data?.seller && <p className="font-bold">{s('sold_by', { x: data.seller })}</p>}<p className="text-soft">{s('impression')}</p>
      {app.install === 'ask' ? <Button look="plain" className="mt-3 justify-self-start" onClick={install}>{s('home_add')}</Button> : app.install === 'manual' && <details><summary className="min-h-11 cursor-pointer py-3 font-bold text-wine">{s('home_add')}</summary><p>{s('home_how')}</p></details>}</div>
      <nav aria-label={s('nav_foot')} className="grid grid-cols-2 content-start gap-x-6 tight:grid-cols-1 sm:flex sm:flex-wrap">{([['order', s('nav_order')], ['member', s('nav_member')], ['gift', s('nav_gift')], ['visit', s('nav_visit')], ['compare', s('nav_compare')]] as [Page, string][]).map(([p, name]) => <Link key={p} href={to(p)} className="inline-flex min-h-11 items-center text-sm font-bold text-wine underline-offset-4 hover:underline">{name}</Link>)}</nav></div></footer>
  </div>
}
/** A phone has no room for both full names, so it shows short ones over the same control. The list and its spoken name stay complete. */
const Choice = ({ name, short, value, onChange, children }: { name: string; short: string; value: string | number; onChange: (v: string) => void; children: React.ReactNode }) => <span className="relative inline-grid min-h-11 min-w-11 place-items-center rounded-md border border-edge bg-surface text-sm text-ink has-focus-visible:outline-3 has-focus-visible:outline-offset-2 has-focus-visible:outline-focus sm:block sm:border-0 sm:bg-transparent">
  <span aria-hidden className="font-bold sm:hidden">{short}</span><select aria-label={name} className="absolute inset-0 w-full cursor-pointer opacity-0 sm:static sm:min-h-11 sm:max-w-36 sm:rounded-md sm:border sm:border-edge sm:bg-surface sm:px-2 sm:text-ink sm:opacity-100" value={value} onChange={e => onChange(e.target.value)}>{children}</select></span>
/** Pages that serve a customer who has already bought, so they stay when the shop is closed. */
const stays: Page[] = ['order', 'member', 'gift', 'visit']
const Closed = ({ to }: { to: Shop['to'] }) => <Head title={s('closed_t')} lead={s('closed_b')}><Button asChild className="justify-self-start"><Link href={to('order')}>{s('closed_go')}</Link></Button></Head>
export const Missing = ({ to }: { to: Shop['to'] }) => <Head title={s('missing_t')} lead={s('missing_b')}><Button asChild className="justify-self-start"><Link href={to('collection')}>{s('see_collection')}</Link></Button></Head>
