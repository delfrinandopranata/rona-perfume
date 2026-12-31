// One brand's sales in units, for its owner. Made to be printed and sent, so it holds nothing internal.
import { useView } from '../../lib/api.ts'
import type { Row } from '../../lib/api.ts'
import { date, num } from '../../lib/format.ts'
import { t, useLang } from '../../lib/lang.ts'
import { useKept } from '../../lib/router.tsx'
import { Button, Field, Notice, Page, Ready, Section, Select, Table } from '../../ui/index.tsx'
import { monthName } from '../finance/accounts.ts'
import { csv, download } from '../office/parts.tsx'
import { Figures, Row2, To, skuName } from '../parts/index.tsx'

/** The brands that have a report. */
export const Brands = ({ rows }: { rows: Row[] }) => <><p className="max-w-prose text-sm text-soft">{t('br.what')}</p>{rows.length ? <Table caption={t('br.part')} rows={rows} id={r => r.id} cols={[{ at: 'lead', head: t('f.house'), cell: r => <To href={'/staff/partners/brand/' + r.id}>{r.name}</To> }]} /> : <Notice>{t('br.nobrand')}</Notice>}</>

export default function BrandReport({ params }: { params: Record<string, string> }) {
  useLang(); const [months, set] = useKept('months', '3'), d = useView('brand', { house: params.id, months })
  if (!d.data) return <Page title={t('br.title')}><Ready of={d}>{() => null}</Ready></Page>
  return <Ready of={d}>{x => { const items = x.items as Row[], list = x.months as string[], name = (ym: string, i: number) => i === list.length - 1 ? t('br.sofar', { month: monthName(ym) }) : monthName(ym)
    const file = () => download(`rona-brand-${x.from}-${x.to}.csv`, csv(items.map(r => ({ [t('f.code')]: r.code, [t('f.name')]: skuName(r), ...Object.fromEntries(list.map((ym, i) => [ym, r.by[i]])), [t('br.sold')]: r.sold, [t('br.back')]: r.back, [t('br.stock')]: r.stock }))))
    return <Page title={x.house} lead={<>{t('br.title')}, {t('br.span', { a: date(x.from), b: date(x.to) })}<br />{t('br.from', { who: x.seller })}</>} action={<div className="no-print"><Row2><Button look="plain" onClick={() => print()}>{t('print')}</Button><Button look="plain" onClick={file}>{t('of.export')}</Button></Row2></div>}>
      <Field label={t('br.months')} className="no-print max-w-xs"><Select value={String(x.span)} onChange={e => set(e.target.value)}>{[3, 6].map(n => <option key={n} value={n}>{t('br.months.n', { n })}</option>)}</Select></Field>
      {!items.length ? <Notice>{t('br.none')}</Notice> : <><Figures items={[[t('br.sold'), num(x.sold)], [t('br.back'), num(x.back)], [t('br.stock'), num(x.stock)]]} />
        <Section title={t('br.items')}><Table whole caption={t('br.items')} rows={items} id={r => r.id} cols={[{ at: 'lead', head: t('f.name'), cell: r => <>{skuName(r)}<span className="block text-sm font-normal text-soft">{r.code}</span></> }, { at: 'side', head: t('br.sold'), num: true, cell: r => <b>{num(r.sold)}</b> }, { at: 'fact', head: t('br.back'), num: true, cell: r => num(r.back) }, { at: 'fact', head: t('br.stock'), num: true, cell: r => num(r.stock) }]} /></Section>
        {/* Apart from the table above, or six months would run off the paper. */}
        {x.sold > 0 && <Section title={t('br.bymonth')}><Table whole caption={t('br.bymonth')} rows={items.filter(r => r.sold)} id={r => r.id} cols={[{ at: 'lead', head: t('f.name'), cell: r => skuName(r) }, ...list.map((ym, i) => ({ at: 'fact' as const, head: name(ym, i), num: true, cell: (r: Row) => num(r.by[i]) }))]} /></Section>}
        {x.places.length > 0 && <Section title={t('br.places')}><Table whole caption={t('br.places')} rows={x.places as Row[]} id={r => r.id} cols={[{ at: 'lead', head: t('f.location'), cell: r => r.name }, { at: 'side', head: t('br.sold'), num: true, cell: r => <b>{num(r.sold)}</b> }, { at: 'fact', head: t('br.back'), num: true, cell: r => num(r.back) }]} /></Section>}</>}
      <p className="max-w-prose text-sm text-soft">{t('br.note')}</p></Page> }}</Ready>
}
