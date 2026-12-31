import { startTransition, useDeferredValue, useEffect, useRef, useState } from 'react'
import { money } from '../../lib/format.ts'
import { Link, go } from '../../lib/router.tsx'
import { Button, Check, Field, Input, Select, cn } from '../../ui/index.tsx'
import { useShop } from '../context.tsx'
import { s } from '../lang.ts'
import { budgets, closest, facets, fromQuery, leftOut, noFilters, search, shown, toQuery } from '../lib/search.ts'
import type { Filters } from '../lib/search.ts'
import { CompareBar, Head, StorePick, sub } from '../parts.tsx'
import { Spot } from '../stage.tsx'
import { ScentTile, Steps } from '../tile.tsx'

export function Collection() {
  const { scents, route, market, store, currency, to } = useShop(), [f, setF] = useState<Filters>(() => fromQuery(route.query)), count = useRef<HTMLParagraphElement>(null), [more, setMore] = useState(false)
  // The first rows are drawn at once and the rest right after, so the first pictures do not wait for all of them.
  const [all, setAll] = useState(false); useEffect(() => startTransition(() => setAll(true)), [])
  const have = facets(scents), typed = useDeferredValue(f), found = search(scents, typed, store, market), close = found.length ? null : closest(scents, typed, store, market), not = leftOut(scents, typed.q, market), q = toQuery(f)
  useEffect(() => { if (q !== route.query) go(to('collection', '', q), true) }, [q])
  // Back and forward change the address, so the filters follow it.
  useEffect(() => { if (route.query !== q) setF(fromQuery(route.query)) }, [route.query])
  const set = (p: Partial<Filters>) => setF(x => ({ ...x, ...p }))
  const active: [string, Partial<Filters>][] = [
    ...(f.q.trim() ? [[`“${f.q.trim()}”`, { q: '' }]] : []), ...(f.family ? [[s(`fam_${f.family}`), { family: '' }]] : []), ...(f.house ? [[f.house, { house: '' }]] : []), ...(f.format ? [[s(`fmt_${f.format}`), { format: '' }]] : []),
    ...(f.max !== null ? [[`${s('f_budget')} ${money(f.max, currency)}`, { max: null }]] : []), ...(f.intensity ? [[s(`int_${f.intensity}`), { intensity: '' }]] : []), ...(f.occasion ? [[s(`occ_${f.occasion}`), { occasion: '' }]] : []), ...(f.available ? [[s('f_stock'), { available: false }]] : []),
  ] as [string, Partial<Filters>][]
  const drop = (p: Partial<Filters>) => { set(p); count.current?.focus() }
  return <><Head title={s('col_t')} lead={s('col_b')} />
    <form role="search" aria-label={s('filters')} className="pb-5" onSubmit={e => e.preventDefault()}>
      {/* The colour of a family is the quickest way in, so it is always in view. Sets are found under Format. */}
      <fieldset className="pb-4 sm:pb-5"><legend className="pb-2 text-sm font-bold max-sm:sr-only">{s('f_family')}</legend><div className="grid auto-cols-fr grid-flow-col tight:grid-flow-row">{(['', ...have.families.filter(x => x !== 'mixed')] as Filters['family'][]).map(x => <label key={x} data-field={x || 'house'} className="relative flex min-h-12 min-w-0 cursor-pointer items-end overflow-clip bg-(--field) p-2 text-sm text-(--on) has-checked:font-bold has-focus-visible:z-1 has-focus-visible:outline-3 has-focus-visible:outline-offset-2 has-focus-visible:outline-focus sm:min-h-24 sm:p-4 sm:text-base">{x && <Spot family={x} className="top-[-30%] right-[-10%] h-[110%] max-sm:hidden" />}<input type="radio" name="family" className="peer absolute inset-0 cursor-pointer opacity-0" checked={f.family === x} onChange={() => set({ family: x })} /><span className="pointer-events-none relative underline-offset-6 peer-checked:underline peer-checked:decoration-2">{x ? s(`fam_${x}`) : s('any')}</span></label>)}</div></fieldset>
      {/* Eight fields in two rows of four. In one row the browser cuts the longer choices off. */}
      <div className="grid items-end gap-3 md:grid-cols-[1.1fr_1fr_1.15fr_.95fr]"><div className="flex items-end gap-3 tight:flex-wrap"><Field label={s('search')} className="flex-1"><Input type="search" placeholder={s('s_eg')} value={f.q} maxLength={80} onChange={e => set({ q: e.target.value })} /></Field><Button look="plain" className="md:hidden" aria-expanded={more} aria-controls="filters" onClick={() => setMore(!more)}>{s('filters')}{active.length > 0 && <span aria-hidden className="tabular-nums">{active.length}</span>}</Button></div>
      <div id="filters" className={cn('grid-cols-2 tight:grid-cols-1 items-end gap-3 md:contents', more ? 'grid' : 'hidden')}>
      <Field label={s('f_house')}><Select value={f.house} onChange={e => set({ house: e.target.value })}><option value="">{s('any')}</option>{have.houses.map(x => <option key={x}>{x}</option>)}</Select></Field>
      <Field label={s('f_format')}><Select value={f.format} onChange={e => set({ format: e.target.value as Filters['format'] })}><option value="">{s('any')}</option>{have.formats.map(x => <option key={x} value={x}>{s(`fmt_${x}`)}</option>)}</Select></Field>
      <Field label={s('intensity')}><Select value={f.intensity} onChange={e => set({ intensity: e.target.value as Filters['intensity'] })}><option value="">{s('any')}</option>{(['soft', 'medium', 'strong'] as const).map(x => <option key={x} value={x}>{s(`int_${x}`)}</option>)}</Select></Field>
      {(have.occasions.length > 1 || f.occasion) && <Field label={s('occasion')}><Select value={f.occasion} onChange={e => set({ occasion: e.target.value as Filters['occasion'] })}><option value="">{s('any')}</option>{have.occasions.map(x => <option key={x} value={x}>{s(`occ_${x}`)}</option>)}</Select></Field>}
      <Field label={s('f_budget')}><Select value={f.max ?? ''} onChange={e => set({ max: e.target.value ? Number(e.target.value) : null })}><option value="">{s('any')}</option>{[...new Set([...budgets[market], ...(f.max === null ? [] : [f.max])])].sort((a, b) => a - b).map(x => <option key={x} value={x}>{money(x, currency)}</option>)}</Select></Field>
      <Field label={s('sort')}><Select value={f.sort} onChange={e => set({ sort: e.target.value as Filters['sort'] })}><option value="">{s('sort_own')}</option><option value="low">{s('sort_low')}</option><option value="high">{s('sort_high')}</option>{(f.sort === 'rated' || scents.some(x => x.rated)) && <option value="rated">{s('sort_rated')}</option>}</Select></Field>
      <Check label={s('f_stock')} checked={f.available} onChange={e => set({ available: e.target.checked })} /></div></div>
    </form>
    <div className="flex flex-wrap items-center gap-3 pb-6"><p ref={count} tabIndex={-1} role="status" className="font-bold">{s('results', { n: found.length })}</p>{active.length > 0 && found.length > 0 && active.map(([name, p]) => <Button key={name} look="plain" size="sm" className="min-h-11" aria-label={s('drop', { x: name })} onClick={() => drop(p)}>{name} <span aria-hidden>×</span></Button>)}<StorePick className="ml-auto" /></div>
    {not.out.length + not.unknown.length > 0 && <p className="max-w-prose pb-6 text-sm text-soft">{not.out.length > 0 && s('no_out', { x: not.out.join(', ') }) + ' '}{not.unknown.length > 0 && s('no_none', { x: not.unknown.join(', ') }) + ' '}{s('no_note')}</p>}
    {found.length ? <Steps of={q} rows={all ? found : found.slice(0, 3)} className="grid gap-x-6 gap-y-12 sm:grid-cols-2 lg:grid-cols-3">{(x, i) => <ScentTile key={x.slug} scent={x} item={shown(x, typed, store, market)} eager={i < 3} />}</Steps> : <section className="grid justify-items-start gap-4 border-t border-line py-12"><h2 className="font-display text-4xl text-wine">{s('none_t')}</h2>{active.length > 0 && <><p>{s('none_b')}</p><div className="flex flex-wrap gap-2">{active.map(([name, p]) => <Button key={name} look="plain" aria-label={s('drop', { x: name })} onClick={() => drop(p)}>{name} <span aria-hidden>×</span></Button>)}</div><Button onClick={() => drop({ ...noFilters, sort: f.sort })}>{s('clear')}</Button></>}<Link href={to('finder')} className="inline-flex min-h-11 items-center font-bold text-wine underline underline-offset-4">{s('home_quiz')}</Link></section>}
    {close && close.scents.length > 0 && <section aria-labelledby="close" className="border-t border-line pt-10"><h2 id="close" className={cn(sub, 'pb-8')}>{s(close.some ? 'close_some' : 'close_all')}</h2><Steps of={q} rows={close.scents} className="grid gap-x-6 gap-y-12 sm:grid-cols-2 lg:grid-cols-3">{x => <ScentTile key={x.slug} scent={x} item={shown(x, typed, store, market)} heading="h3" />}</Steps></section>}
    <CompareBar />
  </>
}
