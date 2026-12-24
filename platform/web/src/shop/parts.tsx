import { useId, useState } from 'react'
import type { ReactNode } from 'react'
import { money } from '../lib/format.ts'
import { Link } from '../lib/router.tsx'
import { Badge, Button, cn } from '../ui/index.tsx'
import { useShop } from './context.tsx'
import { s } from './lang.ts'
import type { Key } from './lang.ts'
import { isSet, level } from './lib/catalogue.ts'
import { perMl } from './lib/money.ts'
import { strength } from './lib/search.ts'
import type { Family, Item, Lang, Scent } from './lib/types.ts'

// The liquid darkens from opening to dry-down. Every band also carries its name in text.
const liquid: Record<Family, [string, string, string]> = {
  fresh: ['#f3e3a1', '#dcc56a', '#b99b51'], floral: ['#f1d3c8', '#d9a096', '#b26a65'], woody: ['#d9a86c', '#a86a3d', '#664133'], amber: ['#f0c27a', '#d08f3c', '#99591f'], mixed: ['#dcc56a', '#d9a096', '#a86a3d'],
}
/** The scent as a vial on its side: what you smell first is nearest the cap. */
export function Vial({ scent, lang, large }: { scent: Scent; lang: Lang; large?: boolean }) {
  const c = scent.copy[lang]!, set = isSet(scent), id = useId(), tint = liquid[scent.family]
  const names = [c.opening, c.heart, c.drydown], heads: Key[] = ['opening', 'heart', 'drydown']
  return <figure className="m-0 min-w-0">
    <svg viewBox="0 0 640 56" className={cn('block w-full', large ? 'h-12 sm:h-16' : 'h-8 sm:h-9')} preserveAspectRatio="none" aria-hidden>
      <defs><clipPath id={id}><rect x="58" y="7" width="574" height="42" rx="20" /></clipPath></defs>
      <rect x="0" y="4" width="54" height="48" rx="4" fill="#581923" /><rect x="8" y="8" width="38" height="7" rx="3" fill="#8a3a45" />
      <rect x="54" y="14" width="10" height="28" fill="#c9ad86" />
      <g clipPath={`url(#${id})`}>
        {tint.map((f, i) => <rect key={i} x={58 + i * 192} y="7" width="193" height="42" fill={f} />)}
        {set && [250, 442].map(x => <rect key={x} x={x - 5} y="7" width="10" height="42" fill="#fbf7f0" />)}
        <rect x="58" y="11" width="574" height="7" fill="#ffffff" opacity=".4" />
      </g>
      <rect x="58" y="7" width="574" height="42" rx="20" fill="none" stroke="#8f7a69" strokeWidth="1.5" />
    </svg>
    <figcaption><dl className="mt-2 grid grid-cols-3 gap-2 sm:pl-[8.5%]">{names.map((n, i) => <div key={i} className="min-w-0"><dt className="text-xs text-soft">{set ? s('slot', { n: i + 1 }) : s(heads[i]!)}</dt><dd className={cn('font-bold break-words hyphens-auto', large ? 'text-base sm:text-lg' : 'text-sm')}>{n}</dd></div>)}</dl></figcaption>
  </figure>
}
export const kindName = (i: Pick<Item, 'kind' | 'ml'>) => s(`kind_${i.kind}`, { n: i.ml })
export const strengthName = (n: number) => s('intensity_of', { x: s(`int_${strength(n)}`), n })
export function Stock({ item }: { item: Item }) {
  const { store, storeName } = useShop(), l = level(item, store)
  return <span className="justify-self-start"><Badge tone={l === 'ready' ? 'good' : l === 'low' ? 'warn' : 'plain'}>{s(`stock_${l}`, { x: storeName })}</Badge></span>
}
export function AddButton({ item, label, className }: { item: Item; label?: ReactNode; className?: string }) {
  const { bags, market, setQty, store, say, cat } = useShop(), have = bags[market].find(l => l.sku === item.id)?.qty ?? 0, name = `${item.name}, ${kindName(item)}`
  return <Button className={className} disabled={level(item, store) === 'none' || have >= 9 || !cat.checkout} aria-label={`${s('add')}: ${name}`} onClick={() => { setQty(item.id, have + 1); say(s('added', { x: name })) }}>{label ?? s('add')}</Button>
}
export function PerMl({ item }: { item: Item }) { const { currency } = useShop(); return <span className="text-sm text-soft">{s('per_ml', { x: money(perMl(item.price, item.ml), currency) })}</span> }
export function StorePick({ className }: { className?: string }) {
  const { cat, store, setStore } = useShop(), id = useId()
  if (cat.stores.length < 2) return null
  return <div className={cn('flex items-center gap-2 text-sm', className)}><label htmlFor={id} className="font-bold">{s('store')}</label><select id={id} value={store} onChange={e => setStore(e.target.value)} className="min-h-11 rounded-md border border-edge bg-surface px-3">{cat.stores.map(x => <option key={x.id} value={x.id}>{x.name}</option>)}</select></div>
}
/** One scent across the page: name, vial, then what it costs. */
export function ScentRow({ scent, note, heading: H = 'h2' }: { scent: Scent; note?: ReactNode; heading?: 'h2' | 'h3' }) {
  const { to, route, currency, list, toggle } = useShop(), main = scent.items[0]!, vial = scent.items.find(i => i.kind === 'vial'), on = list.includes(scent.slug)
  return <article className="grid gap-x-10 gap-y-4 border-t border-line py-7 md:grid-cols-[11rem_minmax(0,1fr)] lg:grid-cols-[13rem_minmax(0,1fr)_17.5rem]" data-scent={scent.slug}>
    <div className="min-w-0"><H className="font-display text-4xl leading-none text-wine lg:text-5xl"><Link href={to('scent', scent.slug)} className="underline-offset-8 hover:underline">{scent.name}</Link></H>
      <p className="mt-2 text-sm">{scent.house}</p><p className="text-sm text-soft">{s(`fam_${scent.family}`)}, {s(`int_${strength(scent.intensity)}`).toLowerCase()}</p></div>
    <div className="grid min-w-0 content-start gap-3"><Vial scent={scent} lang={route.lang} />{note}</div>
    <div className="grid content-start gap-2 md:col-start-2 lg:col-start-3">
      <p className="flex flex-wrap items-baseline justify-between gap-x-3"><span className="text-sm">{kindName(main)}</span><b className="text-lg tabular-nums">{money(main.price, currency)}</b></p>
      <Stock item={main} /><div className="flex flex-wrap gap-2"><AddButton item={main} className="flex-auto" />{!isSet(scent) && <Button look="plain" aria-pressed={on} aria-label={`${s(on ? 'shortlist_on' : 'nav_compare')}: ${scent.name}`} onClick={() => toggle(scent.slug)}>{s(on ? 'shortlist_on' : 'nav_compare')}</Button>}</div>
      {vial && vial !== main && <p className="text-sm text-soft">{kindName(vial)}, <span className="tabular-nums">{money(vial.price, currency)}</span></p>}
    </div>
  </article>
}
export const Head = ({ title, lead, children }: { title: ReactNode; lead?: ReactNode; children?: ReactNode }) => <header className="grid gap-3 pt-10 pb-8"><h1 className="max-w-3xl font-display text-5xl leading-[.95] tracking-tight text-wine sm:text-6xl">{title}</h1>{lead && <p className="max-w-[58ch] text-lg text-soft">{lead}</p>}{children}</header>
export function Copy({ text, label }: { text: string; label: string }) {
  const [done, set] = useState(false)
  return <Button look="plain" size="sm" aria-label={`${s('copy')}: ${label}`} onClick={() => { navigator.clipboard?.writeText(text).then(() => set(true)).catch(() => {}) }}><span aria-live="polite">{s(done ? 'copied' : 'copy')}</span></Button>
}
