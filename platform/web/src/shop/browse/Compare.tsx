import type { CSSProperties, ReactNode } from 'react'
import { money, num } from '../../lib/format.ts'
import { Link, go } from '../../lib/router.tsx'
import { Button, Notice, cn } from '../../ui/index.tsx'
import { useShop } from '../context.tsx'
import { isKey, s } from '../lang.ts'
import { isSet } from '../lib/catalogue.ts'
import { shared, sharing } from '../lib/route.ts'
import { strength } from '../lib/search.ts'
import type { Scent } from '../lib/types.ts'
import { Thumb } from '../stage.tsx'
import { Poster, Steps } from '../tile.tsx'
import { AddButton, Head, PerMl, Stock, kindName, send, sub } from '../parts.tsx'

const Meter = ({ n }: { n: number }) => <span aria-hidden className="mt-1 flex gap-1">{[1, 2, 3, 4, 5].map(i => <span key={i} className={cn('h-2 flex-1 rounded-full', i <= n ? 'bg-wine' : 'bg-line')} />)}</span>
/** One row for each question, so the same answer sits at the same height for every scent. */
export function Compare() {
  const { scents, list, toggle, route, currency, to, say } = useShop(), asked = shared(route.query), sent = scents.filter(x => !isSet(x) && asked.includes(x.slug)), theirs = sent.length > 0, smelled = theirs && new URLSearchParams(route.query).get('at') === 'store', l = route.lang
  // A list that somebody sent is shown as it is. It joins the visitor's own only when they say so.
  const rows = theirs ? sent : scents.filter(x => list.includes(x.slug)), rest = theirs ? [] : scents.filter(x => !isSet(x) && !list.includes(x.slug)), fresh = sent.filter(x => !list.includes(x.slug)), gone = asked.length - sent.length
  const share = () => { const url = location.origin + to('compare', '', sharing(rows.map(x => x.slug))); return send({ title: rows.map(x => x.name).join(', '), url }, url, () => say(s('share_done')), () => say(s('share_fail'))) }
  const keep = () => { for (const x of fresh) toggle(x.slug); go(to('compare'), true); say(s('cmp_kept')); document.getElementById('main')?.focus({ preventScroll: true }) }
  const facts: [string, (x: Scent) => ReactNode][] = [
    [s('opening'), x => x.copy[l]!.opening], [s('heart'), x => x.copy[l]!.heart], [s('drydown'), x => x.copy[l]!.drydown],
    [s('f_family'), x => s(`fam_${x.family}`)], [s('intensity'), x => <>{s(`int_${strength(x.intensity)}`)}<Meter n={x.intensity} /></>], [s('occasion'), x => { const k = 'occ_' + x.occasion; return isKey(k) ? s(k) : '–' }],
    ...(rows.some(x => x.rated) ? [[s('reviews'), x => (x.rated ? s('reviews_sum', { x: num(x.rated.average), n: x.rated.n }) : s('unrated'))] as [string, (x: Scent) => ReactNode]] : []),
    [s('cmp_try'), x => { const v = x.items.find(i => i.kind === 'vial'); return v ? s('yes_vial', { x: money(v.price, currency) }) : s('no_vial') }],
    [s('cmp_sizes'), x => <ul className="grid gap-3">{x.items.map(i => <li key={i.id}>{kindName(i)}<b className="block text-lg leading-tight tabular-nums">{money(i.price, currency)}</b><PerMl item={i} /></li>)}</ul>],
    [s('store'), x => <Stock item={x.items[0]!} />],
  ]
  const row = 'grid grid-cols-[repeat(var(--n),minmax(9.5rem,1fr))] gap-x-4 lg:grid-cols-[9rem_repeat(var(--n),minmax(12rem,22rem))] lg:gap-x-6', head = 'sticky left-0 col-span-full justify-self-start pt-3 text-sm text-soft lg:static lg:col-span-1 lg:py-3'
  return <><Head title={s(smelled ? 'cmp_store' : theirs ? 'cmp_got' : 'cmp_t')} lead={theirs ? s(smelled ? 'cmp_store_b' : 'cmp_got_b') : rows.length < 2 ? s('cmp_empty') : undefined}>
      {gone > 0 && <Notice>{theirs ? s('cmp_some', { n: gone }) : s('cmp_none')}</Notice>}
      {theirs ? <div className="flex flex-wrap items-center gap-2">{fresh.length > 0 && <Button onClick={keep}>{s('cmp_keep')}</Button>}{list.length > 0 && <Button asChild look="plain"><Link href={to('compare')}>{s('cmp_mine')}</Link></Button>}</div>
        : rows.length > 0 && <div className="flex flex-wrap items-center gap-2"><Button look="plain" onClick={share}>{s('cmp_share')}</Button>{rows.length < 4 && <Button asChild look="plain"><Link href={to('visit', '', sharing(rows.map(x => x.slug)))}>{s(rows.length > 1 ? 'vi_sm_these' : 'vi_sm_go')}</Link></Button>}</div>}</Head>
    {/* Two scents leave room beside them on a wide screen, so the next one is picked there. */}
    <div className={cn(rows.length === 2 && !theirs && 'xl:grid xl:grid-cols-[minmax(0,1fr)_18rem] xl:items-start xl:gap-12')}>{rows.length > 0 && <div className="-mx-4 overflow-x-auto px-4 sm:-mx-8 sm:px-8 xl:mx-0 xl:px-0"><div role="table" aria-label={s('cmp_t')} className="min-w-max lg:min-w-0" style={{ '--n': rows.length } as CSSProperties}>
      <div role="row" className={row}><span role="columnheader" className="sr-only lg:not-sr-only"><span className="sr-only">{s('details')}</span></span>{rows.map(x => <div key={x.slug} role="columnheader" className="grid content-start gap-2 pb-4"><Poster scent={x} heading="h2" eager className="aspect-[4/5]" /><span className="text-sm">{x.house}</span>{theirs ? <Button look="plain" className="justify-self-start" aria-pressed={list.includes(x.slug)} aria-label={`${s(list.includes(x.slug) ? 'shortlist_on' : 'save')}: ${x.name}`} onClick={() => toggle(x.slug)}>{s(list.includes(x.slug) ? 'shortlist_on' : 'save')}</Button> : <Button look="quiet" className="min-w-11 justify-self-start px-0" aria-label={`${s('remove')}: ${x.name}`} onClick={() => { toggle(x.slug); document.getElementById('main')?.focus({ preventScroll: true }) }}>{s('remove')}</Button>}</div>)}</div>
      {facts.map(([name, tell]) => <div key={name} role="row" className={cn(row, 'border-t border-line')}><span role="rowheader" className={head}>{name}</span>{rows.map(x => <div key={x.slug} role="cell" className="min-w-0 pt-1 pb-3 font-bold break-words lg:py-3">{tell(x)}</div>)}</div>)}
      <div role="row" className={cn(row, 'border-t border-line pt-4')}><span role="rowheader" className="sr-only lg:not-sr-only"><span className="sr-only">{s('add')}</span></span>{rows.map(x => <div key={x.slug} role="cell"><AddButton item={x.items[0]!} className="w-full px-2" /></div>)}</div>
    </div></div>}
    {rest.length > 0 && <section className={cn('grid gap-4', rows.length === 2 ? 'max-xl:pt-10' : rows.length && 'pt-10')}><h2 className={sub}>{s('cmp_add')}</h2><Steps of="compare" rows={rest} className={cn('grid gap-2 min-[23rem]:grid-cols-2 sm:grid-cols-3 lg:grid-cols-5', rows.length === 2 && 'xl:grid-cols-1')}>{x => <Button key={x.slug} look="plain" className="justify-start gap-3 p-0 pr-3 text-base" onClick={() => toggle(x.slug)}><Thumb scent={x} className="w-20 shrink-0" /><span className="mr-auto text-left">{x.name}</span><span aria-hidden className="text-xl">+</span></Button>}</Steps></section>}</div>
  </>
}
