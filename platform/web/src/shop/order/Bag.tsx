import { useEffect } from 'react'
import { money } from '../../lib/format.ts'
import { Link } from '../../lib/router.tsx'
import { Button, Notice } from '../../ui/index.tsx'
import { useShop } from '../context.tsx'
import { s } from '../lang.ts'
import { cheaper, maxQty, packed, shift, stale, unpacked } from '../lib/basket.ts'
import { findItem, isSet } from '../lib/catalogue.ts'
import { addLow } from '../lib/device.ts'
import { sameSet } from '../lib/near.ts'
import { Elsewhere, Head, Instead, SameSet, Stock, StorePick, kindName, send, sub, useTake } from '../parts.tsx'
import type { Line } from '../lib/types.ts'
import { Band, Bottle, Thumb, onField, onFieldPlain } from '../stage.tsx'

export function Bag() {
  const { route } = useShop(), sent = unpacked(route.query)
  return sent.length ? <Sent lines={sent} /> : <Mine />
}
/** A bag that somebody sent, as it is. It joins the visitor's own only when they say so. */
function Sent({ lines: asked }: { lines: Line[] }) {
  const { bags, market, scents, currency, to } = useShop(), take = useTake(), mine = bags[market], lines = asked.filter(l => findItem(scents, l.sku)), gone = asked.length - lines.length, sum = lines.reduce((a, l) => a + findItem(scents, l.sku)!.price * l.qty, 0)
  return <><Head title={s('sb_t')} lead={s(lines.length ? 'sb_b' : 'sb_none')}>{gone > 0 && lines.length > 0 && <Notice>{s('sb_some', { n: gone })}</Notice>}{lines.length > 0 && <StorePick />}</Head>
    <div className="grid max-w-3xl gap-6">{lines.length > 0 && <><ul aria-label={s('sb_t')}>{lines.map(l => { const i = findItem(scents, l.sku)!, x = scents.find(y => y.slug === i.slug)!; return <li key={l.sku} className="grid grid-cols-[4.5rem_minmax(0,1fr)] items-center gap-x-4 gap-y-1 border-t border-line py-4 sm:grid-cols-[6rem_minmax(0,1fr)_auto]"><Thumb scent={x} kind={i.kind} className="max-sm:row-span-2" />
        <div className="grid justify-items-start gap-1"><Link href={to('scent', i.slug)} className="inline-flex min-h-11 min-w-11 items-center font-display text-2xl leading-none text-wine underline-offset-4 hover:underline">{i.name}</Link><p className="text-sm text-soft">{l.qty} × {kindName(i)}</p><Stock item={i} /></div><b className="tabular-nums sm:text-right">{money(i.price * l.qty, currency)}</b></li> })}</ul>
      <p className="flex flex-wrap justify-between gap-x-3 border-t border-line pt-4 text-xl"><span>{s('subtotal')}</span><b className="tabular-nums">{money(sum, currency)}</b></p></>}
      <div className="flex flex-wrap gap-3">{lines.length > 0 && <Button className="min-h-13 text-base" onClick={() => take(lines)}>{s('sb_keep')}</Button>}{(mine.length > 0 || !lines.length) && <Button asChild look="plain" className="min-h-13 text-base"><Link href={to('bag')}>{s('sb_mine')}</Link></Button>}</div></div></>
}
/** The line leaves its place, so the page takes the focus. */
const settle = () => document.getElementById('main')?.focus({ preventScroll: true })
/** What the customer took out of the bag to buy another time. */
function Later() {
  const { later, was, split, bags, market, scents, currency, to, say } = useShop(), mine = bags[market], have = (sku: string) => mine.find(l => l.sku === sku)?.qty ?? 0, low = Object.fromEntries(cheaper(scents, later, was).map(x => [x.item.id, x.item.price])), told = JSON.stringify(low)
  useEffect(() => { addLow(localStorage, low) }, [told])
  if (!later.length) return null
  const back = (l: Line, name: string) => { const next = shift(later, mine, l.sku), was = have(l.sku); if (!next) return say(s('la_full')); split(l.sku, next.to, 0); settle(); say(s('added', { x: name }), { label: s('undo'), run: () => split(l.sku, was, l.qty) }) }
  return <section aria-labelledby="later" className="mt-12 grid gap-4 lg:mr-[25.5rem] border-t border-line pt-6"><h2 id="later" className={sub}>{s('la_t')}</h2><p className="text-sm text-soft">{s('la_b')}</p>
    <ul>{later.map(l => { const i = findItem(scents, l.sku), x = i && scents.find(y => y.slug === i.slug), name = i ? `${i.name}, ${kindName(i)}` : s('gone'), change = i && was[l.sku] ? i.price - was[l.sku]! : 0; return <li key={l.sku} className="grid grid-cols-[4.5rem_minmax(0,1fr)] items-center gap-x-4 gap-y-1 border-t border-line py-4 sm:grid-cols-[6rem_minmax(0,1fr)_auto]">{x ? <Thumb scent={x} kind={i.kind} className="self-start max-sm:row-span-2" /> : <span className="max-sm:row-span-2" />}
      <div className="grid justify-items-start gap-1">{i ? <><Link href={to('scent', i.slug)} className="inline-flex min-h-11 min-w-11 items-center font-display text-2xl leading-none text-wine underline-offset-4 hover:underline">{i.name}</Link><p className="text-sm text-soft">{l.qty} × {kindName(i)}, <span className="tabular-nums">{money(i.price, currency)}</span></p>{change !== 0 && <p className={change < 0 ? 'text-sm font-bold text-good' : 'text-sm'}>{s(change < 0 ? 'la_less' : 'la_plus', { x: money(Math.abs(change), currency) })}</p>}<Stock item={i} /></> : <b>{s('gone')}</b>}</div>
      <div className="flex flex-wrap gap-2">{i && <Button look="plain" aria-label={`${s('la_back')}: ${name}`} onClick={() => back(l, name)}>{s('la_back')}</Button>}<Button look="quiet" aria-label={`${s('remove')}: ${name}`} onClick={() => { const n = have(l.sku); split(l.sku, n, 0); settle(); say(s('removed', { x: name }), { label: s('undo'), run: () => split(l.sku, n, l.qty) }) }}>{s('remove')}</Button></div></li> })}</ul></section>
}
function Mine() {
  const { later, split, bags, market, scents, store, currency, setQty, to, cat, sets, setSets, say } = useShop(), lines = bags[market], bad = stale(scents, lines, store), other = market === 'ID' ? 'MY' : 'ID'
  const sum = lines.reduce((a, l) => a + (findItem(scents, l.sku)?.price ?? 0) * l.qty, 0), step = 'grid size-11 place-items-center rounded-md border border-edge bg-surface text-xl aria-disabled:opacity-50'
  const vials = lines.filter(l => findItem(scents, l.sku)?.kind === 'vial'), same = sameSet(scents, vials.map(l => l.sku), store), held = (id: string) => lines.find(l => l.sku === id)?.qty ?? 0
  const swap = () => { const kit = same!.kit; for (const l of vials) setQty(l.sku, l.qty - 1); setQty(kit.id, held(kit.id) + 1); say(s('added', { x: kit.name }), { label: s('undo'), run: () => { for (const l of vials) setQty(l.sku, l.qty); setQty(kit.id, held(kit.id)) } }) }
  const pass = () => { const url = location.origin + to('bag', '', packed(lines.filter(l => findItem(scents, l.sku)))); return send({ title: s('sb_title'), url }, url, () => say(s('share_done')), () => say(s('sb_fail'))) }
  const put = (l: Line, name: string) => { const next = shift(lines, later, l.sku), was = later.find(x => x.sku === l.sku)?.qty ?? 0; if (!next) return say(s('la_full')); split(l.sku, 0, next.to, findItem(scents, l.sku)?.price); settle(); say(s('la_done', { x: name }), { label: s('undo'), run: () => split(l.sku, l.qty, was) }) }
  if (!lines.length) return <EmptyBag />
  return <><Head title={s('bag_t')}>{bags[other].length > 0 && <p className="text-sm text-soft">{s('bag_other', { x: s(other) })}</p>}<StorePick /></Head>
    <div className="grid items-start gap-x-14 gap-y-8 lg:grid-cols-[minmax(0,1fr)_22rem]"><div className="grid gap-6">
      <ul>{lines.map(l => { const i = findItem(scents, l.sku), name = i ? `${i.name}, ${kindName(i)}` : s('gone'); const x = i && scents.find(y => y.slug === i.slug); return <li key={l.sku} className="grid grid-cols-[6rem_minmax(0,1fr)] tight:grid-cols-[72px_minmax(0,1fr)] gap-x-4 gap-y-3 border-t border-line py-5 *:col-start-2 max-sm:min-[23rem]:grid-cols-[6rem_minmax(0,1fr)_auto] sm:grid-cols-[8rem_minmax(0,1fr)_auto_8rem] sm:items-center sm:*:col-start-auto">{x ? <Thumb scent={x} kind={i.kind} className="col-start-1! row-span-3 self-start sm:row-span-1" /> : <span className="max-sm:hidden" />}<div className="grid justify-items-start gap-1">{i ? <><Link href={to('scent', i.slug)} className="inline-flex min-h-11 items-center font-display text-4xl leading-none text-wine underline-offset-4 hover:underline">{i.name}</Link><span className="text-sm">{i.house}, {kindName(i)}</span><Stock item={i} />{bad.includes(l.sku) && <Instead line={l} quiet />}</> : <b>{s('gone')}</b>}</div>
        <div className="flex flex-wrap items-center gap-2 max-sm:min-[23rem]:col-span-2" role="group" aria-label={s('qty', { x: name })}>{i && <><button type="button" className={step} aria-label={s('less', { x: name })} aria-disabled={l.qty <= 1 || undefined} onClick={() => { if (l.qty > 1) setQty(l.sku, l.qty - 1) }}>−</button><output className="w-8 text-center font-bold tabular-nums">{l.qty}</output><button type="button" className={step} aria-label={s('more', { x: name })} aria-disabled={l.qty >= maxQty || undefined} onClick={() => { if (l.qty < maxQty) setQty(l.sku, l.qty + 1) }}>+</button></>}<Button look="quiet" aria-label={`${s('remove')}: ${name}`} onClick={() => { setQty(l.sku, 0); say(s('removed', { x: name }), { label: s('undo'), run: () => setQty(l.sku, l.qty) }) }}>{s('remove')}</Button>{i && <Button look="quiet" aria-label={`${s('la_put')}: ${name}`} onClick={() => put(l, name)}>{s('la_put')}</Button>}</div>
        <b className="tabular-nums max-sm:min-[23rem]:col-start-3! max-sm:min-[23rem]:row-start-1 max-sm:min-[23rem]:pt-2 sm:text-right">{i ? money(i.price * l.qty, currency) : ''}</b></li> })}</ul>
      {same && held(same.kit.id) < maxQty && <SameSet {...same} names={vials.map(l => findItem(scents, l.sku)!.name).join(', ')} onTake={swap} />}
      {sets.length > 0 && <section className="grid gap-2 bg-wash p-4"><h2 className="font-bold">{s('packed')}</h2><ul className="grid gap-1">{sets.map((x, n) => { const name = x.map(k => findItem(scents, k)?.name ?? '').join(', '); return <li key={n} className="flex flex-wrap items-center justify-between gap-x-4"><span>{name}</span><Button look="quiet" aria-label={`${s('unpack')}: ${name}`} onClick={() => setSets(sets.filter((_, i) => i !== n))}>{s('unpack')}</Button></li> })}</ul></section>}</div>
      <div className="grid gap-4 bg-wash p-5 sm:p-6 lg:sticky lg:top-4"><p className="flex flex-wrap justify-between gap-x-3 text-xl"><span>{s('subtotal')}</span><b className="tabular-nums" aria-live="polite">{money(sum, currency)}</b></p><p className="text-sm text-soft">{s('bag_note')}</p>
        {bad.length > 0 && <Notice tone="warn">{s('fix_bag')}</Notice>}<Elsewhere skus={lines.map(l => l.sku)} />{!cat.checkout && <Notice tone="warn">{s('e_CHECKOUT_PAUSED')}</Notice>}
        {bad.length || !cat.checkout ? <Button disabled className="min-h-13 text-base">{s('checkout')}</Button> : <Button asChild className="min-h-13 text-base"><Link href={to('checkout')}>{s('checkout')}</Link></Button>}{lines.some(l => findItem(scents, l.sku)) && <Button look="quiet" className="min-h-11 justify-self-start px-0" onClick={pass}>{s('sb_send')}</Button>}</div>
    </div><Later />
  </>
}
/** Nothing chosen yet, at the bag and at checkout alike: the easiest first purchase, then a way in by scent. */
export function EmptyBag() {
  const { scents, to, keys, bags, market } = useShop(), other = market === 'ID' ? 'MY' : 'ID', set = scents.find(x => x.own && isSet(x))
  return <><Band field="mixed" name={s('bag_t')} lead={s('bag_empty')} art={set && <Bottle scent={set} quiet eager sizes="40vw" className="mx-auto w-[min(36vw,15rem)]" />}>
      <div className="flex flex-wrap gap-3"><Button asChild className={onField}><Link href={to('sets')}>{s('home_cta')}</Link></Button><Button asChild look="plain" className={onFieldPlain}><Link href={to('collection')}>{s('see_collection')}</Link></Button></div>
      {bags[other].length > 0 && <p>{s('bag_other', { x: s(other) })}</p>}{keys.length > 0 && <Link href={to('order')} className="inline-flex min-h-11 items-center font-bold underline underline-offset-4">{s('or_t')}</Link>}</Band><Later />
    <nav aria-label={s('home_fam')} className="grid w-full gap-5 pt-12"><p className={sub}>{s('home_fam')}</p><div className="grid grid-cols-3 gap-3 tight:grid-cols-1 sm:gap-6">{scents.filter((x, i, all) => x.own && !isSet(x) && all.findIndex(y => y.own && y.family === x.family) === i).slice(0, 3).map(x => <Link key={x.family} href={to('collection', '', `family=${x.family}`)} className="group grid gap-2 tight:grid-cols-[72px_1fr] tight:items-center"><Thumb scent={x} /><span className="font-display text-3xl leading-none text-wine underline-offset-4 group-hover:underline">{s(`fam_${x.family}`)}</span></Link>)}</div></nav></>
}
