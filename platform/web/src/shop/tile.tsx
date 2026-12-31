import { useEffect, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { money, num } from '../lib/format.ts'
import { Link } from '../lib/router.tsx'
import { Button, cn } from '../ui/index.tsx'
import { useShop } from './context.tsx'
import { s } from './lang.ts'
import { isSet } from './lib/catalogue.ts'
import { strength } from './lib/search.ts'
import type { Item, Scent } from './lib/types.ts'
import { AddButton, Stock, Vial, kindName } from './parts.tsx'
import { Bottle, Spot, Word, fieldOf } from './stage.tsx'

export const Poster = ({ scent, kind, eager, heading, className }: { scent: Scent; kind?: Item['kind']; eager?: boolean; heading: 'h2' | 'h3'; className?: string }) => <Link href={useShop().to('scent', scent.slug, kind === 'vial' ? 'size=vial' : '')} data-field={fieldOf(scent)} className={cn('group @container relative block aspect-[5/4] overflow-clip bg-(--field) sm:aspect-[4/5]', className)}>
  {!scent.own && <Spot family={scent.family} className="top-[-14%] right-[-12%] w-[62%] transition-transform duration-700 ease-pour group-hover:scale-105" />}
  {scent.own ? <><Word as={heading} name={scent.name} share={92} high="100cqi" className="absolute inset-x-0 top-[6%]" /><Bottle scent={scent} kind={kind} sizes="(min-width: 1024px) 24vw, (min-width: 640px) 36vw, 60vw" eager={eager} className={cn('absolute bottom-[7%] left-1/2 -translate-x-1/2 transition-transform duration-700 ease-pour group-hover:-translate-y-[3%]', isSet(scent) ? 'h-[74%]' : 'h-[70%] sm:h-[64%]')} /></>
    : <div className="absolute inset-x-[4%] bottom-[8%] grid"><Word as={heading} name={scent.name} share={92} high="100cqi" className="text-left" /><span className="grid min-h-[13cqi] content-end pt-1 text-(--on)">{scent.house}</span></div>}
</Link>
/** One scent in the collection: its colour and bottle, how it opens and settles, then what it costs. */
export function ScentTile({ scent, item, eager, note, heading = 'h2' }: { scent: Scent; /** The size it sells, where not the first. */ item?: Item; eager?: boolean; note?: ReactNode; heading?: 'h2' | 'h3' }) {
  const { route, currency, list, toggle } = useShop(), main = item ?? scent.items[0]!, vial = scent.items.find(i => i.kind === 'vial'), on = list.includes(scent.slug)
  return <article data-scent={scent.slug} className="flex min-w-0 flex-col gap-4">
    <Poster scent={scent} kind={main.kind} eager={eager} heading={heading} />
    {note}
    <Vial scent={scent} lang={route.lang} />
    <div className="mt-auto grid gap-2">
      <p className="text-sm text-soft">{scent.house}, {s(`fam_${scent.family}`).toLowerCase()}, {s(`int_${strength(scent.intensity)}`).toLowerCase()}</p>
      {scent.rated && <p data-rated className="text-sm">{s('reviews_sum', { x: num(scent.rated.average), n: scent.rated.n })}</p>}
      <p className="flex flex-wrap items-baseline justify-between gap-x-3"><span>{kindName(main)}</span><b className="text-xl tabular-nums">{money(main.price, currency)}</b></p>
      <p className="flex min-h-[1lh] flex-wrap max-sm:empty:hidden items-baseline justify-between gap-x-3 text-sm text-soft">{vial && vial !== main && <><span>{kindName(vial)}</span><span className="tabular-nums">{money(vial.price, currency)}</span></>}</p>
      <Stock item={main} /><div className="flex flex-wrap gap-2"><AddButton item={main} className="flex-auto" />{!isSet(scent) && <Button look="plain" aria-pressed={on} aria-label={`${s(on ? 'shortlist_on' : 'nav_compare')}: ${scent.name}`} onClick={() => toggle(scent.slug)}>{s(on ? 'shortlist_on' : 'nav_compare')}</Button>}</div>
    </div>
  </article>
}
/** Scents drawn at once. It divides evenly into rows of two and three. */
const STEP = 48
/** A long list in steps. How far it was opened stays with the page's entry in the browser's history, so Back finds the same place. `of` names what is listed: another choice starts from the top. */
export function Steps<R>({ rows, of, className, children }: { rows: R[]; of: string; className: string; children: (r: R, i: number) => ReactNode }) {
  const [most, set] = useState<{ of: string; n: number }>(() => { const was = history.state?.shown; return was?.of === of ? was : { of, n: STEP } }), box = useRef<HTMLDivElement>(null), from = useRef(0), n = most.of === of ? most.n : STEP
  // The keyboard goes on at the first scent that was added.
  useEffect(() => { if (from.current) { box.current?.children[from.current]?.querySelector<HTMLElement>('a,button')?.focus({ preventScroll: true }); from.current = 0 } }, [n])
  const more = () => { from.current = n; const next = { of, n: n + STEP }; history.replaceState({ ...history.state, shown: next }, ''); set(next) }
  return <><div ref={box} className={className}>{rows.slice(0, n).map(children)}</div>
    {rows.length > n && <div className="grid justify-items-center gap-3 pt-10"><p role="status" className="text-sm text-soft">{s('more_of', { n, of: rows.length })}</p><Button look="plain" onClick={more}>{s('more_go')}</Button></div>}</>
}
