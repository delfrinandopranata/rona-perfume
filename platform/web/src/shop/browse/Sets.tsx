import { useState } from 'react'
import { money } from '../../lib/format.ts'
import { Button } from '../../ui/index.tsx'
import { useShop } from '../context.tsx'
import { s } from '../lang.ts'
import { isSet, level } from '../lib/catalogue.ts'
import { AddButton, Head, Stock, StorePick, Vial, kindName } from '../parts.tsx'

export function Sets() {
  const { scents, route, currency, store, bags, market, setQty, say, cat, sets: mine, setSets } = useShop(), [picked, setPicked] = useState<string[]>([])
  const sets = scents.filter(isSet), vials = scents.flatMap(x => x.items.filter(i => i.kind === 'vial')), of = (id: string) => vials.find(v => v.id === id)!
  const addAll = () => { for (const id of new Set(picked)) setQty(id, (bags[market].find(l => l.sku === id)?.qty ?? 0) + picked.filter(p => p === id).length); if (picked.length === 3) setSets([...mine, picked]); say(s('added', { x: picked.length === 3 ? s('own_set', { x: picked.map(p => of(p).name).join(', ') }) : picked.map(p => of(p).name).join(', ') })); setPicked([]) }
  return <><Head title={s('sets_t')} lead={s('sets_b')}><StorePick /></Head>
    <div className="grid items-start gap-12 lg:grid-cols-2">
      <section className="grid gap-6"><h2 className="font-display text-4xl text-wine">{s('sets_fixed')}</h2>{sets.map(x => <article key={x.slug} className="grid gap-5"><p className="text-lg">{x.copy[route.lang]!.story}</p><Vial scent={x} lang={route.lang} large /><p className="flex items-baseline justify-between"><span>{x.name}, {kindName(x.items[0]!)}</span><b className="text-xl tabular-nums">{money(x.items[0]!.price, currency)}</b></p><Stock item={x.items[0]!} /><AddButton item={x.items[0]!} className="justify-self-start" /></article>)}
        <div className="grid gap-3 border-t border-line pt-5"><h3 className="font-bold">{s('credit_t')}</h3><ol className="grid list-decimal gap-2 pl-5"><li>{s('credit_1')}</li><li>{s('credit_2')}</li><li>{s('credit_3')}</li></ol><p className="text-sm text-soft">{s('credit_4')}</p></div>
      </section>
      {vials.length > 0 && <section className="grid gap-5 bg-wash p-5 sm:p-8"><h2 className="font-display text-4xl text-wine">{s('sets_own')}</h2><p>{s('sets_own_b')}</p>
        <ol className="grid grid-cols-3 gap-2">{[0, 1, 2].map(n => { const v = picked[n] ? of(picked[n]!) : null; return <li key={n} className={`grid min-h-24 content-between gap-2 rounded-md border p-3 ${v ? 'border-wine bg-surface' : 'border-dashed border-edge'}`}><span className="text-xs text-soft">{s('slot', { n: n + 1 })}</span><span className="font-bold">{v?.name ?? s('slot_empty')}</span>{v && <button type="button" className="min-h-11 text-left text-sm font-bold text-wine underline underline-offset-4" aria-label={s('put_out', { x: v.name })} onClick={() => setPicked(p => p.filter((_, i) => i !== n))}>{s('remove')}</button>}</li> })}</ol>
        <ul className="grid gap-2">{vials.map(v => <li key={v.id} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 sm:grid-cols-[minmax(0,1fr)_auto_9.5rem]"><span className="min-w-0"><b>{v.name}</b>, {kindName(v)} <span className="block text-sm text-soft">{v.copy[route.lang]!.opening}, {v.copy[route.lang]!.heart}</span></span><span className="tabular-nums">{money(v.price, currency)}</span><Button look="plain" className="col-span-2 sm:col-span-1" disabled={picked.length >= 3 || level(v, store) === 'none'} onClick={() => setPicked(p => [...p, v.id])}>{s('put', { x: v.name })}</Button></li>)}</ul>
        <p role="status" className="font-bold tabular-nums">{s('sets_total', { n: picked.length, x: money(picked.reduce((a, id) => a + of(id).price, 0), currency) })}</p><Button className="justify-self-start" disabled={!picked.length || !cat.checkout} onClick={addAll}>{s(picked.length === 3 ? 'sets_add3' : 'sets_add')}</Button>
      </section>}
    </div>
  </>
}
