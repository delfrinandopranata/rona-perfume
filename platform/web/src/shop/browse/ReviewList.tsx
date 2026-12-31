import { useState } from 'react'
import { shop } from '../../lib/api.ts'
import type { useLoad } from '../../lib/api.ts'
import { date, num } from '../../lib/format.ts'
import { Button, Notice } from '../../ui/index.tsx'
import { asError, explain, useShop } from '../context.tsx'
import { s } from '../lang.ts'
import { codes } from '../lib/route.ts'
import { zone } from '../lib/money.ts'
import type { Reviews, Wear } from '../lib/types.ts'

export const wears: Wear[] = ['work', 'leisure', 'evening', 'special']
/** The occasions of one review, in one line. */
export const worn = (l: Wear[]) => s('rv_wears', { x: l.map(w => s(`wear_${w}`).toLowerCase()).join(', ') })
/** What the store wrote under a review. */
export const Said = ({ lang, children }: { lang?: string; children: string }) => <div className="mt-1 grid gap-1 border-s-2 border-wine ps-4" data-said><p className="text-sm font-bold">{s('rv_answer')}</p><p lang={lang} className="max-w-[60ch] break-words whitespace-pre-line">{children}</p></div>
type Item = Reviews['items'][number]
/** Buyers' own words, in the language they wrote. Kept apart from anything Rona states. */
export function ReviewList({ got, slug }: { got: ReturnType<typeof useLoad<Reviews>>; slug: string }) {
  const { market } = useShop(), r = got.data, [only, setOnly] = useState(0), [lists, setLists] = useState<Record<number, Item[]>>({}), [busy, setBusy] = useState<number | null>(null), [error, setError] = useState(''), [ended, setEnded] = useState<number[]>([])
  if (!r) return got.error ? <Notice tone="warn">{explain(got.error)}</Notice> : <p role="status">{s('loading')}</p>
  const items = lists[only] ?? (only ? [] : r.items), of = only ? r.spread[only - 1]! : r.count
  async function load(n: number, was: Item[]) { setBusy(n); setError(''); try { const x = await shop.get('reviews', market, { slug, from: String(was.length), rating: String(n) }) as { items: Item[] }; if (x.items.length < 20) setEnded(e => [...e, n]); setLists(l => ({ ...l, [n]: [...was, ...x.items] })); return true } catch (e) { setError(explain(asError(e))); return false } finally { setBusy(null) } }
  // The list changes once its reviews are here, so nothing jumps while they are on their way.
  const choose = async (n: number) => { if (!n || lists[n] || await load(n, [])) setOnly(n) }
  return <div className="grid gap-4"><p className="text-sm text-soft">{s(r.count ? 'reviews_b' : 'reviews_none')}</p>{r.count > 0 && <p className="font-bold">{s('reviews_sum', { x: num(r.average!), n: r.count })}</p>}
    {r.worn.told > 0 && <div className="grid max-w-sm gap-1" data-worn><h3 className="text-sm font-bold">{s('worn_t')}</h3><ul className="grid text-sm">{[...r.worn.of].filter(x => x[1]).sort((a, b) => b[1] - a[1]).map(([w, n]) => <li key={w} className="flex justify-between gap-3 border-t border-line py-2"><span>{s(`wear_${w}`)}</span><span className="tabular-nums">{s('worn_n', { n: num(n), of: num(r.worn.told) })}</span></li>)}</ul></div>}
    {r.count > 1 && <><p className="text-sm">{s('rv_each')}</p><ul className="grid max-w-sm text-sm" data-spread>{[5, 4, 3, 2, 1].map(n => { const many = r.spread[n - 1]!; return <li key={n}><button type="button" disabled={!many} aria-pressed={only === n} aria-busy={busy === n || undefined} onClick={() => choose(only === n ? 0 : n)} className="grid min-h-11 w-full grid-cols-[5.5rem_minmax(0,1fr)_2.5rem] items-center gap-3 text-start enabled:hover:underline aria-pressed:font-bold tight:grid-cols-[minmax(0,1fr)_2.5rem]"><span>{s('rv_of', { n })}</span><span aria-hidden className="h-2 bg-wash tight:hidden"><span className="block h-full bg-wine" style={{ width: `${many / r.count * 100}%` }} /></span><span className="text-end tabular-nums">{num(many)}</span></button></li> })}</ul></>}
    {only > 0 && <p className="flex flex-wrap items-center gap-x-4 gap-y-2"><b>{s('rv_only', { n: only })}</b><Button look="plain" size="sm" className="min-h-11" onClick={() => setOnly(0)}>{s('rv_all')}</Button></p>}
    <div className="grid gap-4" data-reviews>{items.map((x, i) => <article key={i} className="grid gap-1 border-t border-line pt-3"><p className="text-sm"><b>{s('rv_of', { n: x.rating })}</b>, <span className="text-soft">{date(x.at, zone[market])}</span></p><p lang={codes[x.lang]} className="break-words">{x.text}</p>{x.wear && <p className="text-sm text-soft">{worn(x.wear)}</p>}{x.answer && <Said lang={codes[x.lang]}>{x.answer}</Said>}</article>)}</div>
    {r.count > 1 && <p role="status" className="text-sm text-soft">{s('rv_shown', { n: num(items.length), of: num(of) })}</p>}{error && <Notice tone="bad">{error}</Notice>}
    {items.length < of && !ended.includes(only) && <Button look="plain" className="justify-self-start" busy={busy === only} onClick={() => load(only, items)}>{s('more_go')}</Button>}</div>
}
