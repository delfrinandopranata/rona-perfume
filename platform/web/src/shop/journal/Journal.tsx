import { shop, useLoad } from '../../lib/api.ts'
import { date } from '../../lib/format.ts'
import { Link } from '../../lib/router.tsx'
import { Button, Notice } from '../../ui/index.tsx'
import { explain, useShop } from '../context.tsx'
import { isKey, s } from '../lang.ts'
import { zone } from '../lib/money.ts'
import type { Article } from '../lib/types.ts'
import { Head, Wait } from '../parts.tsx'

export function Journal() {
  const { market, route, to } = useShop(), got = useLoad<{ items: Article[] }>(() => shop.get('journal', market) as Promise<{ items: Article[] }>, [market]), l = route.lang, kind = (a: Article) => { const k = 'jt_' + a.type; return isKey(k) ? s(k) : '' }
  if (!got.data) return got.error ? <div className="py-16"><Notice tone="bad" action={<Button look="plain" size="sm" onClick={got.reload}>{s('retry')}</Button>}>{explain(got.error)}</Notice></div> : <Wait />
  if (route.slug) {
    const a = got.data.items.find(x => x.slug === route.slug), next = got.data.items.find(x => x.slug !== route.slug)
    if (!a) return <Head title={s('missing_t')} lead={s('jr_none')}><Button asChild className="justify-self-start"><Link href={to('journal')}>{s('jr_t')}</Link></Button></Head>
    return <article><Head title={a.title[l]}><p className="text-sm text-soft">{kind(a)}. {s('jr_at', { x: date(a.updated, zone[market]) })}</p></Head>{a.correction && <Notice tone="warn" title={s('jr_fix')}>{a.correction}</Notice>}<div className="grid max-w-[62ch] gap-5 py-6 text-xl leading-relaxed">{a.body[l].split(/\n+/).map((p, i) => <p key={i}>{p}</p>)}</div>{next && <p className="grid gap-2 border-t border-line pt-6 pb-8"><b>{s('jr_more')}</b><Link href={to('journal', next.slug)} className="font-display text-4xl text-wine underline-offset-8 hover:underline">{next.title[l]}</Link></p>}<div className="flex flex-wrap gap-3"><Button asChild><Link href={to('collection')}>{s('see_collection')}</Link></Button><Button asChild look="plain"><Link href={to('journal')}>{s('back')}</Link></Button></div></article>
  }
  return <><Head title={s('jr_t')} />{got.data.items.length ? got.data.items.map(a => <article key={a.slug} className="grid items-baseline gap-x-10 gap-y-3 border-t border-line py-8 md:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]"><h2 className="font-display text-5xl leading-[.95] text-wine sm:text-6xl"><Link href={to('journal', a.slug)} className="underline-offset-8 hover:underline">{a.title[l]}</Link></h2><div className="grid gap-2"><p className="line-clamp-3 text-lg">{a.body[l]}</p><p className="text-sm text-soft">{kind(a)}. {date(a.updated, zone[market])}</p></div></article>) : <div className="grid justify-items-start gap-4"><p>{s('jr_none')}</p><Button asChild><Link href={to('collection')}>{s('see_collection')}</Link></Button></div>}</>
}
