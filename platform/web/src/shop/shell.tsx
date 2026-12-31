// Storefront shell: address, country, language, bag and what is kept on the device.
import { Suspense, lazy, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import { contact, shop, useLoad } from '../lib/api.ts'
import { install, useApp } from '../lib/app.ts'
import { langs, lang, setLang, useLang } from '../lib/lang.ts'
import type { Lang } from '../lib/lang.ts'
import { Link, go, useUrl } from '../lib/router.tsx'
import { Button, Notice } from '../ui/index.tsx'
import { ShopContext, explain, setHead } from './context.tsx'
import type { Act, Shop } from './context.tsx'
import { s } from './lang.ts'
import { Head, Wait } from './parts.tsx'
import { onField, onFieldPlain } from './stage.tsx'
import { count, emptyBaskets, fit, noSets, setQty } from './lib/basket.ts'
import { bestStore, LIST_AGE, corrected, group } from './lib/catalogue.ts'
import type { Refused } from './lib/catalogue.ts'
import * as device from './lib/device.ts'
import { headOf } from './lib/head.ts'
import { alternates, codes, href, indexable, mend, parse } from './lib/route.ts'
import type { Page, Route } from './lib/route.ts'
import type { Catalogue, Market } from './lib/types.ts'
import { Collection } from './browse/Collection.tsx'
import { Home } from './browse/Home.tsx'
import { Product } from './browse/Product.tsx'

/** Pages after the choice itself. Their code comes once the first page stands, so it never holds up a picture. */
const loads: (() => Promise<unknown>)[] = [], Lost = () => <div className="py-16"><Notice tone="warn" action={<Button look="plain" size="sm" className="min-h-11" onClick={() => location.reload()}>{s('retry')}</Button>}>{s('e_OFFLINE')}</Notice></div>
function later(load: () => Promise<() => React.ReactNode>) { loads.push(load); return lazy(() => load().then(x => ({ default: x }), () => ({ default: Lost }))) }
const Finder = later(() => import('./browse/Finder.tsx').then(x => x.Finder)), Sets = later(() => import('./browse/Sets.tsx').then(x => x.Sets)), Bag = later(() => import('./order/Bag.tsx').then(x => x.Bag))
const Help = later(() => import('./browse/Help.tsx').then(x => x.Help)), Compare = later(() => import('./browse/Compare.tsx').then(x => x.Compare)), Checkout = later(() => import('./order/Checkout.tsx').then(x => x.Checkout)), Gift = later(() => import('./order/Gift.tsx').then(x => x.Gift)), Orders = later(() => import('./order/Orders.tsx').then(x => x.Orders)), Journal = later(() => import('./journal/Journal.tsx').then(x => x.Journal)), Member = later(() => import('./member/Member.tsx').then(x => x.Member)), Visit = later(() => import('./member/Visit.tsx').then(x => x.Visit))
const screens: Record<Page, React.ComponentType> = { '': Home, collection: Collection, scent: Product, finder: Finder, compare: Compare, sets: Sets, bag: Bag, checkout: Checkout, order: Orders, member: Member, journal: Journal, gift: Gift, visit: Visit, help: Help }
const toast = 'inline-flex min-h-11 shrink-0 items-center font-bold whitespace-nowrap underline underline-offset-4'
const kept = window.localStorage, visit = window.sessionStorage

function useHead(route: Route | null, cat: Catalogue | null, l: Lang) {
  useEffect(() => {
    if (!route) return setHead(null, l, false)
    // A journal piece names itself once it is here. Until the list is here, the head that the server wrote stands.
    if ((route.page === 'journal' && route.slug) || (route.page === 'scent' && !cat)) return
    const scent = route.page === 'scent' ? cat!.items.find(i => i.slug === route.slug) : null
    setHead(headOf(route, scent), route.lang, indexable(route) ? cat && !cat.synthetic && !cat.closed : false)
  })
  useEffect(() => {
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
  const market: Market = route?.market ?? (path.startsWith('/my') ? 'MY' : 'ID'), mended = route ? null : mend(path, { market: device.loadMarket(kept), lang: current }), code = (codes as readonly string[]).indexOf(path.split('/')[2] ?? ''), tongue = route?.lang ?? (code < 0 ? current : code as Lang)
  useEffect(() => { if (path === '/') go(href({ market: device.loadMarket(kept), lang: current }), true) }, [path])
  useLayoutEffect(() => { if (mended) go(mended + (query && '?' + query) + location.hash, true) }, [mended])
  useEffect(() => { if (path !== '/' && tongue !== current) setLang(tongue) }, [tongue, path])
  const cat = useLoad<Catalogue>(() => shop.get('catalogue', market) as Promise<Catalogue>, [market])
  const [bags, setBags] = useState(() => device.loadBaskets(kept)), [later, setLater] = useState(() => device.loadLater(kept)), [was, setWas] = useState(() => device.loadWas(kept)), [groups, setGroups] = useState(() => device.loadSets(kept)), [list, setList] = useState(() => device.loadList(kept)), [wait, setWait] = useState(() => device.loadWait(kept)), [keys, setKeys] = useState(() => device.loadKeys(visit, kept)), [stores, setStores] = useState(() => device.loadStores(kept))
  const [field, setField] = useState(''), [said, say] = useState<{ text: string; on?: string; n: number; act?: Act | 'bag' }>({ text: '', n: 0 }), timer = useRef(0), draft = useRef<Record<string, any>>({})
  useEffect(() => device.saveBaskets(kept, bags), [bags]); useEffect(() => { device.saveLater(kept, later); device.saveWas(kept, was, later) }, [later, was]); useEffect(() => device.saveSets(kept, { ID: fit(bags.ID, groups.ID), MY: fit(bags.MY, groups.MY) }), [bags, groups]); useEffect(() => device.saveList(kept, list), [list]); useEffect(() => device.saveWait(kept, wait), [wait]); useEffect(() => device.saveStores(kept, stores), [stores])
  // Many people open each scent in its own tab. Without this, the tab used last would write its own bag over the others'.
  useEffect(() => { const other = (e: StorageEvent) => { if (e.storageArea !== kept || !device.ours(e.key)) return; setBags(device.loadBaskets(kept)); setLater(device.loadLater(kept)); setWas(device.loadWas(kept)); setGroups(device.loadSets(kept)); setList(device.loadList(kept)); setWait(device.loadWait(kept)); setStores(device.loadStores(kept)); setKeys(device.loadKeys(visit, kept)) }; addEventListener('storage', other); return () => removeEventListener('storage', other) }, [])
  const data = cat.data?.market === market ? cat.data : null, [refused, setRefused] = useState<Refused[]>([]), scents = useMemo(() => (data ? group(corrected(data.items, refused)) : []), [data, refused])
  // The list the server hands out can be ten minutes behind on stock, so asking for it again would bring back what was just refused. The refusal counts for that long, and then a new list does.
  useEffect(() => { if (!refused.length) return; const h = setTimeout(() => { setRefused([]); cat.reload() }, LIST_AGE); return () => clearTimeout(h) }, [refused])
  const announce = useCallback((text: string, act?: Act | 'bag') => { clearTimeout(timer.current); say(x => ({ text, act, n: x.n + 1, on: location.pathname })); timer.current = window.setTimeout(hush, typeof act === 'object' ? 30000 : 8000) }, []), hush = () => say(x => ({ ...x, text: '' }))
  useEffect(() => { if (!said.text) return; const f = (e: KeyboardEvent) => { if (e.key === 'Escape') hush() }; addEventListener('keydown', f); return () => removeEventListener('keydown', f) }, [said.text])
  useEffect(keepFocus, [])
  // A message leaves with its page. One about the page that just opened stays.
  useEffect(() => say(x => (x.on === location.pathname ? x : { ...x, text: '' })), [path])
  useEffect(() => { if (route && path !== '/') device.saveMarket(kept, market) }, [market, path])
  const app = useApp(), lost = useSyncExternalStore(f => { contact.subs.add(f); addEventListener('offline', f); addEventListener('online', f); return () => { contact.subs.delete(f); removeEventListener('offline', f); removeEventListener('online', f) } }, () => contact.failed || !navigator.onLine)
  useEffect(() => { addEventListener('online', cat.reload); return () => removeEventListener('online', cat.reload) }, [cat.reload])
  useEffect(() => { if (!data) return; const h = setTimeout(() => { for (const f of loads) f().catch(() => {}) }, 2500); return () => clearTimeout(h) }, [!data])
  // The colour that assets/early.js put on the whole page gives way to the page's own.
  useLayoutEffect(() => { if (data || cat.error || !route) { delete document.documentElement.dataset.field; settle(!!data) } }, [data, cat.error, !route])
  useHead(route, data, current)
  // Once the header has gone off the top, a bag with something in it comes along, so nobody has to go back up a long page to pay.
  const header = useRef<HTMLElement>(null), [gone, setGone] = useState(false), along = gone && count(bags[market]) > 0 && !!route && !['bag', 'checkout'].includes(route.page)
  useEffect(() => { if (!header.current) return; const o = new IntersectionObserver(([e]) => setGone(!e!.isIntersecting)); o.observe(header.current); return () => o.disconnect() }, [path === '/'])
  useEffect(() => { document.documentElement.style.scrollPaddingTop = along ? '4rem' : ''; return () => { document.documentElement.style.scrollPaddingTop = '' } }, [along])
  // A lost connection is about stock only where goods are chosen, not beside an order that is already placed.
  const goods = !route || (!stays.includes(route.page) && route.page !== 'journal')
  // A store can close after it was chosen. Where goods are chosen, the shop says which one it uses instead.
  useEffect(() => { const was = stores[market]; if (!data || !goods || !was || data.stores.some(x => x.id === was)) return; const next = data.stores.find(x => x.id === bestStore(data)); if (next) { setStores(x => ({ ...x, [market]: next.id })); announce(s('store_shut', { x: next.name })) } }, [data, stores, goods])
  if (path === '/' || mended) return null
  const at = { market, lang: tongue }, to = (page: Page = '', slug = '', q = '') => href(at, page, slug, q), n = count(bags[market])
  const store = data ? data.stores.find(x => x.id === stores[market])?.id ?? bestStore(data) : '', Screen = route ? screens[route.page] : null
  const value: Shop | null = data && route ? {
    route, market, currency: data.currency, cat: data, scents, reload: cat.reload, refuse: (sku, at, all) => setRefused(x => [...x.filter(y => y.sku !== sku || y.store !== at), { sku, store: at, level: all ? 'none' : 'low' }]), store, storeName: data.stores.find(x => x.id === store)?.name ?? '', setStore: id => setStores(x => ({ ...x, [market]: id })),
    bags, setQty: (sku, qty) => setBags(b => setQty(b, market, sku, qty)), clearBag: () => setBags(b => ({ ...b, [market]: [] })), later: later[market], was, split: (sku, bag, kept, price) => { if (price && !later[market].some(l => l.sku === sku)) setWas(w => ({ ...w, [sku]: price })); setBags(b => setQty(b, market, sku, bag)); setLater(b => setQty(b, market, sku, kept)) }, say: announce, draft, sets: fit(bags[market], groups[market]), setSets: v => setGroups(g => ({ ...g, [market]: v })),
    list, toggle: slug => setList(l => (l.includes(slug) ? l.filter(x => x !== slug) : [...l, slug])), to, setField,
    wait, watch: (sku, on) => setWait(w => on === w.includes(sku) ? w : on ? [sku, ...w].slice(0, 30) : w.filter(x => x !== sku)),
    keys, hold: (key, m, keep) => { device.addKey(visit, kept, { key, market: m, at: Date.now() }, keep); setKeys(device.loadKeys(visit, kept)) },
    forgetAll: () => { draft.current = {}; device.forget(visit, kept); setBags(emptyBaskets()); setLater(emptyBaskets()); setWas({}); setGroups(noSets()); setList([]); setWait([]); setKeys([]); setStores({}) },
  } : null
  const nav: [Page, string][] = [['collection', s('nav_collection')], ['sets', s('nav_sets')], ['finder', s('nav_finder')], ['journal', s('nav_journal')]]
  const swap = (m: Market, l: Lang) => { setLang(l); go(route ? href({ market: m, lang: l }, route.page, route.slug, m === market ? route.query : '') : href({ market: m, lang: l }), true) }
  return <div data-shop-page className="flex min-h-dvh flex-col overflow-x-clip">
    <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:z-20 focus:bg-paper focus:p-3">{s('skip')}</a>
    {(!data || data.synthetic) && <aside aria-label={s('demo')} className="grid min-h-14 content-center bg-wine px-4 py-2 text-center text-sm text-paper sm:min-h-9">{s('demo')}</aside>}
    <div data-field={field || undefined} className="bg-(--field) text-(--on) transition-colors duration-700 ease-pour"><header ref={header} className="mx-auto flex w-full max-w-7xl flex-wrap items-center gap-x-3 max-[22.4rem]:gap-x-1.5 gap-y-1 px-4 pt-4 sm:gap-x-8 pb-2 sm:pb-4 sm:px-8">
      <Link href={to()} className="mr-auto font-display text-3xl leading-11 tracking-[.12em] min-[360px]:text-4xl min-[360px]:tracking-[.18em] text-(--word) lg:mr-0">RONA</Link>
      <nav aria-label={s('nav_main')} className="order-last -mx-1 flex w-[calc(100%+.5rem)] flex-wrap gap-x-0.5 whitespace-nowrap min-[23.4rem]:gap-x-1 lg:order-none lg:mr-auto lg:w-auto lg:gap-x-3">{nav.map(([p, name]) => <Link key={p} href={to(p)} aria-current={route?.page === p ? 'page' : undefined} className="inline-flex min-h-11 items-center px-1 text-sm max-[22.4rem]:text-[.8125rem] underline-offset-8 sm:text-[.9375rem] hover:underline aria-[current=page]:font-bold aria-[current=page]:underline sm:px-2">{name}</Link>)}</nav>
      <div className="flex flex-wrap items-center gap-2 max-[22.4rem]:gap-1.5">
        <Choice name={s('country')} short={market === 'ID' ? 'Rp' : 'RM'} value={market} onChange={v => swap(v as Market, at.lang)}><option value="ID">Indonesia, Rp</option><option value="MY">Malaysia, RM</option></Choice>
        <Choice name={s('language')} short={langs[at.lang].code.toUpperCase()} value={at.lang} onChange={v => swap(market, Number(v) as Lang)}>{langs.map(l => <option key={l.code} value={l.lang} lang={l.code}>{l.name}</option>)}</Choice>
        <Button asChild className={along ? 'fixed top-2 right-4 z-10 shadow-lg ring-2 ring-paper sm:right-8' : onField}><Link href={to('bag')} data-along={along || undefined} aria-label={s('bag_n', { n })}>{s('bag')} {n > 0 && <span className="tabular-nums">{n}</span>}</Link></Button>
      </div>
    </header></div>
    <main id="main" tabIndex={-1} className={'mx-auto min-h-dvh w-full max-w-7xl flex-1 px-4 pb-20 outline-none sm:px-8'}>
      {(lost || cat.error) && data && <div className="py-3"><Notice tone="warn" title={s(goods ? 'off_t' : 'off_at')} action={<Button look="plain" size="sm" className="min-h-11" onClick={cat.reload}>{s('retry')}</Button>}>{cat.error && !lost ? explain(cat.error) : s(goods ? 'off_b' : 'off_ab')}</Notice></div>}
      {!route ? <Missing to={to} /> : data?.closed && route && !stays.includes(route.page) ? <Closed to={to} /> : value && Screen ? <ShopContext value={value}><Suspense fallback={<Wait />}><Screen key={market + route.page + (route.page === 'scent' ? route.slug : '')} /></Suspense></ShopContext>
        : cat.error ? <div className="grid gap-4 py-16"><Notice tone="bad" action={<Button look="plain" size="sm" className="min-h-11" onClick={cat.reload}>{s('retry')}</Button>}>{explain(cat.error)}</Notice></div> : <p role="status" className="py-24 text-(--on) in-[:root[data-field]]:pt-[min(50svh,104vw)]">{s('loading')}</p>}
    </main>
    <div aria-live="polite" role="status" className="pointer-events-none fixed inset-x-0 bottom-4 z-10 [body:has([data-buy])_&]:bottom-24 flex justify-center px-4">{said.text && <p key={said.n} data-said onMouseEnter={() => clearTimeout(timer.current)} onFocus={() => clearTimeout(timer.current)} onMouseLeave={() => { timer.current = window.setTimeout(hush, 8000) }} onBlur={() => { timer.current = window.setTimeout(hush, 8000) }} className="pointer-events-auto flex items-center gap-4 rounded-md bg-ink px-4 py-2 text-sm text-paper shadow-lg">{said.text}{said.act === 'bag' ? <Link href={to('bag')} className={toast}>{s('view_bag')}</Link> : said.act && <button type="button" className={toast} onClick={() => { (said.act as Act).run(); announce('') }}>{said.act.label}</button>}</p>}</div>
    <footer data-field="woody" className="bg-(--field) text-(--on)"><div className="mx-auto grid max-w-7xl grid-cols-[minmax(0,1fr)] gap-x-16 gap-y-10 px-4 py-12 sm:px-8 md:grid-cols-[minmax(0,1fr)_auto] lg:py-16"><div className="grid grid-cols-[minmax(0,1fr)] content-start gap-1 text-sm"><p aria-hidden className="pb-3 font-display text-[min(3.75rem,15vw)] leading-none tracking-[.18em] text-(--word) lg:text-8xl">RONA</p>{data?.seller && <p className="font-bold">{s('sold_by', { x: data.seller })}</p>}<p>{s('impression')}</p>
      {app.install === 'ask' ? <Button look="plain" className={`${onFieldPlain} mt-3 justify-self-start`} onClick={install}>{s('home_add')}</Button> : app.install === 'manual' && <details><summary className="min-h-11 cursor-pointer py-3 font-bold">{s('home_add')}</summary><p>{s('home_how')}</p></details>}</div>
      <nav aria-label={s('nav_foot')} className="grid grid-cols-2 content-start gap-x-6 gap-y-8 tight:grid-cols-1 md:gap-x-16">{([['foot_1', [['collection', s('nav_collection')], ['finder', s('nav_finder')], ['compare', s('nav_compare')], ['visit', s('nav_visit')], ['help', s('help_t')]]], ['foot_2', [['order', s('nav_order')], ['gift', s('nav_gift')], ['member', s('nav_member')]]]] as ['foot_1' | 'foot_2', [Page, string][]][]).map(([k, links]) => <div key={k} className="min-w-0"><p id={k} className="pb-2 font-display text-xl leading-tight text-(--word) sm:text-2xl">{s(k)}</p><ul aria-labelledby={k}>{links.map(([p, name]) => <li key={p}><Link href={to(p)} className="inline-flex min-h-11 items-center font-bold underline-offset-4 hover:underline">{name}</Link></li>)}</ul></div>)}</nav></div></footer>
  </div>
}
/** A phone has no room for both full names, so it shows short ones over the same control. The list and its spoken name stay complete. */
const Choice = ({ name, short, value, onChange, children }: { name: string; short: string; value: string | number; onChange: (v: string) => void; children: React.ReactNode }) => <span className="relative inline-grid min-h-11 min-w-11 place-items-center rounded-md border border-edge bg-surface text-sm text-ink has-focus-visible:outline-3 has-focus-visible:outline-offset-2 has-focus-visible:outline-focus sm:block sm:border-0 sm:bg-transparent">
  <span aria-hidden className="font-bold sm:hidden">{short}</span><select aria-label={name} className="absolute -inset-px w-[calc(100%+2px)] cursor-pointer opacity-0 sm:static sm:w-full sm:min-h-11 sm:max-w-36 sm:rounded-md sm:border sm:border-edge sm:bg-surface sm:px-2 sm:text-ink sm:opacity-100" value={value} onChange={e => onChange(e.target.value)}>{children}</select></span>
/** Pages that serve a customer who has already bought, so they stay when the shop is closed. */
const stays: Page[] = ['order', 'member', 'gift', 'visit']
const Closed = ({ to }: { to: Shop['to'] }) => <Head title={s('closed_t')} lead={s('closed_b')}><Button asChild className="justify-self-start"><Link href={to('order')}>{s('closed_go')}</Link></Button></Head>
export const Missing = ({ to }: { to: Shop['to'] }) => <Head title={s('missing_t')} lead={s('missing_b')}><Button asChild className="justify-self-start"><Link href={to('collection')}>{s('see_collection')}</Link></Button></Head>
