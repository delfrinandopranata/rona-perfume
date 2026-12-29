import { useEffect } from 'react'
import { shop, useLoad } from '../../lib/api.ts'
import { date } from '../../lib/format.ts'
import { Link } from '../../lib/router.tsx'
import { Button, Notice, cn } from '../../ui/index.tsx'
import { explain, setHead, useShop } from '../context.tsx'
import { isKey, s } from '../lang.ts'
import { headOf } from '../lib/head.ts'
import { zone } from '../lib/money.ts'
import type { Article, Scent } from '../lib/types.ts'
import { isSet } from '../lib/catalogue.ts'
import { Head, Wait, title } from '../parts.tsx'
import { Band, Bottle, Spot, fieldOf } from '../stage.tsx'

export function Journal() {
  const { market, route, to, scents, cat } = useShop(), own = scents.filter(x => x.own && !isSet(x)), got = useLoad<{ items: Article[] }>(() => shop.get('journal', market) as Promise<{ items: Article[] }>, [market]), l = route.lang, kind = (a: Article) => { const k = 'jt_' + a.type; return isKey(k) ? s(k) : '' }
  // A piece that names a Rona scent stands on its colour. The others take turns.
  const shown = (a: Article): Scent | undefined => own.find(x => `${a.title[l]} ${a.body[l]}`.includes(x.name)) ?? own[Math.max(0, got.data!.items.indexOf(a)) % own.length]
  useEffect(() => { if (route.slug && got.data) setHead(headOf(route, null, got.data.items.find(x => x.slug === route.slug)), l, !cat.synthetic && !cat.closed) }, [route.slug, l, got.data])
  if (!got.data) return got.error ? <div className="py-16"><Notice tone="bad" action={<Button look="plain" size="sm" className="min-h-11" onClick={got.reload}>{s('retry')}</Button>}>{explain(got.error)}</Notice></div> : <Wait />
  if (route.slug) {
    const a = got.data.items.find(x => x.slug === route.slug), next = got.data.items.find(x => x.slug !== route.slug)
    if (!a) return <Head title={s('missing_t')} lead={s('jr_none')}><Button asChild className="justify-self-start"><Link href={to('journal')}>{s('jr_t')}</Link></Button></Head>
    const x = shown(a)
    return <article><Band field={x ? fieldOf(x) : 'house'} name={a.title[l]} lead={`${kind(a)}. ${s('jr_at', { x: date(a.updated, zone[market]) })}`} art={x && <Art scent={x} className="h-[min(38svh,72vw)] lg:h-[min(52svh,28rem)]" />} />
      <div className="grid items-start gap-x-16 gap-y-8 pt-10 lg:grid-cols-[minmax(0,1fr)_20rem] lg:pt-16"><div className="grid gap-8">{a.corrections && <Notice tone="warn" title={s('jr_fix')}>{a.corrections[l]}</Notice>}<div className="grid max-w-[62ch] gap-5 text-xl leading-relaxed">{a.body[l].split(/\n+/).map((p, i) => <p key={i}>{p}</p>)}</div></div>
        <div className="grid gap-8"><div className="flex flex-wrap gap-3 lg:grid"><Button asChild><Link href={to('sets')}>{s('home_cta')}</Link></Button><Button asChild look="plain"><Link href={to('collection')}>{s('see_collection')}</Link></Button></div>
        {next && <p className="grid gap-2 border-t border-line pt-6"><b>{s('jr_more')}</b><Link href={to('journal', next.slug)} className="font-display text-4xl leading-none text-wine underline-offset-8 hover:underline">{next.title[l]}</Link></p>}<Link href={to('journal')} className="inline-flex min-h-11 items-center justify-self-start font-bold text-wine underline underline-offset-4">{s('jr_t')}</Link></div></div></article>
  }
  return <><Head title={s('jr_t')} />{got.data.items.length ? <div className="grid gap-x-8 gap-y-12 md:grid-cols-2">{got.data.items.map((a, i) => { const x = shown(a); return <article key={a.slug} className={i ? '' : 'md:col-span-2'}><Link href={to('journal', a.slug)} data-field={x ? fieldOf(x) : 'house'} className={cn('group block overflow-clip bg-(--field) text-(--on)', !i && 'md:grid md:grid-cols-2')}>
    {x && <Art scent={x} className={cn('h-[min(38svh,72vw)]', i ? 'md:h-72' : 'md:order-1 md:h-[26rem]')} />}<div className="grid content-end gap-3 p-5 sm:p-8"><h2 className={cn(title, 'text-(--word) decoration-2 underline-offset-8 group-hover:underline', i && 'sm:text-5xl')}>{a.title[l]}</h2><p className="line-clamp-3 text-lg">{a.body[l]}</p><p className="text-sm">{kind(a)}. {date(a.updated, zone[market])}</p></div></Link></article> })}</div> : <div className="grid justify-items-start gap-4"><p>{s('jr_none')}</p><Button asChild><Link href={to('collection')}>{s('see_collection')}</Link></Button></div>}</>
}
/** The scent's vial lying across its own drop. */
const Art = ({ scent, className }: { scent: Scent; className?: string }) => <div className={cn('relative grid place-items-center', className)}><Spot family={scent.family} className="h-[84%]" /><div className="absolute inset-y-[4%] left-1/2 -translate-x-1/2 rotate-[24deg]"><Bottle scent={scent} kind="vial" quiet eager sizes="96px" className="h-full" /></div></div>
