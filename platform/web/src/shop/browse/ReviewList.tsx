import type { useLoad } from '../../lib/api.ts'
import { date, num } from '../../lib/format.ts'
import { Notice } from '../../ui/index.tsx'
import { explain, useShop } from '../context.tsx'
import { s } from '../lang.ts'
import { codes } from '../lib/route.ts'
import { zone } from '../lib/money.ts'
import type { Reviews } from '../lib/types.ts'

/** What the store wrote under a review. */
export const Said = ({ lang, children }: { lang?: string; children: string }) => <div className="mt-1 grid gap-1 border-s-2 border-wine ps-4" data-said><p className="text-sm font-bold">{s('rv_answer')}</p><p lang={lang} className="max-w-[60ch] break-words whitespace-pre-line">{children}</p></div>
/** Buyers' own words, in the language they wrote. Kept apart from anything Rona states. */
export function ReviewList({ got }: { got: ReturnType<typeof useLoad<Reviews>> }) {
  const { market } = useShop(), r = got.data
  if (!r) return got.error ? <Notice tone="warn">{explain(got.error)}</Notice> : <p role="status">{s('loading')}</p>
  return <div className="grid gap-4"><p className="text-sm text-soft">{s(r.count ? 'reviews_b' : 'reviews_none')}</p>{r.count > 0 && <p className="font-bold">{s('reviews_sum', { x: num(r.average!), n: r.count })}</p>}
    {r.count > 1 && <ul className="grid max-w-sm gap-1 text-sm" data-spread>{[5, 4, 3, 2, 1].map(n => <li key={n} className="grid grid-cols-[5.5rem_minmax(0,1fr)_2.5rem] items-center gap-3 tight:grid-cols-[minmax(0,1fr)_2.5rem]"><span>{s('rv_of', { n })}</span><span aria-hidden className="h-2 bg-wash tight:hidden"><span className="block h-full bg-wine" style={{ width: `${r.spread[n - 1]! / r.count * 100}%` }} /></span><span className="text-end tabular-nums">{num(r.spread[n - 1]!)}</span></li>)}</ul>}
    {r.items.map((x, i) => <article key={i} className="grid gap-1 border-t border-line pt-3"><p className="text-sm"><b>{s('rv_of', { n: x.rating })}</b>, <span className="text-soft">{date(x.at, zone[market])}</span></p><p lang={codes[x.lang]} className="break-words">{x.text}</p>{x.answer && <Said lang={codes[x.lang]}>{x.answer}</Said>}</article>)}</div>
}
