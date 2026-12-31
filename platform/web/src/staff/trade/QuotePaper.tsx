// A quote for its buyer, to print, to save as PDF and to sign. It holds nothing internal.
import { useView } from '../../lib/api.ts'
import type { Row } from '../../lib/api.ts'
import { date, money, num } from '../../lib/format.ts'
import { t, useLang } from '../../lib/lang.ts'
import { Button, Facts, Page, Ready, Section, Table } from '../../ui/index.tsx'
import { lastDay } from '../office/parts.tsx'
import { Row2, To, skuName } from '../parts/index.tsx'

const Line = ({ name }: { name: string }) => <p className="grid gap-1 text-sm text-soft"><span className="block h-12 border-b border-edge" />{name}</p>
export default function QuotePaper({ params }: { params: Record<string, string> }) {
  useLang(); const d = useView('trade.paper', { id: params.id }), back = <span className="no-print"><To href={'/staff/trade/quotes/' + params.id}>{t('qp.back')}</To></span>
  if (!d.data) return <Page title={t('qp.title')} lead={back}><Ready of={d}>{() => null}</Ready></Page>
  return <Ready of={d}>{x => { const cash = (n: number) => <span className="whitespace-nowrap">{money(n, x.currency)}</span>, items = x.items as Row[], from = x.seller as Row
    return <Page title={t(x.state === 'accepted' ? 'qp.title.yes' : 'qp.title')} lead={<>{t('qp.ref', { ref: x.ref })} · {date(x.approved)}</>} action={<div className="no-print"><Row2>{back}<Button look="plain" onClick={() => print()}>{t('print')}</Button></Row2></div>}>
      <div className="grid gap-4 sm:grid-cols-2"><div><p className="text-sm text-soft">{t('qp.from')}</p><p className="font-bold">{from.name}</p>{from.address && <p className="text-sm">{from.address}</p>}{from.phone && <p className="text-sm">{from.phone}</p>}{from.tax_id && <p className="text-sm">{t('qp.taxid', { id: from.tax_id })}</p>}</div><div><p className="text-sm text-soft">{t('qp.to')}</p><p className="font-bold">{x.buyer}</p></div></div>
      <Section title={t('qp.items')}><Table whole caption={t('qp.items')} rows={items} id={r => r.id} cols={[{ at: 'lead', head: t('f.name'), cell: r => <>{skuName(r)}<span className="block text-sm font-normal text-soft">{r.code}</span>{r.steps.length > 1 && <span className="block text-sm font-normal text-soft">{(r.steps as Row[]).map(s => t('tr.tier.row', { n: num(s.from), price: money(s.unit, x.currency) })).join(' · ')}</span>}</> }, { at: 'fact', head: t('f.qty'), num: true, cell: r => num(r.qty) }, { at: 'fact', head: t('qp.unit'), num: true, cell: r => cash(r.unit) }, { at: 'side', head: t('qp.sum'), num: true, cell: r => <b>{cash(r.sum)}</b> }]} />
        <Facts items={[[t('of.total'), <b key="t" className="whitespace-nowrap">{money(x.total, x.currency)}</b>], ...(x.tax === null ? [] : [[t('tr.tax'), cash(x.tax)] as [string, typeof back]])]} /></Section>
      <Section title={t('tr.terms')}><Facts items={[[t('qp.until'), lastDay(x.expires)], [t('f.deposit'), x.deposit ? cash(x.deposit) : t('qp.nodeposit')], [t('f.lead_days'), num(x.lead_days)], [t('f.min_units'), num(x.min_units)], ...(x.samples ? [[t('f.sample_allowance'), num(x.samples)] as [string, string]] : []), [t('f.artwork'), x.artwork], [t('f.partial'), t(x.partial ? 'yes' : 'no')]]} /></Section>
      {x.accepted ? <p className="font-bold">{t('qp.accepted', { day: date(x.accepted) })}</p> : <section className="grid gap-3 border-t border-line pt-4 break-inside-avoid"><h2 className="font-bold">{t('qp.sign')}</h2><p className="max-w-prose text-sm">{t('qp.sign.what', { ref: x.ref, edition: x.artwork })}</p><div className="grid gap-4 sm:grid-cols-3"><Line name={t('qp.name')} /><Line name={t('qp.day')} /><Line name={t('qp.signature')} /></div></section>}</Page> }}</Ready>
}
