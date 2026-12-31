import { useEffect, useId, useRef, useState, useSyncExternalStore } from 'react'
import type { ReactNode } from 'react'
import { useLang } from '../lib/lang.ts'
import { date, money, wall } from '../lib/format.ts'
import { openOn } from '../lib/hours.ts'
import { runs } from '../lib/open.ts'
import { Link, go } from '../lib/router.tsx'
import { Badge, Button, cn, Notice } from '../ui/index.tsx'
import { useShop } from './context.tsx'
import { s } from './lang.ts'
import type { Key } from './lang.ts'
import { join, maxQty } from './lib/basket.ts'
import { isSet, level, findItem, seasonsFor } from './lib/catalogue.ts'
import { perMl, zone } from './lib/money.ts'
import { strength } from './lib/search.ts'
import type { Family, Item, Lang, Line, Scent, Store } from './lib/types.ts'

// The liquid darkens from opening to dry-down. Every band also carries its name in text.
export const liquid: Record<Family, [string, string, string]> = {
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
    <figcaption><dl className="mt-2 grid grid-cols-3 gap-2 tight:grid-cols-1 sm:pl-[8.5%]">{names.map((n, i) => <div key={i} className="min-w-0"><dt className="text-xs text-soft">{set ? s('slot', { n: i + 1 }) : s(heads[i]!)}</dt><dd className={cn('font-bold break-words hyphens-auto', large ? 'text-base sm:text-lg' : 'text-sm')}>{n}</dd></div>)}</dl></figcaption>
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
  return <Button className={className} disabled={level(item, store) === 'none' || have >= 9 || !cat.checkout} aria-label={`${typeof label === 'string' ? label : s('add')}: ${name}`} onClick={() => { setQty(item.id, have + 1); say(s('added', { x: name }), 'bag') }}>{label ?? s('add')}</Button>
}
/** Puts loose vials in the bag. Three of them are packed as the customer's own set. */
export function useVials() {
  const { bags, market, setQty, sets, setSets, say } = useShop()
  return (vials: Item[]) => {
    const names = vials.map(v => v.name).join(', '); for (const id of new Set(vials.map(v => v.id))) setQty(id, (bags[market].find(l => l.sku === id)?.qty ?? 0) + vials.filter(v => v.id === id).length)
    if (vials.length === 3) setSets([...sets, vials.map(v => v.id)]); say(s('added', { x: vials.length === 3 ? s('own_set', { x: names }) : names }), 'bag')
  }
}
/** Nobody should pay more for the same three vials, or miss the credit, because they picked them one by one. */
export function SameSet({ kit, sum, names, onTake }: { kit: Item; sum: number; names: string; onTake: () => void }) {
  const { currency, cat } = useShop(), a = money(kit.price, currency)
  return <div data-same className="flex flex-wrap items-center justify-between gap-x-6 gap-y-4 bg-wash p-5"><div className="grid min-w-0 flex-1 basis-60 gap-1"><b>{s('same_t', { x: names })}</b><p className="text-sm">{s('same_b', { a, b: money(sum, currency) })}</p></div><Button className="min-h-13 text-base" disabled={!cat.checkout} onClick={onTake}>{s('same_go', { x: a })}</Button></div>
}
export function PerMl({ item }: { item: Item }) { const { currency } = useShop(); return <span className="text-sm text-soft tabular-nums">{s('per_ml', { x: money(perMl(item.price, item.ml), currency) })}</span> }
/** With `quiet` the page itself says what the change of store did to the stock. */
export function StorePick({ className, quiet }: { className?: string; quiet?: boolean }) {
  const { cat, store, setStore, storeName } = useShop(), id = useId(), [moved, setMoved] = useState(false)
  if (cat.stores.length < 2) return null
  return <div className={cn('flex items-center gap-2 text-sm', className)}><label htmlFor={id} className="font-bold">{s('store')}</label><select id={id} value={store} onChange={e => { setStore(e.target.value); setMoved(true) }} className="min-h-11 min-w-0 rounded-md border border-edge bg-surface px-3 text-ink">{cat.stores.map(x => <option key={x.id} value={x.id}>{x.name}</option>)}</select>{!quiet && <span role="status" className="sr-only">{moved && s('stock_n', { x: storeName, n: cat.items.filter(i => level(i, store) !== 'none').length, m: cat.items.length })}</span>}</div>
}
/** Offers the store that has everything named, when the chosen one does not. */
export function Elsewhere({ skus }: { skus: string[] }) {
  const { cat, scents, store, setStore } = useShop(), has = (at: string) => skus.every(k => { const i = findItem(scents, k); return i && level(i, at) !== 'none' }), other = !skus.length || has(store) ? undefined : cat.stores.find(x => has(x.id))
  return other ? <Button look="plain" className="justify-self-start" onClick={() => setStore(other.id)}>{s('else_at', { x: other.name })}</Button> : null
}
/** The last order day and the promised day of each approved gift season. At checkout (`by`), only those that can still be kept. */
export function Seasons({ skus, by, title }: { skus?: string[]; by?: string; title?: ReactNode }) {
  const { cat, market, scents } = useShop(), lang = useLang(), all = seasonsFor(cat.seasons, wall(Date.now(), zone[market]).slice(0, 10), skus).filter(x => by === undefined || (x.open && by <= x.promise)); if (!all.length) return null
  return <>{title}<ul className="grid gap-3" data-seasons>{all.map((x, i) => { const k = !skus && x.sku ? findItem(scents, x.sku) : null; return <li key={i} className="grid gap-0.5 border-l-3 border-current/40 pl-3 text-sm"><b className="text-base">{x.event}{k && `. ${k.name}, ${kindName(k)}`}</b><span><span className="font-bold">{s(x.open ? 'se_order' : 'se_shut', { x: date(x.cutoff) })}.</span> {s('se_get', { x: date(x.promise) })}.</span>{x.notes?.[lang] && <span>{x.notes[lang]}</span>}</li> })}</ul></>
}
/** What to do about a line of the bag that this store cannot give: another size of the same scent with its own price, fewer, another store, or without it. Nothing changes until one is pressed, and every choice is priced again. */
export function Instead({ line, withdrawn, quiet }: { line: Line; withdrawn?: boolean; quiet?: boolean }) {
  const { scents, bags, market, store, storeName, currency, setQty, say } = useShop(), i = findItem(scents, line.sku), name = i ? `${i.name}, ${kindName(i)}` : s('gone'), have = (id: string) => bags[market].find(l => l.sku === id)?.qty ?? 0
  const sizes = i ? scents.find(x => x.slug === i.slug)!.items.filter(x => x.id !== i.id && level(x, store) !== 'none' && have(x.id) + line.qty <= maxQty) : []
  // The pressed button goes away with the fault, so the summary or the page takes the focus.
  const done = () => (document.getElementById('sum') ?? document.getElementById('main'))?.focus()
  const act = <div className="flex flex-wrap gap-2">{sizes.map(x => <Button key={x.id} look="plain" onClick={() => { setQty(line.sku, 0); setQty(x.id, have(x.id) + line.qty); say(s('swapped', { x: name, y: kindName(x) }), 'bag'); done() }}>{s('swap', { x: kindName(x), y: money(x.price * line.qty, currency) })}</Button>)}
    {!quiet && <>{!withdrawn && line.qty > 1 && <Button look="plain" onClick={() => { setQty(line.sku, line.qty - 1); done() }}>{s('fewer', { n: line.qty - 1 })}</Button>}{!withdrawn && <Elsewhere skus={bags[market].map(l => l.sku)} />}<Button look="plain" onClick={() => { setQty(line.sku, 0); done() }}>{s('take_out', { x: name })}</Button></>}</div>
  return quiet ? sizes.length > 0 && act : <Notice tone="bad" title={withdrawn ? s('out_gone', { x: name }) : s('out_t', { x: name, y: storeName })}><div className="grid gap-3"><p>{s('out_b')}</p>{act}</div></Notice>
}
/** Keeps the saved scents and the way to compare them on screen while the visitor is still choosing. */
export function CompareBar() {
  const { list, scents, to } = useShop(), saved = scents.filter(x => list.includes(x.slug)), n = saved.length
  return n ? <div data-buy className="bleed bottom-0 z-[5] mt-10 tall:sticky border-t border-line bg-paper"><div className="mx-auto flex min-h-16 max-w-7xl items-center justify-between gap-4 tight:flex-wrap px-4 py-2 sm:px-8"><p className="min-w-0 text-sm"><b className="block truncate">{saved.map(x => x.name).join(', ')}</b>{n < 2 && s('cmp_more')}</p><Button asChild look={n < 2 ? 'plain' : 'primary'} className="shrink-0"><Link href={to('compare')}>{s('cmp_go', { n })}</Link></Button></div></div> : null
}
/** True from 768 pixels at normal text size. For places where the order on the page changes and not only the looks, so keyboard and screen reader follow what is seen. */
const wide = matchMedia('(min-width: 48rem)')
export const useWide = () => useSyncExternalStore(f => { wide.addEventListener('change', f); return () => wide.removeEventListener('change', f) }, () => wide.matches)
/** Holds a full screen while a page loads, so nothing under it moves when the answer comes. */
export const Wait = () => <p role="status" className="min-h-dvh py-24 text-soft">{s('loading')}</p>
export const title = 'font-display text-5xl leading-[.92] tracking-tight break-words sm:text-7xl'
/** Headings inside a page. Three sizes carry the whole shop: `title` for the page, this for its parts, bold text for a label. */
export const sub = 'font-display text-3xl leading-none text-wine sm:text-4xl'
export const Section = ({ title: name, children }: { title: ReactNode; children: ReactNode }) => <section className="grid min-w-0 content-start gap-4 border-t border-line pt-6"><h2 className={sub}>{name}</h2>{children}</section>
export const Head = ({ title: name, lead, children }: { title: ReactNode; lead?: ReactNode; children?: ReactNode }) => <header className="grid gap-4 pt-10 pb-8 lg:pt-14 lg:pb-10"><h1 className={cn(title, 'min-w-0 max-w-4xl text-wine')}>{name}</h1>{lead && <p className="max-w-[58ch] text-lg text-soft">{lead}</p>}{children}</header>
/** Puts several products into the visitor's bag, goes there and says so. A number that is there already never shrinks, and one press takes it all back. `missing` counts what is not sold here any more. */
export function useTake() {
  const { bags, market, setQty, to, say, route } = useShop()
  return (lines: Line[], missing = 0) => {
    const mine = bags[market], was = new Map(mine.map(l => [l.sku, l.qty])), next = join(mine, lines); for (const l of next.lines) if (was.get(l.sku) !== l.qty) setQty(l.sku, l.qty)
    go(to('bag'), route.page === 'bag'); document.getElementById('main')?.focus({ preventScroll: true })
    say([next.left ? s('sb_full', { n: next.left }) : s('sb_kept'), missing ? s('again_some', { n: missing }) : ''].filter(Boolean).join(' '), { label: s('undo'), run: () => { for (const l of next.lines) setQty(l.sku, was.get(l.sku) ?? 0) } })
  }
}
/** Hands a calendar file to the device. */
export function saveCalendar(text: string, name: string) { const u = URL.createObjectURL(new Blob([text], { type: 'text/calendar;charset=utf-8' })), a = document.createElement('a'); a.href = u; a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(u), 1000) }
/** The phone's own sheet where there is one, otherwise the clipboard. */
export async function send(what: ShareData, text: string, done: () => void, fail: () => void) {
  if (navigator.share) try { return await navigator.share(what) } catch (e) { if ((e as Error).name === 'AbortError') return }
  navigator.clipboard?.writeText(text).then(done, fail) ?? fail()
}
export function Copy({ text, label }: { text: string; label: string }) {
  const [done, set] = useState(false)
  return <Button look="plain" size="sm" className="min-h-11" aria-label={`${s('copy')}: ${label}`} onClick={() => { navigator.clipboard?.writeText(text).then(() => set(true)).catch(() => {}) }}><span aria-live="polite">{s(done ? 'copied' : 'copy')}</span></Button>
}
/** What is wrong in a form that was sent, in one list above it. Each line leads to its field, as [id, words]. `sent` counts the tries: each one brings the reader here. */
export function Faults({ of, sent, className }: { of: [string, string][]; sent: number; className?: string }) {
  const box = useRef<HTMLDivElement>(null); useEffect(() => { if (sent) box.current?.focus() }, [sent])
  return sent > 0 && of.length > 0 && <div ref={box} tabIndex={-1} role="alert" className={cn('grid gap-1 rounded-md bg-bad-wash p-4 text-bad', className)}><b>{s('fix')}</b><ul className="list-disc pl-5">{of.map(([id, words]) => <li key={id}><a className="inline-block py-1 underline" href={`#${id}`} onClick={e => { e.preventDefault(); document.getElementById(id)?.focus() }}>{words}</a></li>)}</ul></div>
}
/** The way to a store. The map opens on Google's own page, which learns the address and nothing about the visitor's order. */
export function Way({ at }: { at?: Store }) {
  const p = at?.place, link = 'inline-flex min-h-11 items-center font-bold text-wine underline underline-offset-4'; if (!at || !p) return null
  return <div className="grid gap-1"><p className="break-words">{p.street}</p>{p.near && <p className="text-sm break-words text-soft">{p.near}</p>}<p className="flex flex-wrap gap-x-5"><a className={link} href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(p.street)}`} target="_blank" rel="noreferrer" aria-label={`${s('oh_map')}: ${at.name}`}>{s('oh_map')}</a>{p.phone && <a className={cn(link, 'tabular-nums')} href={'tel:' + p.phone.replace(/[^\d+]/g, '')}>{p.phone}</a>}</p></div>
}
/** The store of an order or a visit, which carry only its name. */
export const storeOf = (stores: Store[], name: string) => { const all = stores.filter(x => x.name === name); return all.length === 1 ? all[0] : undefined }
/** One store: where it is, when it is open today, then its week and the days ahead that differ. */
export function Opening({ at, bare }: { at: Store; /** The name stands above it already. */ bare?: boolean }) {
  const h = at.hours, now = h && openOn(h, wall(Date.now(), at.tz).slice(0, 10)), row = (name: string, o: [string, string] | null) => <li key={name} className="flex flex-wrap justify-between gap-x-4"><span>{name}</span><span className="tabular-nums">{o ? `${o[0]}–${o[1]}` : s('oh_shut')}</span></li>
  return <div className="grid gap-1">{!bare && <b>{at.name}</b>}<Way at={at} />{h && <><p>{now ? s('oh_now', { a: now[0], b: now[1] }) : s('oh_not')}</p><ul className="grid gap-1 text-sm">{runs(h.week).map(r => row(r.days, r.open))}{h.days.map(d => row(date(d.day), d.open))}</ul></>}</div>
}
