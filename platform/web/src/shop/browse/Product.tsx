import { useState } from 'react'
import { money } from '../../lib/format.ts'
import { Link } from '../../lib/router.tsx'
import { Button, Facts, Section } from '../../ui/index.tsx'
import { useShop } from '../context.tsx'
import { isKey, s } from '../lang.ts'
import { ReviewList } from './ReviewList.tsx'
import { isSet, level } from '../lib/catalogue.ts'
import { AddButton, Head, PerMl, Stock, StorePick, Vial, kindName, strengthName } from '../parts.tsx'

export function Product() {
  const { scents, route, store, currency, list, toggle, to } = useShop(), scent = scents.find(x => x.slug === route.slug), [pick, setPick] = useState('')
  // A withdrawn or unpriced scent is absent from the catalogue, so an old link ends here with nothing to buy.
  if (!scent) return <Head title={s('missing_t')} lead={s('missing_b')}><Button asChild className="justify-self-start"><Link href={to('collection')}>{s('see_collection')}</Link></Button></Head>
  const l = route.lang, copy = scent.copy[l]!, item = scent.items.find(i => i.id === pick) ?? scent.items.find(i => level(i, store) !== 'none') ?? scent.items[0]!, on = list.includes(scent.slug), occ = 'occ_' + scent.occasion
  return <div className="grid gap-x-14 gap-y-10 pt-10 lg:grid-cols-[minmax(0,1.25fr)_minmax(20rem,.75fr)]">
    <div className="contents min-w-0 content-start gap-8 lg:grid">
      <header className="grid gap-3"><h1 className="font-display text-7xl leading-[.85] tracking-tight text-wine sm:text-8xl">{scent.name}</h1><p className="pt-3 text-lg">{scent.house}. <span className="text-soft">{s(scent.own ? 'own' : 'partner')}</span></p><p className="max-w-[46ch] text-xl">{copy.story}</p></header>
      <div className="grid gap-3"><Vial scent={scent} lang={l} large /><p className="text-sm text-soft">{s('impression')}</p></div>
      {scent.media && <img src={scent.media.path} alt={scent.media.alt[l]} width={1536} height={1024} loading="lazy" className="order-2 h-auto w-full lg:order-none" />}
    </div>
    <div className="contents min-w-0 content-start gap-8 lg:grid">
      <form className="order-1 grid gap-4 bg-wash p-5 sm:p-6 lg:order-none" onSubmit={e => e.preventDefault()}>
        <fieldset className="grid gap-2"><legend className="pb-2 font-bold">{s('formats')}</legend>{scent.items.map(i => <label key={i.id} className="flex min-h-14 cursor-pointer items-center gap-3 rounded-md border border-edge bg-surface px-3 py-2 has-checked:border-wine has-checked:ring-1 has-checked:ring-wine"><input type="radio" name="format" className="size-5 accent-wine" checked={i.id === item.id} onChange={() => setPick(i.id)} /><span className="min-w-0 flex-1"><span className="block font-bold">{kindName(i)}</span><PerMl item={i} /></span><b className="tabular-nums">{money(i.price, currency)}</b></label>)}</fieldset>
        <StorePick /><div aria-live="polite"><Stock item={item} /></div>
        <AddButton item={item} className="min-h-13 text-base" />{!isSet(scent) && <Button look="plain" aria-pressed={on} onClick={() => toggle(scent.slug)}>{s(on ? 'shortlist_on' : 'shortlist_add')}</Button>}
        {isSet(scent) && <Link href={to('sets')} className="text-sm font-bold text-wine underline underline-offset-4">{s('credit_t')}</Link>}
      </form>
      <div className="order-3 grid min-w-0 gap-8 lg:order-none"><Section title={s('warnings')}><p>{copy.warning}</p></Section>
      <Section title={s('details')}><Facts items={[[s('f_family'), s(`fam_${scent.family}`)], [s('intensity'), strengthName(scent.intensity)], [s('concentration'), scent.concentration], ...(isKey(occ) ? [[s('occasion'), s(occ)] as [string, string]] : []), ...(scent.perfumer ? [[s('perfumer'), scent.perfumer] as [string, string]] : [])]} /></Section>
      {scent.claims.length > 0 && <Section title={s('claims')}><ul className="grid gap-1">{scent.claims.map((c, i) => <li key={i}>{c[l]}</li>)}</ul></Section>}
      <Section title={s('reviews')}><ReviewList slug={scent.slug} /></Section></div>
    </div>
  </div>
}
