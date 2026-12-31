// A purchase order for its supplier, to print or to save as PDF. It holds nothing internal.
import { useView } from '../../lib/api.ts'
import type { Row } from '../../lib/api.ts'
import { date, money, num } from '../../lib/format.ts'
import { t, useLang } from '../../lib/lang.ts'
import { useKept } from '../../lib/router.tsx'
import { Button, Facts, Field, Notice, Page, Ready, Section, Select, Table } from '../../ui/index.tsx'
import { Row2, To, skuName } from '../parts/index.tsx'

const Party = ({ head, name, lines }: { head: string; name: string; lines: (string | null | undefined | false)[] }) => <div><p className="text-sm text-soft">{head}</p><p className="font-bold">{name}</p>{lines.filter(Boolean).map(l => <p key={l as string} className="text-sm">{l}</p>)}</div>
export default function OrderPaper({ params }: { params: Record<string, string> }) {
  useLang(); const d = useView('purchasing.paper', { id: params.id }), [at, set] = useKept('to', ''), back = <span className="no-print"><To href="/staff/partners">{t('ob.back')}</To></span>
  if (!d.data) return <Page title={t('ob.title')} lead={back}><Ready of={d}>{() => null}</Ready></Page>
  return <Ready of={d}>{x => { const cash = (n: number) => <span className="whitespace-nowrap">{money(n, x.currency)}</span>, places = x.places as Row[], to = places.find(l => l.id === at) ?? places[0], us = x.buyer as Row, days = (x.items as Row[]).some(r => r.schedule.length)
    return <Page title={t('ob.title')} lead={<>{x.number} · {date(x.placed)}{x.changed && <><br />{t('ob.changed', { n: num(x.rev), day: date(x.changed) })}</>}</>} action={<div className="no-print"><Row2>{back}<Button look="plain" onClick={() => print()}>{t('print')}</Button></Row2></div>}>
      {x.lapsed && <div className="no-print"><Notice tone="warn">{t('ob.lapsed')}</Notice></div>}
      {places.length > 1 && <Field label={t('ob.to')} className="no-print max-w-xs"><Select value={to?.id} onChange={e => set(e.target.value)}>{places.map(l => <option key={l.id} value={l.id}>{l.name}</option>)}</Select></Field>}{to && !to.street && <div className="no-print"><Notice>{t('ob.noaddress')}</Notice></div>}
      <div className="grid gap-4 sm:grid-cols-3"><Party head={t('ob.supplier')} name={x.supplier} lines={[]} /><Party head={t('ob.buyer')} name={us.name} lines={[us.address, us.phone, us.tax_id && t('ob.taxid', { id: us.tax_id })]} />{to && <Party head={t('ob.to')} name={to.name} lines={[to.street, to.phone]} />}</div>
      <Section title={t('ob.items')}><Table whole caption={t('ob.items')} rows={x.items as Row[]} id={r => r.id} cols={[{ at: 'lead', head: t('f.name'), cell: r => <>{skuName(r)}<span className="block text-sm font-normal text-soft">{r.code}</span></> }, ...(days ? [{ at: 'note' as const, head: t('ob.days'), cell: (r: Row) => r.schedule.length ? <span>{(r.schedule as Row[]).map(s => <span key={s.day} className="block">{t('ob.day', { day: date(s.day), n: num(s.units) })}</span>)}</span> : '–' }] : []), { at: 'fact', head: t('f.qty'), num: true, cell: r => num(r.qty) }, { at: 'fact', head: t('ob.unit'), num: true, cell: r => cash(r.unit) }, { at: 'side', head: t('ob.sum'), num: true, cell: r => <b>{cash(r.sum)}</b> }]} />
        <Facts items={[[t('ob.units'), num(x.units)], [t('of.total'), <b key="t" className="whitespace-nowrap">{money(x.total, x.currency)}</b>], ...(x.terms ? [[t('f.terms'), x.terms] as [string, string]] : [])]} /></Section>
      <p className="max-w-prose text-sm">{t('ob.ask', { number: x.number })}</p></Page> }}</Ready>
}
