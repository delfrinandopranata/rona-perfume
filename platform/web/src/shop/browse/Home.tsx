import { useRef, useState } from 'react'
import type { KeyboardEvent, PointerEvent } from 'react'
import { date, dateTime, money } from '../../lib/format.ts'
import { Link } from '../../lib/router.tsx'
import { Button, cn } from '../../ui/index.tsx'
import { useField, useShop } from '../context.tsx'
import { s } from '../lang.ts'
import { findItem, isSet, placeOf } from '../lib/catalogue.ts'
import { usable } from '../lib/credit.ts'
import { shop, useLoad } from '../../lib/api.ts'
import { cheaper } from '../lib/basket.ts'
import { loadAsks, loadLow, loadTold, nthOf } from '../lib/device.ts'
import { useHeld } from '../lib/held.ts'
import { zone } from '../lib/money.ts'
import { facets } from '../lib/search.ts'
import { paidBack, reviewsAnswered, statusOf } from '../lib/status.ts'
import type { Question, Scent } from '../lib/types.ts'
import { AddButton, Seasons, Stock, kindName, title as big, useWide } from '../parts.tsx'
import { Bottle, Spot, Word, fieldOf, onField, onFieldPlain, useOpened } from '../stage.tsx'

/** A few scents for the front page, every house in turn. The rest is one link away. */
const taste = (all: Scent[], n = 6) => { if (all.length <= n) return all; const turn = new Map<string, number>(); return all.map(x => { const k = turn.get(x.house) ?? 0; turn.set(x.house, k + 1); return { x, k } }).sort((a, b) => a.k - b.k).slice(0, n).map(y => y.x) }
/** One scent at a time. It changes only when the visitor picks another by tab, arrow key or swipe. */
function Stage({ own }: { own: Scent[] }) {
  const { to, route, currency } = useShop(), [[at, was], setAt] = useState<[number, number | null]>([0, null]), tabs = useRef<HTMLDivElement>(null), from = useRef<number | null>(null)
  const x = own[at]!, opened = useOpened(), main = x.items[0]!, c = x.copy[route.lang]!, back = was !== null && at < was, wide = useWide()
  useField(fieldOf(x))
  const show = (i: number, focus = false) => { const n = Math.max(0, Math.min(own.length - 1, i)); if (n !== at) setAt([n, at]); if (focus) tabs.current?.querySelectorAll('button')[n]?.focus() }
  const key = (e: KeyboardEvent) => { const n = { ArrowRight: (at + 1) % own.length, ArrowLeft: (at + own.length - 1) % own.length, Home: 0, End: own.length - 1 }[e.key]; if (n !== undefined) { e.preventDefault(); show(n, true) } }
  const lift = (e: PointerEvent) => { const d = from.current === null ? 0 : e.clientX - from.current; from.current = null; if (Math.abs(d) > 48) show(at + (d < 0 ? 1 : -1)) }
  const words = <div key="words" className="grid min-w-0 gap-5"><h1 className={cn(big, 'max-w-[9ch]')}>{s('home_t')}</h1>
        <div className="flex flex-wrap gap-3"><Button asChild className={onField}><Link href={to('sets')}>{s('home_cta')}</Link></Button><Button asChild look="plain" className={onFieldPlain}><Link href={to('finder')}>{s('home_quiz')}</Link></Button></div></div>
  const pick = <div key="pick" className="grid min-w-0 gap-4">
      <div ref={tabs} role="tablist" aria-label={s('home_pick')} onKeyDown={key} className="flex flex-wrap gap-x-6 border-b border-current/30">{own.map((y, i) => <button key={y.slug} type="button" role="tab" id={`tab-${y.slug}`} aria-selected={i === at} aria-controls="stage-scent" tabIndex={i === at ? 0 : -1} onClick={() => show(i)} className="-mb-px min-h-11 min-w-11 border-b-3 border-transparent text-left text-base hover:border-current/50 aria-selected:border-current aria-selected:font-bold">{y.name}</button>)}</div>
      <div role="tabpanel" id="stage-scent" aria-labelledby={`tab-${x.slug}`} className="grid gap-3">
        <p className="lg:min-h-[3lh]">{[c.opening, c.heart, c.drydown].map((n, i) => (i ? n.toLowerCase() : n)).join(', ')}. <Link href={to('scent', x.slug)} className="inline-block py-0.5 font-bold underline underline-offset-4">{s('home_more', { x: x.name })}</Link></p>
        <p className="flex flex-wrap items-baseline justify-between gap-x-3"><span>{kindName(main)}</span><b className="text-xl tabular-nums">{money(main.price, currency)}</b></p>
        <Stock item={main} /><AddButton item={main} className={cn(onField, 'min-h-13 text-base')} />
      </div>
    </div>
  return <section data-field={fieldOf(x)} className="bleed relative isolate grid overflow-clip bg-(--field) text-(--on) transition-colors duration-700 ease-pour lg:min-h-[max(36rem,calc(100svh-7.5rem))]">
    <div className="@container relative h-[min(46svh,96vw)] touch-pan-y select-none lg:absolute lg:inset-0 lg:h-auto" onPointerDown={e => { from.current = e.clientX }} onPointerUp={lift} onPointerCancel={() => { from.current = null }}>
      {[was, at].map((i, n) => { const y = i === null ? null : own[i]; return y && <div key={y.slug} data-field={fieldOf(y)} aria-hidden={n === 0 || undefined} className={cn('absolute inset-0 bg-(--field)', n === 1 && was !== null && (back ? 'animate-[wipe-back_.9s_var(--ease-pour)]' : 'animate-[wipe-next_.9s_var(--ease-pour)]'))}>
        {/* On a wide page the name ends 21rem above the foot, where the words and the choice of scent begin. The padding below holds them there when their text is larger. */}
        <Word name={y.name} share={92} high="var(--high)" className="absolute inset-x-0 top-[5%] [--high:62svh] lg:top-[4%] lg:[--high:min(62svh,(.96*max(36rem,100svh-7.5rem)-21rem)/.78)]" />
        <div className="absolute inset-x-0 bottom-[5%] grid place-items-center lg:bottom-[7%]"><Bottle key={n ? 'on' : 'off'} scent={y} eager sizes="(min-width: 1024px) 34vw, 60vw" className={cn('h-[min(35svh,74vw)] lg:h-[min(62svh,33vw)] xl:h-[min(62svh,40vw)]', n === 1 && (was === null ? !opened && 'animate-[set-down_1s_var(--ease-pour)]' : back ? 'animate-[carry-back_1s_var(--ease-pour)]' : 'animate-[carry-next_1s_var(--ease-pour)]'))} /></div>
      </div> })}
    </div>
    <div className="pointer-events-none relative mx-auto grid w-full max-w-7xl content-end gap-x-10 gap-y-6 px-4 pb-8 *:pointer-events-auto sm:px-8 md:grid-cols-2 md:items-end lg:grid-cols-[minmax(0,22rem)_minmax(0,18rem)] lg:justify-between lg:pt-[max(15rem,100svh-28.5rem)] lg:pb-10">
      {wide ? [words, pick] : [pick, words]}
    </div>
  </section>
}
/** The bar takes its place at the end of the page, so nothing above it moves. */
const Foot = ({ title, text, href, go }: { title: string; text: string; href: string; go: string }) => <div data-buy className="bleed bottom-0 z-[5] -mb-20 border-t border-line bg-paper tall:sticky"><div className="mx-auto flex min-h-16 max-w-7xl items-center justify-between gap-4 px-4 py-2 tight:flex-wrap sm:px-8">
  <p className="min-w-0 text-sm"><b className="block text-base">{title}</b>{text}</p><Button asChild className="shrink-0"><Link href={href}>{go}</Link></Button></div></div>
/** An unread answer of the store comes first, then money that was paid back and an answer to a review, each until its order was opened. Whoever left to pay or comes back to collect finds the order again, after that a size that is back, a saved product that costs less now, and then the credit it earned. Only what is on this device leads here. */
function Waiting() {
  const { to, market, currency, scents, wait, later, was, store, cat } = useShop(), held = useHeld(), told = loadTold(localStorage), news = held.find(x => x.answered && !told.includes(x.answered)), o = held.find(x => ['open', 'held'].includes(x.state)), back = o ? [] : wait.flatMap(k => { const i = findItem(scents, k), at = i && placeOf(i, store); return at ? [{ i: i!, at }] : [] }), low = o || back.length ? [] : cheaper(scents, later, was, loadLow(localStorage)).filter(x => placeOf(x.item, store)), c = o || back.length || low.length ? null : usable(held)
  // A question about a perfume leads back to its page.
  const asks = loadAsks(localStorage).filter(a => a.market === market), said = useLoad<(Question | null)[]>(async () => asks.length ? (await shop.post('asked', { secrets: asks.map(a => a.key) }) as { items: (Question | null)[] }).items : [], [asks.map(a => a.key).join()]), heard = asks.flatMap((a, i) => { const at = said.data?.[i]?.answered; return at && !told.includes(at) ? scents.filter(x => x.slug === a.slug) : [] })[0]
  if (heard) return <Foot title={s('q_new')} text={s('qa_about', { x: heard.name })} href={to('scent', heard.slug, 'ask')} go={s('q_read')} />
  if (news) return <Foot title={s('q_new')} text={`${s('or_wait')} ${news.number}`} href={to('member', '', nthOf(news.nth))} go={s('q_read')} />
  const paid = held.flatMap(h => paidBack(h).filter(r => !told.includes(r.at)).map(r => ({ h, r })))[0], spoke = held.find(h => reviewsAnswered(h).some(at => !told.includes(at)))
  if (paid) return <Foot title={s('bk_new', { x: money(paid.r.amount, paid.h.currency) })} text={`${s('or_wait')} ${paid.h.number}, ${date(paid.r.day!)}`} href={to('order', '', nthOf(paid.h.nth))} go={s('la_see')} />
  if (spoke) return <Foot title={s('rv_new')} text={`${s('or_wait')} ${spoke.number}`} href={to('order', '', nthOf(spoke.nth))} go={s('q_read')} />
  if (back[0]) return <Foot title={s('wait_back', { x: `${back[0].i.name}, ${kindName(back[0].i)}` })} text={`${s('wait_at', { x: cat.stores.find(x => x.id === back[0]!.at)?.name ?? '' })}${back.length > 1 ? ` ${s('wait_more', { n: back.length - 1 })}` : ''}`} href={to('scent', back[0].i.slug)} go={s('wait_see')} />
  if (low[0]) return <Foot title={s('la_low', { x: `${low[0].item.name}, ${kindName(low[0].item)}`, y: money(low[0].by, currency) })} text={`${s('la_low_b')}${low.length > 1 ? ` ${s('la_low_n', { n: low.length - 1 })}` : ''}`} href={to('bag')} go={s('la_see')} />
  if (!o && !c) return null
  return o ? <Foot title={s(statusOf(o))} text={`${s('or_wait')} ${o.number}${o.delay && o.promise && !o.ready ? `. ${s('nd_home', { x: date(o.promise) })}` : ''}${o.pay === 'unpaid' && o.expires ? `. ${s('pay_by', { x: dateTime(o.expires, zone[o.market]) })}` : ''}`} href={to('order', '', nthOf(o.nth))} go={s('or_see')} />
    : <Foot title={s('cr_have', { x: money(c!.value, currency) })} text={s(c!.any ? 'cr_any' : 'cr_until', { x: date(c!.expires, zone[market]) })} href={to('collection', '', 'format=bottle')} go={s('cr_pick')} />
}
export function Home() {
  const { scents, to, route, currency, cat } = useShop(), own = scents.filter(x => x.own && !isSet(x)).sort((a, b) => b.brightness - a.brightness), other = scents.filter(x => !x.own), few = taste(other), set = scents.find(x => x.own && isSet(x)), kit = set?.items[0], families = facets(own.concat(other)).families.filter(f => f !== 'mixed')
  const all = <Button asChild look="plain" className="min-h-13 justify-self-start px-8 text-base"><Link href={to('collection')}>{s('home_all')}</Link></Button>
  return <>
    {own.length ? <Stage own={own} /> : <h1 className={cn(big, 'pt-10 text-wine')}>{s('home_t')}</h1>}
    {(cat.seasons ?? []).length > 0 && <section className="grid gap-5 py-12 empty:hidden lg:py-20"><Seasons title={<h2 className={cn(big, 'text-wine')}>{s('se_t')}</h2>} /></section>}
    {set && kit && <section data-field="mixed" className="bleed bg-(--field) text-(--on)"><div className="mx-auto grid max-w-7xl items-center gap-x-16 gap-y-8 px-4 py-12 sm:px-8 md:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)] lg:py-28">
      <Bottle scent={set} sizes="40vw" className="mx-auto w-[min(44vw,21rem)] md:w-[min(32vw,21rem)] lg:w-[min(30vw,24rem)]" />
      <div className="grid justify-items-start gap-6"><h2 className={big}>{s('home_set')}</h2><p className="max-w-[46ch] text-lg">{s('home_b')}</p>
        <ol className="grid w-full max-w-[52ch] list-decimal gap-2 pl-5 marker:font-bold">{([1, 2, 3] as const).map(n => <li key={n} className="pl-1">{s(`credit_${n}`)}</li>)}</ol>
        <p className="flex flex-wrap items-baseline gap-x-4"><b className="text-3xl tabular-nums">{money(kit.price, currency)}</b><span>{set.name}, {kindName(kit)}</span></p><Stock item={kit} />
        <div className="flex flex-wrap gap-3"><AddButton item={kit} className={onField} /><Button asChild look="plain" className={onFieldPlain}><Link href={to('sets')}>{s('sets_own')}</Link></Button></div></div>
    </div></section>}
    <section className="grid gap-6 py-12 sm:gap-8 lg:py-24"><h2 className={cn(big, 'text-wine')}>{s('home_fam')}</h2>
      <ul className="bleed grid grid-cols-2 tight:grid-cols-1 max-sm:*:first:nth-last-[odd]:col-span-full sm:mx-0 sm:w-auto sm:grid-cols-none sm:grid-flow-col sm:gap-px sm:auto-cols-fr">{families.map(f => <li key={f} data-field={f}><Link href={to('collection', '', `family=${f}`)} className="group relative flex h-full min-h-52 flex-col justify-end gap-1 overflow-clip bg-(--field) p-4 text-(--on) sm:min-h-96 sm:p-6"><Spot family={f} className="top-[-12%] right-[-22%] w-4/5 transition-transform duration-700 ease-pour group-hover:scale-105" /><span className="relative font-display text-4xl text-(--word) decoration-2 underline-offset-8 group-hover:underline sm:text-6xl">{s(`fam_${f}`)}</span><span className="relative">{scents.filter(x => x.family === f).map(x => x.name).join(', ')}</span></Link></li>)}</ul>
      <div className="flex flex-wrap items-center gap-x-8 gap-y-4"><p className="max-w-[46ch] text-lg text-soft">{s('quiz_b')}</p><Button asChild><Link href={to('finder')}>{s('home_quiz')}</Link></Button></div>
    </section>
    {other.length > 0 && <section data-field="house" className="bleed bg-(--field) last:-mb-20"><div className="mx-auto grid max-w-7xl gap-6 px-4 py-12 sm:gap-8 sm:px-8 lg:py-24"><h2 className={cn(big, 'text-wine')}>{s('home_houses')}</h2>
      <ul>{few.map(x => <li key={x.slug} className="border-t border-edge/50 last:border-b"><Link href={to('scent', x.slug)} className="group grid grid-cols-[5.5rem_minmax(0,1fr)] tight:grid-cols-[72px_minmax(0,1fr)] items-center gap-x-5 gap-y-1 py-5 *:col-start-2 md:grid-cols-[7rem_minmax(0,5fr)_minmax(0,5fr)_auto] md:gap-x-8 md:*:col-start-auto"><span aria-hidden className="relative col-start-1! row-span-3 aspect-square w-full md:row-span-1"><Spot family={x.family} className="inset-0" /></span><span><span className="block font-display text-4xl leading-none text-wine decoration-2 underline-offset-8 group-hover:underline sm:text-6xl">{x.name}</span><span className="mt-2 block text-sm">{x.house}</span></span><span className="text-soft">{x.copy[route.lang]!.story}</span><span className="md:text-right"><b className="text-lg tabular-nums md:block">{money(x.items[0]!.price, currency)}</b> <span className="text-sm text-soft">{kindName(x.items[0]!)}</span></span></Link></li>)}</ul>{all}
    </div></section>}
    {!other.length && all}
    <Waiting />
  </>
}
