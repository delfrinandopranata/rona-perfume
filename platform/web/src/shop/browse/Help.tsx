import { shop, useLoad } from '../../lib/api.ts'
import { money } from '../../lib/format.ts'
import { Link } from '../../lib/router.tsx'
import { Button, Notice } from '../../ui/index.tsx'
import { explain, useShop } from '../context.tsx'
import { s } from '../lang.ts'
import type { Reviews } from '../lib/types.ts'
import { Head, Opening, Section } from '../parts.tsx'
import { Questions } from './Questions.tsx'

/** What the shop itself knows: how goods arrive, what they cost to send and where the stores are. The rest are common questions that staff approved. */
export function Help() {
  const { market, cat, currency, to } = useShop(), got = useLoad<{ items: Reviews['common'] }>(() => shop.get('help', market) as Promise<{ items: Reviews['common'] }>, [market]), items = got.data?.items ?? [], lanes = cat.lanes ?? []
  const go = (href: string, name: string) => <Link href={href} className="inline-flex min-h-11 items-center justify-self-start font-bold text-wine underline underline-offset-4">{name}</Link>
  return <><Head title={s('help_t')} lead={s('help_b')} />
    <div className="grid gap-x-12 gap-y-10 md:grid-cols-2 lg:grid-cols-3">
      <Section title={s('co_how')}><ul className="grid gap-4"><li><b className="block">{s('pickup')}</b>{s('help_free', { x: cat.stores.map(x => x.name).join(', ') })}</li>
        {lanes.map(l => <li key={l.id}><b className="block">{s('delivery')}</b>{s('delivery_b', { x: `${l.carrier} ${l.service}`, n: l.days, y: money(l.fee, currency) })}. {s('help_ml', { n: l.max_ml })}</li>)}</ul>{!lanes.length && <p>{s('help_none')}</p>}{go(to('visit'), s('nav_visit'))}</Section>
      <Section title={s('help_order')}><p>{s('help_order_b')}</p>{go(to('order'), s('nav_order'))}</Section>
      <Section title={s('help_ask')}><p>{s('help_ask_b')}</p><p>{s('ask_b')}</p>{go(to('collection'), s('see_collection'))}</Section>
      {cat.stores.some(x => x.hours || x.place) && <Section title={s('oh_t')}>{cat.stores.flatMap(x => x.hours || x.place ? [<Opening key={x.id} at={x} />] : [])}</Section>}
    </div>
    {got.error && <div className="pt-12"><Notice tone="warn" action={<Button look="plain" size="sm" className="min-h-11" onClick={got.reload}>{s('retry')}</Button>}>{explain(got.error)}</Notice></div>}
    {items.length > 0 && <div className="max-w-3xl pt-12"><Section title={s('common_t')}><Questions items={items} /></Section></div>}</>
}
