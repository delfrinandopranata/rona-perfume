import { useEffect, useRef, useState } from 'react'
import { money } from '../../lib/format.ts'
import { Link } from '../../lib/router.tsx'
import { Button, Facts, cn } from '../../ui/index.tsx'
import { useField, useShop } from '../context.tsx'
import { isKey, s } from '../lang.ts'
import { ReviewList } from './ReviewList.tsx'
import { isSet, level } from '../lib/catalogue.ts'
import type { Scent } from '../lib/types.ts'
import { AddButton, Elsewhere, Head, PerMl, Section, Stock, StorePick, Vial, kindName, strengthName } from '../parts.tsx'
import { Bottle, Spot, Word, fieldOf, useOpened } from '../stage.tsx'

export function Product() {
  const { scents, route, to } = useShop(), scent = scents.find(x => x.slug === route.slug)
  // A withdrawn or unpriced scent is absent from the catalogue, so an old link ends here with nothing to buy.
  return scent ? <Page scent={scent} /> : <Head title={s('missing_t')} lead={s('missing_b')}><Button asChild className="justify-self-start"><Link href={to('collection')}>{s('see_collection')}</Link></Button></Head>
}
function Page({ scent }: { scent: Scent }) {
  const { route, store, currency, list, toggle, to, say } = useShop(), [pick, setPick] = useState(''), [past, setPast] = useState(false), buy = useRef<HTMLDivElement>(null)
  const l = route.lang, copy = scent.copy[l]!, item = scent.items.find(i => i.id === pick) ?? scent.items.find(i => level(i, store) !== 'none') ?? scent.items[0]!, on = list.includes(scent.slug), occ = 'occ_' + scent.occasion, field = fieldOf(scent), small = item.kind === 'vial', opened = useOpened()
  useField(field)
  // The phone's own sheet where there is one, otherwise the clipboard. The address names the product and nothing about the visitor.
  const share = async () => {
    const url = location.origin + to('scent', scent.slug)
    if (navigator.share) try { return await navigator.share({ title: `${scent.name}, ${scent.house}`, url }) } catch (e) { if ((e as Error).name === 'AbortError') return }
    navigator.clipboard?.writeText(url).then(() => say(s('share_done')), () => say(s('share_fail'))) ?? say(s('share_fail'))
  }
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
        <fieldset className="grid gap-2"><legend className="pb-2 font-bold">{s('formats')}</legend>{scent.items.map(i => <label key={i.id} className="flex min-h-14 cursor-pointer items-center gap-3 tight:flex-wrap rounded-md border border-edge bg-surface px-3 py-2 has-checked:border-wine has-checked:ring-1 has-checked:ring-wine"><input type="radio" name="format" className="size-5 accent-wine" checked={i.id === item.id} onChange={() => setPick(i.id)} /><span className="min-w-0 flex-1 tight:basis-3/4"><span className="block font-bold">{kindName(i)}</span><PerMl item={i} /></span><b className="tabular-nums">{money(i.price, currency)}</b></label>)}</fieldset></div>
        <div className="grid content-start gap-4"><StorePick quiet /><div aria-live="polite" className="grid gap-2"><Stock item={item} /><Elsewhere skus={[item.id]} /></div>
        <div ref={buy} className="grid"><AddButton item={item} className="min-h-13 text-base" /></div>{!isSet(scent) && <Button look="plain" aria-pressed={on} onClick={() => toggle(scent.slug)}>{s(on ? 'shortlist_on' : 'shortlist_add')}</Button>}{on && <Link href={to('compare')} className="inline-flex min-h-11 items-center justify-self-center font-bold text-wine underline underline-offset-4">{s('cmp_go', { n: list.length })}</Link>}
        <Button look="plain" onClick={share}>{s('share')}</Button>
        {isSet(scent) && <Link href={to('sets')} className="text-sm font-bold text-wine underline underline-offset-4">{s('credit_t')}</Link>}</div>
      </form>
    </div></section>
    {scent.own && <section className="grid gap-3 py-12 lg:py-20"><Vial scent={scent} lang={l} large /><p className="text-sm text-soft">{s('impression')}</p></section>}
    <div className={cn('grid gap-x-16 gap-y-10 lg:grid-cols-2', !scent.own && 'pt-12')}>
      <div className="grid content-start gap-8"><Section title={s('warnings')}><p>{copy.warning}</p></Section>
        <Section title={s('details')}><Facts items={[[s('f_family'), s(`fam_${scent.family}`)], [s('intensity'), strengthName(scent.intensity)], [s('concentration'), scent.concentration], ...(isKey(occ) ? [[s('occasion'), s(occ)] as [string, string]] : []), ...(scent.perfumer ? [[s('perfumer'), scent.perfumer] as [string, string]] : [])]} /></Section>
        {scent.claims.length > 0 && <Section title={s('claims')}><ul className="grid gap-1">{scent.claims.map((c, i) => <li key={i}>{c[l]}</li>)}</ul></Section>}</div>
      <div className="grid content-start gap-8">{scent.media && <img src={scent.media.path} alt={scent.media.alt[l]} width={1536} height={1024} loading="lazy" className="h-auto w-full" />}<Section title={s('reviews')}><ReviewList slug={scent.slug} /></Section></div>
    </div>
    <div data-buy={past || undefined} className={cn('bleed bottom-0 z-[5] mt-6 tall:sticky -mb-20 flex items-center justify-between gap-4 border-t border-line bg-paper px-4 py-2 sm:px-8 lg:hidden', !past && 'invisible')}><span className="min-w-0 text-sm">{kindName(item)}<b className="block text-lg leading-tight tabular-nums">{money(item.price, currency)}</b></span><AddButton item={item} className="min-h-12 shrink-0 whitespace-nowrap" /></div>
  </>
}
