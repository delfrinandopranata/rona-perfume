import { money } from '../../lib/format.ts'
import { Link } from '../../lib/router.tsx'
import { Button, Notice } from '../../ui/index.tsx'
import { useShop } from '../context.tsx'
import { s } from '../lang.ts'
import { maxQty, stale } from '../lib/basket.ts'
import { findItem } from '../lib/catalogue.ts'
import { Head, Stock, StorePick, kindName } from '../parts.tsx'

export function Bag() {
  const { bags, market, scents, store, currency, setQty, to, cat, sets, setSets } = useShop(), lines = bags[market], bad = stale(scents, lines, store), other = market === 'ID' ? 'MY' : 'ID'
  const sum = lines.reduce((a, l) => a + (findItem(scents, l.sku)?.price ?? 0) * l.qty, 0), step = 'grid size-11 place-items-center rounded-md border border-edge bg-surface text-xl disabled:opacity-50'
  return <><Head title={s('bag_t')}>{bags[other].length > 0 && <p className="text-sm text-soft">{s('bag_other', { x: s(other) })}</p>}<StorePick /></Head>
    {!lines.length ? <div className="grid justify-items-start gap-4"><p className="text-lg">{s('bag_empty')}</p><Button asChild><Link href={to('sets')}>{s('home_cta')}</Link></Button></div> : <div className="grid max-w-3xl gap-6">
      <ul>{lines.map(l => { const i = findItem(scents, l.sku), name = i ? `${i.name}, ${kindName(i)}` : s('gone'); return <li key={l.sku} className="grid gap-3 border-t border-line py-5 sm:grid-cols-[1fr_auto_8rem] sm:items-center"><div className="grid justify-items-start gap-1">{i ? <><Link href={to('scent', i.slug)} className="font-display text-3xl leading-none text-wine underline-offset-4 hover:underline">{i.name}</Link><span className="text-sm">{i.house}, {kindName(i)}</span><Stock item={i} /></> : <b>{s('gone')}</b>}</div>
        <div className="flex items-center gap-2" role="group" aria-label={s('qty', { x: name })}>{i && <><button type="button" className={step} aria-label={s('less', { x: name })} disabled={l.qty <= 1} onClick={() => setQty(l.sku, l.qty - 1)}>−</button><output className="w-8 text-center font-bold tabular-nums">{l.qty}</output><button type="button" className={step} aria-label={s('more', { x: name })} disabled={l.qty >= maxQty} onClick={() => setQty(l.sku, l.qty + 1)}>+</button></>}<Button look="quiet" aria-label={`${s('remove')}: ${name}`} onClick={() => { setQty(l.sku, 0); document.getElementById('main')?.focus() }}>{s('remove')}</Button></div>
        <b className="tabular-nums sm:text-right">{i ? money(i.price * l.qty, currency) : ''}</b></li> })}</ul>
      {sets.length > 0 && <section className="grid gap-2 bg-wash p-4"><h2 className="font-bold">{s('packed')}</h2><ul className="grid gap-1">{sets.map((x, n) => { const name = x.map(k => findItem(scents, k)?.name ?? '').join(', '); return <li key={n} className="flex flex-wrap items-center justify-between gap-x-4"><span>{name}</span><Button look="quiet" aria-label={`${s('unpack')}: ${name}`} onClick={() => setSets(sets.filter((_, i) => i !== n))}>{s('unpack')}</Button></li> })}</ul></section>}
      <div className="grid gap-3 border-t-2 border-wine pt-4"><p className="flex justify-between text-xl"><span>{s('subtotal')}</span><b className="tabular-nums" aria-live="polite">{money(sum, currency)}</b></p><p className="text-sm text-soft">{s('bag_note')}</p>
        {bad.length > 0 && <Notice tone="warn">{s('fix_bag')}</Notice>}{!cat.checkout && <Notice tone="warn">{s('e_CHECKOUT_PAUSED')}</Notice>}
        {bad.length || !cat.checkout ? <Button disabled className="justify-self-start">{s('checkout')}</Button> : <Button asChild className="justify-self-start"><Link href={to('checkout')}>{s('checkout')}</Link></Button>}</div>
    </div>}
  </>
}
