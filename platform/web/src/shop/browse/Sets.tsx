import { useEffect, useState } from 'react'
import { Link } from '../../lib/router.tsx'
import { money } from '../../lib/format.ts'
import { Button } from '../../ui/index.tsx'
import { useShop } from '../context.tsx'
import { s } from '../lang.ts'
import { isSet, level } from '../lib/catalogue.ts'
import { sameSet } from '../lib/near.ts'
import { AddButton, SameSet, Stock, StorePick, kindName, sub, title, useVials } from '../parts.tsx'
import { Band, Bottle, Thumb, fieldOf, onField } from '../stage.tsx'

export function Sets() {
  const { scents, route, currency, store, cat, bags, market, setQty, say, to, draft } = useShop()
  const sets = scents.filter(isSet), vials = scents.flatMap(x => x.items.filter(i => i.kind === 'vial')), of = (id: string) => vials.find(v => v.id === id)!, scentOf = (id: string) => scents.find(x => x.slug === of(id).slug)!, shown = sets.find(x => x.own)
  // The choice waits while the customer reads about a scent and comes back.
  const [picked, setPicked] = useState<string[]>(() => (draft.current.picked ?? []).filter((id: string) => of(id))); useEffect(() => { draft.current.picked = picked }, [picked])
  const add = useVials(), addAll = () => { add(picked.map(of)); setPicked([]) }, same = sameSet(scents, picked, store)
  return <><Band field="mixed" name={s('sets_t')} lead={s('sets_b')} art={shown && <Bottle scent={shown} eager sizes="40vw" className="mx-auto w-[min(38vw,18rem)] lg:w-[min(26vw,20rem)]" />}>
      {sets.map(x => <article key={x.slug} className="grid w-full max-w-md gap-4 border-t border-current/30 pt-5"><h2 className="font-display text-4xl text-(--word)">{x.name}</h2><p>{x.copy[route.lang]!.story}</p><p className="flex flex-wrap items-baseline justify-between gap-x-3"><span>{kindName(x.items[0]!)}</span><b className="text-2xl tabular-nums">{money(x.items[0]!.price, currency)}</b></p><Stock item={x.items[0]!} /><AddButton item={x.items[0]!} className={`${onField} min-h-13 text-base`} /></article>)}<StorePick /></Band>
    <div className="grid items-start gap-x-16 gap-y-14 pt-14 lg:grid-cols-[minmax(0,1fr)_minmax(0,22rem)] lg:pt-20">
      {vials.length > 0 && <section className="grid min-w-0 gap-6"><h2 className={`${title} text-wine`}>{s('sets_own')}</h2><p className="max-w-[52ch] text-lg">{s('sets_own_b')}</p>
        <ol className="grid grid-cols-3 gap-2 tight:grid-cols-1 sm:gap-4">{[0, 1, 2].map(n => { const v = picked[n] ? of(picked[n]!) : null, x = v && scentOf(v.id); return <li key={n} data-field={x ? fieldOf(x) : 'paper'} className={`grid content-between justify-items-center gap-3 p-3 text-(--on) transition-colors duration-500 ease-pour sm:p-4 ${x ? 'bg-(--field)' : 'border border-dashed border-edge'}`}><span className="justify-self-start text-sm">{s('slot', { n: n + 1 })}</span>
          <span className="relative h-40 w-full tight:h-20 sm:h-56">{x && <Bottle scent={x} kind="vial" quiet eager sizes="80px" className="absolute inset-y-0 left-1/2 -translate-x-1/2 animate-[set-down_.7s_var(--ease-pour)]" />}</span><span className="font-bold">{v?.name ?? s('slot_empty')}</span>{v ? <button type="button" className="min-h-11 min-w-11 text-sm font-bold underline underline-offset-4" aria-label={s('put_out', { x: v.name })} onClick={() => setPicked(p => p.filter((_, i) => i !== n))}>{s('remove')}</button> : <span className="min-h-11" />}</li> })}</ol>
        <ul>{vials.map(v => <li key={v.id} className="grid grid-cols-[4rem_minmax(0,1fr)_auto] tight:grid-cols-[56px_minmax(0,1fr)] tight:*:col-start-2 tight:*:first:col-start-1 items-center gap-x-4 gap-y-2 border-t border-line py-3 sm:grid-cols-[4rem_minmax(0,1fr)_auto_9.5rem] not-tight:*:last:col-start-3 sm:*:last:col-start-auto"><Thumb scent={scentOf(v.id)} kind="vial" className="max-sm:row-span-2 max-sm:self-start" /><span className="min-w-0 max-sm:row-span-2 max-sm:self-start"><Link href={to('scent', v.slug)} className="-mx-2 inline-flex min-h-11 items-center px-2 font-bold underline decoration-edge underline-offset-4 hover:decoration-current">{v.name}</Link>, {kindName(v)} <span className="block text-sm text-soft">{v.copy[route.lang]!.opening}, {v.copy[route.lang]!.heart}</span></span><span className="font-bold tabular-nums not-tight:text-right">{money(v.price, currency)}</span><Button look="plain" disabled={picked.length >= 3 || level(v, store) === 'none'} onClick={() => setPicked(p => [...p, v.id])}>{s('put', { x: v.name })}</Button></li>)}</ul>
        <div className="flex flex-wrap items-center justify-between gap-4 border-t border-line pt-5"><p role="status" className="text-lg font-bold tabular-nums">{s('sets_total', { n: picked.length, x: money(picked.reduce((a, id) => a + of(id).price, 0), currency) })}</p><Button className="min-h-13 px-6 text-base" disabled={!picked.length || !cat.checkout} look={same ? 'plain' : 'primary'} onClick={addAll}>{s(picked.length === 3 ? 'sets_add3' : 'sets_add')}</Button></div>
        {same && <SameSet kit={same.kit} sum={same.sum} names={picked.map(k => of(k).name).join(', ')} onTake={() => { setQty(same.kit.id, (bags[market].find(l => l.sku === same.kit.id)?.qty ?? 0) + 1); say(s('added', { x: same.kit.name }), 'bag'); setPicked([]) }} />}
      </section>}
      <section className="grid gap-4 bg-wash p-5 sm:p-6"><h2 className={sub}>{s('credit_t')}</h2><ol className="grid list-decimal gap-3 pl-5 marker:font-bold"><li>{s('credit_1')}</li><li>{s('credit_2')}</li><li>{s('credit_3')}</li></ol><p className="text-sm text-soft">{s('credit_4')}</p></section>
    </div>
  </>
}
