import { useEffect, useMemo, useRef, useState } from 'react'
import { shop, useLoad } from '../../lib/api.ts'
import { money } from '../../lib/format.ts'
import { Link } from '../../lib/router.tsx'
import { remembers } from '../../lib/storage.ts'
import { Button, Facts, cn } from '../../ui/index.tsx'
import { useField, useShop } from '../context.tsx'
import { isKey, s } from '../lang.ts'
import { Ask } from './Ask.tsx'
import { Questions } from './Questions.tsx'
import { ReviewList } from './ReviewList.tsx'
import { isSet, level, placeOf } from '../lib/catalogue.ts'
import { addSeen, loadSeen } from '../lib/device.ts'
import { near, steps } from '../lib/near.ts'
import { strength } from '../lib/search.ts'
import type { Reviews, Scent } from '../lib/types.ts'
import { AddButton, Elsewhere, Head, PerMl, Seasons, Section, Stock, StorePick, Vial, kindName, send, sub, useWide } from '../parts.tsx'
import { sharing } from '../lib/route.ts'
import { Bottle, Spot, Thumb, Word, fieldOf, useOpened } from '../stage.tsx'
import { Poster } from '../tile.tsx'

/** The campaign picture also exists at half its width, which is a quarter of the download on a phone. */
const smaller = (path: string) => path === '/assets/rona-campaign.webp' ? { srcSet: '/assets/rona-campaign-768.webp 768w, /assets/rona-campaign.webp 1536w', sizes: '(min-width: 1024px) 38rem, calc(100vw - 2rem)' } : {}
export function Product() {
  const { scents, route, to } = useShop(), scent = scents.find(x => x.slug === route.slug)
  // A withdrawn or unpriced scent is absent from the catalogue, so an old link ends here with nothing to buy.
  return scent ? <Page scent={scent} /> : <Head title={s('missing_t')} lead={s('missing_b')}><Button asChild className="justify-self-start"><Link href={to('collection')}>{s('see_collection')}</Link></Button></Head>
}
/** Where the scent stands between two ends. The place is also written out, so the line is never the only answer. */
function Scale({ name, from, to, n }: { name?: string; from: string; to: string; n: number }) {
  return <li className="grid gap-2"><span className="flex justify-between gap-4 text-sm"><span className={cn(n < 3 && 'font-bold')}>{from}</span><span className={cn(n > 3 && 'font-bold')}>{to}</span></span>
    <span aria-hidden className="relative mx-2 block h-px bg-edge">{[0, 1, 2, 3, 4].map(i => <span key={i} className={cn('absolute top-1/2 -translate-1/2 rounded-full', i === n - 1 ? 'size-5 border border-edge bg-(--field)' : 'size-1.5 bg-edge')} style={{ left: `${i * 25}%` }} />)}</span><span className="sr-only">{name ?? to}: {s('scale_n', { n })}</span></li>
}
function Page({ scent }: { scent: Scent }) {
  const { scents, route, store, currency, list, toggle, wait, watch, to, say } = useShop(), [pick, setPick] = useState(''), [past, setPast] = useState(false), buy = useRef<HTMLDivElement>(null)
  const l = route.lang, copy = scent.copy[l]!, item = scent.items.find(i => i.id === pick) ?? (route.query === 'size=vial' ? scent.items.find(i => i.kind === 'vial' && level(i, store) !== 'none') : undefined) ?? scent.items.find(i => level(i, store) !== 'none') ?? scent.items[0]!, on = list.includes(scent.slug), occ = 'occ_' + scent.occasion, field = fieldOf(scent), small = item.kind === 'vial', wide = useWide(), close = near(scents, scent, wide || !scent.own ? 3 : 2), whole = isSet(scent) && close.length > 2, opened = useOpened()
  useField(field)
  const told = useLoad<Reviews>(() => shop.get('reviews', route.market, { slug: scent.slug }) as Promise<Reviews>, [route.market, scent.slug]), common = told.data?.common ?? []
  const before = useMemo(() => loadSeen(sessionStorage).filter(x => x !== scent.slug), [scent.slug]), seen = before.flatMap(x => scents.find(y => y.slug === x) ?? []).slice(0, 4)
  useEffect(() => addSeen(sessionStorage, scent.slug), [scent.slug])
  // Whoever waited for a size opens on it, and the shop has then kept its word.
  const back = scent.items.find(i => wait.includes(i.id) && placeOf(i, store)); useEffect(() => { if (back) { setPick(back.id); watch(back.id, false) } }, [back?.id])
  const gone = !placeOf(item, store), waits = wait.includes(item.id)
  const how = (x: Scent) => [s(`fam_${x.family}`), ...(isSet(scent) ? [] : steps(scent, x).slice(0, 2).map(k => s(`near_${k}`)))].join(', ')
  // The address names the product and nothing about the visitor.
  const share = () => { const url = location.origin + to('scent', scent.slug); return send({ title: `${scent.name}, ${scent.house}`, url }, url, () => say(s('share_done')), () => say(s('share_fail'))) }
  // On a phone the price and the button follow along, but only once the real button has gone off the top. Before that the bar would cover the choice it belongs to.
  // The margin counts everything below the screen as on it, so a jump from the end of the page back to the top is noticed too.
  useEffect(() => { const o = new IntersectionObserver(([e]) => setPast(!e!.isIntersecting), { rootMargin: '0px 0px 99999px 0px' }); o.observe(buy.current!); return () => o.disconnect() }, [])
  return <>
    <section data-field={field} className="bleed bg-(--field) text-(--on)"><div className="mx-auto grid max-w-7xl lg:min-h-[max(38rem,calc(100svh-7.5rem))] lg:grid-cols-[minmax(0,1fr)_27rem] lg:gap-8 lg:p-8 lg:pt-2">
      <div className={cn('@container relative grid overflow-clip', scent.own ? 'h-[min(48svh,100vw)] lg:h-auto' : 'min-h-[min(46svh,100vw)] content-end gap-6 px-4 pt-10 pb-6 sm:px-8 lg:content-center lg:py-0')}>
        {!scent.own && <Spot family={scent.family} className="top-[-12%] right-[-16%] w-[min(62%,16rem)] lg:top-[3%] lg:right-0 lg:w-[min(40%,22rem)]" />}
        <Word as="h1" name={scent.name} share={scent.own ? 94 : 115} high="50svh" className={scent.own ? 'absolute inset-x-0 top-[5%]' : 'relative text-left'} />
        {scent.own ? <div className="absolute inset-x-0 bottom-[6%] grid place-items-center"><Bottle key={small ? 'vial' : 'bottle'} scent={scent} kind={item.kind} eager sizes="(min-width: 1024px) 40vw, 60vw" className={cn((!opened || pick) && 'animate-[set-down_1s_var(--ease-pour)]', isSet(scent) || small ? 'h-[min(39svh,82vw)] lg:h-[min(68svh,44vw)]' : 'h-[min(35svh,74vw)] lg:h-[min(60svh,38vw)]')} /></div> : <div className="relative"><Vial scent={scent} lang={l} large /></div>}
      </div>
      <form data-field="paper" className="grid content-start gap-x-10 gap-y-4 bg-(--field) p-4 pt-6 text-(--on) sm:px-8 md:max-lg:grid-cols-2 lg:self-center lg:rounded-lg lg:p-6" onSubmit={e => e.preventDefault()}>
        <div className="grid content-start gap-4"><div className="grid gap-2"><p className="flex flex-wrap items-baseline justify-between gap-x-4"><span className="font-bold">{scent.house}. <span className="font-normal text-soft">{s(scent.own ? 'own' : 'partner')}</span></span><b data-price className="text-xl tabular-nums">{money(item.price, currency)}</b></p><p className="text-lg">{copy.story}</p></div>
        {scent.items.length < 2 ? <p className="flex flex-wrap items-baseline justify-between gap-x-3 border-t border-line pt-4"><b>{kindName(item)}</b><PerMl item={item} /></p> : <fieldset className="grid gap-2"><legend className="pb-2 font-bold">{s('formats')}</legend>{scent.items.map(i => <label key={i.id} className="flex min-h-14 cursor-pointer items-center gap-3 tight:flex-wrap rounded-md border border-edge bg-surface px-3 py-2 has-checked:border-wine has-checked:ring-1 has-checked:ring-wine"><input type="radio" name="format" className="size-5 accent-wine" checked={i.id === item.id} onChange={() => setPick(i.id)} /><span className="min-w-0 flex-1 tight:basis-3/4"><span className="block font-bold">{kindName(i)}</span><PerMl item={i} /></span><b className="tabular-nums">{money(i.price, currency)}</b></label>)}</fieldset>}</div>
        <div className="grid content-start gap-4"><StorePick quiet /><div aria-live="polite" className="grid gap-2"><Stock item={item} /><Elsewhere skus={[item.id]} />{remembers && gone && <><Button look="plain" className="justify-self-start" aria-pressed={waits} onClick={() => watch(item.id, !waits)}>{s(waits ? 'wait_on' : 'wait_add')}</Button><p className="text-sm text-soft">{s('wait_b')}</p></>}{close.length > 0 && scent.items.every(i => i.stock.every(x => x.level === 'none')) && <Button look="plain" className="justify-self-start" onClick={() => { const e = document.getElementById('near')!; e.focus({ preventScroll: true }); e.scrollIntoView() }}>{s('see_near')}</Button>}</div>
        <Seasons skus={[item.id]} /><div ref={buy} className="grid"><AddButton item={item} className="min-h-13 text-base" /></div><div className="flex flex-wrap gap-2">{!isSet(scent) && <Button look="plain" className="flex-auto" aria-pressed={on} onClick={() => toggle(scent.slug)}>{s(on ? 'shortlist_on' : 'shortlist_add')}</Button>}<Button look="plain" className="flex-auto" onClick={share}>{s('share')}</Button></div>{!isSet(scent) && <Link href={to('visit', '', sharing([scent.slug]))} className="inline-flex min-h-11 items-center justify-self-center font-bold text-wine underline underline-offset-4">{s('vi_sm_go')}</Link>}{on && <Link href={to('compare')} className="inline-flex min-h-11 items-center justify-self-center font-bold text-wine underline underline-offset-4">{s('cmp_go', { n: list.length })}</Link>}
        {isSet(scent) && <Link href={to('sets')} className="inline-flex min-h-11 items-center text-sm font-bold text-wine underline underline-offset-4">{s('credit_t')}</Link>}</div>
      </form>
    </div></section>
    <section className={cn('grid items-center gap-x-16 gap-y-10 py-12 lg:py-20', scent.media && 'lg:grid-cols-2')}>
      <div className={cn('grid min-w-0 gap-10', !scent.media && scent.own && !isSet(scent) && 'lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)] lg:items-center lg:gap-16')}>{scent.own && <div className="grid min-w-0 gap-3"><Vial scent={scent} lang={l} large /><p className="text-sm text-soft">{s('impression')}</p></div>}
        {!isSet(scent) && <div data-field={scent.family} className="grid gap-5"><h2 className={sub}>{s('scale_t')}</h2><ul className={cn('grid gap-6', !scent.own && 'md:grid-cols-3 md:gap-12')}>
          <Scale name={s('intensity')} from={s('int_soft')} to={s('int_strong')} n={scent.intensity} /><Scale from={s('a_deep')} to={s('a_bright')} n={scent.brightness} /><Scale from={s('a_cool')} to={s('a_warm')} n={scent.warmth} /></ul></div>}</div>
      {scent.media && <img src={scent.media.path} {...smaller(scent.media.path)} alt={scent.media.alt[l]} width={1536} height={1024} loading="lazy" className="h-auto w-full" />}
    </section>
    <div className="grid gap-x-12 gap-y-10 md:grid-cols-2 lg:grid-cols-3">
      <Section title={s('details')}><Facts items={[[s('f_family'), s(`fam_${scent.family}`)], [s('intensity'), s(`int_${strength(scent.intensity)}`)], [s('concentration'), scent.concentration], ...(isKey(occ) ? [[s('occasion'), s(occ)] as [string, string]] : []), ...(scent.perfumer ? [[s('perfumer'), scent.perfumer] as [string, string]] : [])]} /></Section>
      <Section title={s('warnings')}><p>{copy.warning}</p></Section>
      {scent.claims.length > 0 && <Section title={s('claims')}><ul className="grid gap-1">{scent.claims.map((c, i) => <li key={i}>{c[l]}</li>)}</ul></Section>}
      <Section title={s('reviews')}><ReviewList key={route.market + scent.slug} slug={scent.slug} got={told} /></Section>
    </div>
    {common.length > 0 && <section aria-labelledby="common" className="mt-12 grid gap-x-16 gap-y-4 border-t border-line pt-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]"><h2 id="common" className={sub}>{s('common_t')}</h2><Questions items={common} /></section>}
    {remembers && <Ask key={scent.slug} scent={scent} />}
    {close.length > 0 && <section className="grid gap-6 pt-16 lg:pt-24"><h2 id="near" tabIndex={-1} className={`scroll-mt-6 ${sub}`}>{isSet(scent) ? s('inside') : s('near_t', { x: scent.name })}</h2>
      {/* A partner's page shows no Rona bottle or ground, so there the scents are drops in a list. */}
      {scent.own ? <ul className={cn('gap-x-3 gap-y-8 sm:gap-x-6', whole ? 'flex flex-wrap gap-x-2 *:min-w-min *:flex-[1_0_30%] tight:*:basis-full' : 'grid grid-cols-2 *:min-w-0 tight:grid-cols-1 md:grid-cols-3')}>{close.map(x => <li key={x.slug} className="grid content-start gap-2"><Poster scent={x} heading="h3" className="aspect-[4/5]" /><p className="text-sm">{how(x)}</p><p className="flex flex-wrap items-baseline justify-between gap-x-3"><span className="text-sm text-soft">{kindName(x.items[0]!)}</span><b className="tabular-nums">{money(x.items[0]!.price, currency)}</b></p></li>)}</ul>
        : <ul>{close.map(x => <li key={x.slug} className="border-t border-line last:border-b"><Link href={to('scent', x.slug)} className="group flex flex-wrap items-center gap-x-5 gap-y-1 py-4"><span aria-hidden className="relative size-14 shrink-0"><Spot family={x.family} className="inset-0" /></span><span className="min-w-0 flex-1"><span className="block font-display text-3xl leading-none text-wine decoration-2 underline-offset-6 group-hover:underline">{x.name}</span><span className="mt-1 block text-sm">{x.house}. {how(x)}</span></span><b className="tabular-nums">{money(x.items[0]!.price, currency)}</b></Link></li>)}</ul>}</section>}
    {seen.length > 0 && <nav aria-labelledby="seen" className="grid gap-4 pt-16 lg:pt-24"><h2 id="seen" className={sub}>{s('seen_t')}</h2><ul className="grid gap-2 min-[23rem]:grid-cols-2 lg:grid-cols-4">{seen.map(x => <li key={x.slug} className="grid"><Link href={to('scent', x.slug)} className="group flex items-center gap-3 border border-line pr-3"><Thumb scent={x} className="w-20 shrink-0" /><span className="grid min-w-0"><b className="break-words decoration-2 underline-offset-4 group-hover:underline">{x.name}</b><span className="text-sm text-soft">{x.house}</span></span></Link></li>)}</ul></nav>}
    <div data-buy={past || undefined} className={cn('bleed bottom-0 z-[5] mt-6 tall:sticky -mb-20 flex items-center justify-between gap-4 border-t border-line bg-paper px-4 py-2 sm:px-8 lg:hidden', !past && 'invisible')}><span className="min-w-0 text-sm">{kindName(item)}<b className="block text-lg leading-tight tabular-nums">{money(item.price, currency)}</b></span><AddButton item={item} className="min-h-12 shrink-0 whitespace-nowrap" /></div>
  </>
}
