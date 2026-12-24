// Storefront shell: address, country, language, bag and what is kept on the device.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { shop, useLoad } from '../lib/api.ts'
import { langs, lang, setLang, useLang } from '../lib/lang.ts'
import type { Lang } from '../lib/lang.ts'
import { Link, go, useUrl } from '../lib/router.tsx'
import { Button, Notice } from '../ui/index.tsx'
import { ShopContext, explain } from './context.tsx'
import type { Shop } from './context.tsx'
import { s } from './lang.ts'
import { Head } from './parts.tsx'
import { count, emptyBaskets, fit, noSets, setQty } from './lib/basket.ts'
import { bestStore, group } from './lib/catalogue.ts'
import * as device from './lib/device.ts'
import { alternates, href, indexable, parse } from './lib/route.ts'
import type { Page, Route } from './lib/route.ts'
import type { Catalogue, Market } from './lib/types.ts'
import { Collection } from './browse/Collection.tsx'
import { Compare } from './browse/Compare.tsx'
import { Finder } from './browse/Finder.tsx'
import { Home } from './browse/Home.tsx'
import { Product } from './browse/Product.tsx'
import { Sets } from './browse/Sets.tsx'
import { Bag } from './order/Bag.tsx'
import { Checkout } from './order/Checkout.tsx'
import { Gift } from './order/Gift.tsx'
import { Orders } from './order/Orders.tsx'
import { Journal } from './journal/Journal.tsx'
import { Member } from './member/Member.tsx'
import { Visit } from './member/Visit.tsx'

const screens: Record<Page, () => React.ReactNode> = { '': Home, collection: Collection, scent: Product, finder: Finder, compare: Compare, sets: Sets, bag: Bag, checkout: Checkout, order: Orders, member: Member, journal: Journal, gift: Gift, visit: Visit }
const titles: Record<Exclude<Page, '' | 'scent'>, Parameters<typeof s>[0]> = { collection: 'col_t', finder: 'quiz_t', compare: 'cmp_t', sets: 'sets_t', bag: 'bag_t', checkout: 'co_t', order: 'or_t', member: 'me_t', journal: 'jr_t', gift: 'gf_t', visit: 'vi_t' }
const kept = window.localStorage, visit = window.sessionStorage

function meta(name: string, value: string) { let m = document.head.querySelector<HTMLMetaElement>(`meta[name="${name}"]`); if (!m) { m = document.createElement('meta'); m.name = name; document.head.append(m) } m.content = value }
function useHead(route: Route | null, cat: Catalogue | null) {
  useEffect(() => {
    const scent = route?.page === 'scent' ? cat?.items.find(i => i.slug === route.slug) : null
    const name = !route || (route.page === 'scent' && !scent) ? '' : route.page === '' ? s('home_t') : scent ? `${scent.name}, ${scent.house}` : s(titles[route.page as Exclude<Page, '' | 'scent'>])
    document.title = name ? `${name} | Rona` : 'Rona'
    meta('description', scent ? scent.copy[route!.lang]!.story : s('home_b'))
    // Example data must never be indexed, and neither may a missing or private page.
    meta('robots', route && cat && !cat.synthetic && indexable(route) && (route.page !== 'scent' || scent) ? 'index,follow' : 'noindex,nofollow')
    document.head.querySelectorAll('link[data-shop]').forEach(l => l.remove())
    if (route && indexable(route)) for (const a of [{ rel: 'canonical', hreflang: '', href: href(route, route.page, route.slug) }, ...alternates(route).map(x => ({ rel: 'alternate', ...x }))]) {
      const l = document.createElement('link'); l.rel = a.rel; if (a.hreflang) l.hreflang = a.hreflang; l.href = location.origin + a.href; l.dataset.shop = ''; document.head.append(l)
    }
  })
}
export default function ShopShell() {
  const url = useUrl(), [path = '/', query = ''] = url.split('?'), current = useLang(), route = parse(path, query, { market: 'ID', lang: lang() })
  const market: Market = route?.market ?? (path.startsWith('/my') ? 'MY' : 'ID')
  useEffect(() => { if (path === '/') go(href({ market: 'ID', lang: current }), true) }, [path])
  useEffect(() => { if (route && path !== '/' && route.lang !== current) setLang(route.lang) }, [route?.lang, path])
  const cat = useLoad<Catalogue>(() => shop.get('catalogue', market) as Promise<Catalogue>, [market])
  const [bags, setBags] = useState(() => device.loadBaskets(kept)), [groups, setGroups] = useState(() => device.loadSets(kept)), [list, setList] = useState(() => device.loadList(kept)), [keys, setKeys] = useState(() => device.loadKeys(visit, kept)), [stores, setStores] = useState<Partial<Record<Market, string>>>({})
  const [said, say] = useState({ text: '', n: 0 }), timer = useRef(0)
  useEffect(() => device.saveBaskets(kept, bags), [bags]); useEffect(() => device.saveSets(kept, { ID: fit(bags.ID, groups.ID), MY: fit(bags.MY, groups.MY) }), [bags, groups]); useEffect(() => device.saveList(kept, list), [list])
  const data = cat.data?.market === market ? cat.data : null, scents = useMemo(() => (data ? group(data.items) : []), [data])
  const announce = useCallback((text: string) => { clearTimeout(timer.current); say(x => ({ text, n: x.n + 1 })); timer.current = window.setTimeout(() => say(x => ({ ...x, text: '' })), 8000) }, [])
  useEffect(() => announce(''), [path])
  useHead(route, data)
  if (path === '/') return null
  const at = { market, lang: route?.lang ?? current }, to = (page: Page = '', slug = '', q = '') => href(at, page, slug, q), n = count(bags[market])
  const store = stores[market] ?? (data ? bestStore(data) : ''), Screen = route ? screens[route.page] : null
  const value: Shop | null = data && route ? {
    route, market, currency: data.currency, cat: data, scents, reload: cat.reload, store, storeName: data.stores.find(x => x.id === store)?.name ?? '', setStore: id => setStores(x => ({ ...x, [market]: id })),
    bags, setQty: (sku, qty) => setBags(b => setQty(b, market, sku, qty)), clearBag: () => setBags(b => ({ ...b, [market]: [] })), say: announce, sets: fit(bags[market], groups[market]), setSets: v => setGroups(g => ({ ...g, [market]: v })),
    list, toggle: slug => setList(l => (l.includes(slug) ? l.filter(x => x !== slug) : [...l, slug])), to,
    keys, hold: (key, m, keep) => { device.addKey(visit, kept, { key, market: m, at: Date.now() }, keep); setKeys(device.loadKeys(visit, kept)) },
    forgetAll: () => { device.forget(visit, kept); setBags(emptyBaskets()); setGroups(noSets()); setList([]); setKeys([]) },
  } : null
  const nav: [Page, string][] = [['collection', s('nav_collection')], ['sets', s('nav_sets')], ['finder', s('nav_finder')], ['journal', s('nav_journal')]]
  const swap = (m: Market, l: Lang) => { setLang(l); go(route ? href({ market: m, lang: l }, route.page, route.slug, m === market ? route.query : '') : href({ market: m, lang: l }), true) }
  const choice = 'min-h-11 max-w-[6.75rem] rounded-md min-[360px]:max-w-36 border border-edge bg-surface px-2 text-sm'
  return <>
    <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:z-20 focus:bg-paper focus:p-3">{s('skip')}</a>
    {(!data || data.synthetic) && <aside aria-label={s('demo')} className="bg-wine px-4 py-2 text-center text-sm text-paper">{s('demo')}</aside>}
    <header className="mx-auto flex max-w-7xl flex-wrap items-center gap-x-8 gap-y-2 px-4 py-4 sm:px-8">
      <Link href={to()} className="mr-auto font-display text-4xl leading-none tracking-[.18em] text-wine lg:mr-0">RONA</Link>
      <nav aria-label={s('nav_main')} className="order-last -mx-1 flex w-full flex-wrap gap-x-1 lg:order-none lg:mr-auto lg:w-auto lg:gap-x-3">{nav.map(([p, name]) => <Link key={p} href={to(p)} aria-current={route?.page === p ? 'page' : undefined} className="inline-flex min-h-11 items-center px-1 text-sm underline-offset-8 sm:text-[.9375rem] hover:underline aria-[current=page]:font-bold aria-[current=page]:text-wine aria-[current=page]:underline sm:px-2">{name}</Link>)}</nav>
      <div className="flex flex-wrap items-center gap-2">
        <select aria-label={s('country')} className={choice} value={market} onChange={e => swap(e.target.value as Market, at.lang)}><option value="ID">Indonesia, Rp</option><option value="MY">Malaysia, RM</option></select>
        <select aria-label={s('language')} className={choice} value={at.lang} onChange={e => swap(market, Number(e.target.value) as Lang)}>{langs.map(l => <option key={l.code} value={l.lang} lang={l.code}>{l.name}</option>)}</select>
        <Button asChild><Link href={to('bag')} aria-label={s('bag_n', { n })}>{s('bag')} {n > 0 && <span className="tabular-nums">{n}</span>}</Link></Button>
      </div>
    </header>
    <main id="main" tabIndex={-1} className="mx-auto min-h-[60vh] max-w-7xl px-4 pb-20 outline-none sm:px-8">
      {cat.error && data && <div className="py-3"><Notice tone="warn" action={<Button look="plain" size="sm" onClick={cat.reload}>{s('retry')}</Button>}>{explain(cat.error)}</Notice></div>}
      {!route ? <Missing to={to} /> : value && Screen ? <ShopContext value={value}><Screen key={market + route.page + (route.page === 'scent' ? route.slug : '')} /></ShopContext>
        : cat.error ? <div className="grid gap-4 py-16"><Notice tone="bad" action={<Button look="plain" size="sm" onClick={cat.reload}>{s('retry')}</Button>}>{explain(cat.error)}</Notice></div> : <p role="status" className="py-24 text-soft">{s('loading')}</p>}
    </main>
    <div aria-live="polite" role="status" className="pointer-events-none fixed inset-x-0 bottom-4 z-10 flex justify-center px-4">{said.text && <p key={said.n} className="pointer-events-auto flex items-center gap-4 rounded-md bg-ink px-4 py-2 text-sm text-paper shadow-lg">{said.text}<Link href={to('bag')} className="inline-flex min-h-11 items-center font-bold underline underline-offset-4">{s('view_bag')}</Link></p>}</div>
    <footer className="bg-wash"><div className="mx-auto grid max-w-7xl gap-6 px-4 py-10 sm:grid-cols-[1fr_auto] sm:px-8"><div className="grid content-start gap-1 text-sm">{data && <p className="font-bold">{s('sold_by', { x: data.seller })}</p>}<p className="text-soft">{s('impression')}</p></div>
      <nav aria-label={s('nav_foot')} className="flex flex-wrap gap-x-6">{([['order', s('nav_order')], ['member', s('nav_member')], ['gift', s('nav_gift')], ['visit', s('nav_visit')], ['compare', s('nav_compare')]] as [Page, string][]).map(([p, name]) => <Link key={p} href={to(p)} className="inline-flex min-h-11 items-center text-sm font-bold text-wine underline-offset-4 hover:underline">{name}</Link>)}</nav></div></footer>
  </>
}
export const Missing = ({ to }: { to: Shop['to'] }) => <Head title={s('missing_t')} lead={s('missing_b')}><Button asChild className="justify-self-start"><Link href={to('collection')}>{s('see_collection')}</Link></Button></Head>
