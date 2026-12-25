import { startTransition, useDeferredValue, useEffect, useRef, useState } from 'react'
import { money } from '../../lib/format.ts'
import { go } from '../../lib/router.tsx'
import { Button, Check, Field, Input, Select, cn } from '../../ui/index.tsx'
import { useShop } from '../context.tsx'
import { s } from '../lang.ts'
import { budgets, facets, fromQuery, noFilters, search, toQuery } from '../lib/search.ts'
import type { Filters } from '../lib/search.ts'
import { CompareBar, Head, StorePick } from '../parts.tsx'
import { ScentTile } from '../tile.tsx'

export function Collection() {
  const { scents, route, market, store, currency, to } = useShop(), [f, setF] = useState<Filters>(() => fromQuery(route.query)), count = useRef<HTMLParagraphElement>(null), [more, setMore] = useState(false)
  // The first rows are drawn at once and the rest right after, so the first pictures do not wait for all of them.
  const [all, setAll] = useState(false); useEffect(() => startTransition(() => setAll(true)), [])
  const have = facets(scents), found = search(scents, useDeferredValue(f), store), q = toQuery(f)
  useEffect(() => { if (q !== route.query) go(to('collection', '', q), true) }, [q])
  // Back and forward change the address, so the filters follow it.
  useEffect(() => { if (route.query !== q) setF(fromQuery(route.query)) }, [route.query])
  const set = (p: Partial<Filters>) => setF(x => ({ ...x, ...p }))
  const active: [string, Partial<Filters>][] = [
    ...(f.q.trim() ? [[`“${f.q.trim()}”`, { q: '' }]] : []), ...(f.family ? [[s(`fam_${f.family}`), { family: '' }]] : []), ...(f.house ? [[f.house, { house: '' }]] : []), ...(f.format ? [[s(`fmt_${f.format}`), { format: '' }]] : []),
    ...(f.max !== null ? [[`${s('f_budget')} ${money(f.max, currency)}`, { max: null }]] : []), ...(f.intensity ? [[s(`int_${f.intensity}`), { intensity: '' }]] : []), ...(f.available ? [[s('f_stock'), { available: false }]] : []),
  ] as [string, Partial<Filters>][]
  const drop = (p: Partial<Filters>) => { set(p); count.current?.focus() }
  return <><Head title={s('col_t')} lead={s('col_b')} />
    <form role="search" aria-label={s('filters')} className="pb-5" onSubmit={e => e.preventDefault()}>
      <div className="flex items-end gap-3 tight:flex-wrap"><Field label={s('search')} className="flex-1"><Input type="search" value={f.q} maxLength={80} onChange={e => set({ q: e.target.value })} /></Field><Button look="plain" className="md:hidden" aria-expanded={more} aria-controls="filters" onClick={() => setMore(!more)}>{s('filters')}{active.length > 0 && <span aria-hidden className="tabular-nums">{active.length}</span>}</Button></div>
      <div id="filters" className={cn('grid-cols-2 tight:grid-cols-1 items-end gap-x-3 gap-y-4 pt-4 md:grid md:grid-cols-3 lg:grid-cols-6', more ? 'grid' : 'hidden')}>
      <Field label={s('f_family')}><Select value={f.family} onChange={e => set({ family: e.target.value as Filters['family'] })}><option value="">{s('any')}</option>{have.families.map(x => <option key={x} value={x}>{s(`fam_${x}`)}</option>)}</Select></Field>
      <Field label={s('f_house')}><Select value={f.house} onChange={e => set({ house: e.target.value })}><option value="">{s('any')}</option>{have.houses.map(x => <option key={x}>{x}</option>)}</Select></Field>
      <Field label={s('f_format')}><Select value={f.format} onChange={e => set({ format: e.target.value as Filters['format'] })}><option value="">{s('any')}</option>{have.formats.map(x => <option key={x} value={x}>{s(`fmt_${x}`)}</option>)}</Select></Field>
      <Field label={s('intensity')}><Select value={f.intensity} onChange={e => set({ intensity: e.target.value as Filters['intensity'] })}><option value="">{s('any')}</option>{(['soft', 'medium', 'strong'] as const).map(x => <option key={x} value={x}>{s(`int_${x}`)}</option>)}</Select></Field>
      <Field label={s('f_budget')}><Select value={f.max ?? ''} onChange={e => set({ max: e.target.value ? Number(e.target.value) : null })}><option value="">{s('any')}</option>{[...new Set([...budgets[market], ...(f.max === null ? [] : [f.max])])].sort((a, b) => a - b).map(x => <option key={x} value={x}>{money(x, currency)}</option>)}</Select></Field>
      <Check label={s('f_stock')} checked={f.available} onChange={e => set({ available: e.target.checked })} /></div>
    </form>
    <div className="flex flex-wrap items-center gap-3 pb-6"><p ref={count} tabIndex={-1} role="status" className="font-bold">{s('results', { n: found.length })}</p>{active.length > 0 && found.length > 0 && active.map(([name, p]) => <Button key={name} look="plain" size="sm" className="min-h-11" aria-label={s('drop', { x: name })} onClick={() => drop(p)}>{name} <span aria-hidden>×</span></Button>)}<StorePick className="ml-auto" /></div>
    {found.length ? <div className="grid gap-x-6 gap-y-12 sm:grid-cols-2 lg:grid-cols-3">{(all ? found : found.slice(0, 3)).map((x, i) => <ScentTile key={x.slug} scent={x} eager={i < 3} />)}</div> : <section className="grid justify-items-start gap-4 border-t border-line py-12"><h2 className="font-display text-4xl text-wine">{s('none_t')}</h2>{active.length > 0 && <><p>{s('none_b')}</p><div className="flex flex-wrap gap-2">{active.map(([name, p]) => <Button key={name} look="plain" aria-label={s('drop', { x: name })} onClick={() => drop(p)}>{name} <span aria-hidden>×</span></Button>)}</div><Button onClick={() => drop(noFilters)}>{s('clear')}</Button></>}</section>}
    <CompareBar />
  </>
}
