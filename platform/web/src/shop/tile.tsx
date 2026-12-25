import type { ReactNode } from 'react'
import { money } from '../lib/format.ts'
import { Link } from '../lib/router.tsx'
import { Button, cn } from '../ui/index.tsx'
import { useShop } from './context.tsx'
import { s } from './lang.ts'
import { isSet } from './lib/catalogue.ts'
import { strength } from './lib/search.ts'
import type { Scent } from './lib/types.ts'
import { AddButton, Stock, Vial, kindName } from './parts.tsx'
import { Bottle, Spot, Word, fieldOf } from './stage.tsx'

export const Poster = ({ scent, eager, heading, className }: { scent: Scent; eager?: boolean; heading: 'h2' | 'h3'; className?: string }) => <Link href={useShop().to('scent', scent.slug)} data-field={fieldOf(scent)} className={cn('group @container relative block aspect-[5/4] overflow-clip bg-(--field) sm:aspect-[4/5]', className)}>
  {!scent.own && <Spot family={scent.family} className="top-[-14%] right-[-12%] w-[62%] transition-transform duration-700 ease-pour group-hover:scale-105" />}
  <Word as={heading} name={scent.name} share={92} high="100cqi" className={scent.own ? 'absolute inset-x-0 top-[6%]' : 'absolute bottom-[21%] left-[4%] tight:bottom-[34%]'} />
  {scent.own ? <Bottle scent={scent} sizes="(min-width: 1024px) 24vw, (min-width: 640px) 36vw, 60vw" eager={eager} className={cn('absolute bottom-[7%] left-1/2 -translate-x-1/2 transition-transform duration-700 ease-pour group-hover:-translate-y-[3%]', isSet(scent) ? 'h-[74%]' : 'h-[70%] sm:h-[64%]')} />
    : <span className="absolute bottom-[8%] left-[4%] text-(--on)">{scent.house}</span>}
</Link>
/** One scent in the collection: its colour and bottle, how it opens and settles, then what it costs. */
export function ScentTile({ scent, eager, note, heading = 'h2' }: { scent: Scent; eager?: boolean; note?: ReactNode; heading?: 'h2' | 'h3' }) {
  const { route, currency, list, toggle } = useShop(), main = scent.items[0]!, vial = scent.items.find(i => i.kind === 'vial'), on = list.includes(scent.slug)
  return <article data-scent={scent.slug} className="flex min-w-0 flex-col gap-4">
    <Poster scent={scent} eager={eager} heading={heading} />
    {note}
    <Vial scent={scent} lang={route.lang} />
    <div className="mt-auto grid gap-2">
      <p className="text-sm text-soft">{scent.house}, {s(`fam_${scent.family}`).toLowerCase()}, {s(`int_${strength(scent.intensity)}`).toLowerCase()}</p>
      <p className="flex flex-wrap items-baseline justify-between gap-x-3"><span>{kindName(main)}</span><b className="text-xl tabular-nums">{money(main.price, currency)}</b></p>
      <p className="flex min-h-[1lh] flex-wrap max-sm:empty:hidden items-baseline justify-between gap-x-3 text-sm text-soft">{vial && vial !== main && <><span>{kindName(vial)}</span><span className="tabular-nums">{money(vial.price, currency)}</span></>}</p>
      <Stock item={main} /><div className="flex flex-wrap gap-2"><AddButton item={main} className="flex-auto" />{!isSet(scent) && <Button look="plain" aria-pressed={on} aria-label={`${s(on ? 'shortlist_on' : 'nav_compare')}: ${scent.name}`} onClick={() => toggle(scent.slug)}>{s(on ? 'shortlist_on' : 'nav_compare')}</Button>}</div>
    </div>
  </article>
}
