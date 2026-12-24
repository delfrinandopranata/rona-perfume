import { money } from '../../lib/format.ts'
import { Link } from '../../lib/router.tsx'
import { Button, Table } from '../../ui/index.tsx'
import { useShop } from '../context.tsx'
import { s } from '../lang.ts'
import { Head, PerMl, Vial, kindName, strengthName } from '../parts.tsx'

export function Compare() {
  const { scents, list, toggle, route, currency, to } = useShop(), rows = scents.filter(x => list.includes(x.slug)), l = route.lang
  if (!rows.length) return <Head title={s('cmp_t')} lead={s('cmp_empty')}><Button asChild className="justify-self-start"><Link href={to('collection')}>{s('see_collection')}</Link></Button></Head>
  return <><Head title={s('cmp_t')} />
    <div className="grid gap-x-10 gap-y-10 pb-12 lg:grid-cols-3">{rows.map(x => <section key={x.slug} className="grid content-start gap-4"><h2 className="font-display text-5xl text-wine"><Link href={to('scent', x.slug)} className="underline-offset-8 hover:underline">{x.name}</Link></h2><Vial scent={x} lang={l} /><Button look="plain" size="sm" className="min-h-11 justify-self-start" aria-label={`${s('remove')}: ${x.name}`} onClick={() => toggle(x.slug)}>{s('remove')}</Button></section>)}</div>
    <Table caption={s('cmp_t')} rows={rows} id={x => x.slug} cols={[
      { head: s('notes_add'), cell: x => <b>{x.name}</b> }, { head: s('f_house'), cell: x => x.house }, { head: s('f_family'), cell: x => s(`fam_${x.family}`) }, { head: s('intensity'), cell: x => strengthName(x.intensity) },
      { head: s('cmp_sizes'), cell: x => <ul className="grid gap-2">{x.items.map(i => <li key={i.id}>{kindName(i)}: <b className="tabular-nums">{money(i.price, currency)}</b><br /><PerMl item={i} /></li>)}</ul> },
      { head: s('cmp_try'), cell: x => { const v = x.items.find(i => i.kind === 'vial'); return v ? s('yes_vial', { x: money(v.price, currency) }) : s('no_vial') } },
    ]} />
  </>
}
