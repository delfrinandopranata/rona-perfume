// The note that goes with goods sent back to a supplier: what, how many, from which lot, and room for two signatures.
import { useView } from '../../lib/api.ts'
import type { Row } from '../../lib/api.ts'
import { date, num } from '../../lib/format.ts'
import { t, useLang } from '../../lib/lang.ts'
import { useKept, useUrl } from '../../lib/router.tsx'
import { Button, Check, Facts, Page, Ready, Section, Table } from '../../ui/index.tsx'
import { Row2, To, skuName } from '../parts/index.tsx'

const Party = ({ head, name, lines = [] }: { head: string; name: string; lines?: (string | null | undefined)[] }) => <div><p className="text-sm text-soft">{head}</p><p className="font-bold">{name}</p>{lines.filter(Boolean).map(l => <p key={l} className="text-sm">{l}</p>)}</div>, Line = ({ name }: { name: string }) => <div><div className="h-14 border-b border-ink" /><p className="pt-1 text-sm">{name}</p></div>
export default function BackNote() {
  useLang(); const q = new URLSearchParams(useUrl().split('?')[1] ?? ''), d = useView('sentback.note', { supplier: q.get('supplier') ?? '', location: q.get('location') ?? '', day: q.get('day') ?? '' }), [why, tell] = useKept('why', false), back = <span className="no-print"><To href="/staff/partners?part=back">{t('wq.back')}</To></span>
  if (!d.data) return <Page title={t('wq.title')} lead={back}><Ready of={d}>{() => null}</Ready></Page>
  return <Ready of={d}>{x => { const items = x.items as Row[], said = (r: Row) => (r.why as string[]).map(w => w || t('wq.fromcustomer')).join(', ')
    return <Page title={t('wq.title')} lead={date(x.day)} action={<div className="no-print"><Row2>{back}<Button look="plain" onClick={() => print()}>{t('print')}</Button></Row2></div>}>
      <div className="no-print"><Check checked={why} onChange={e => tell(e.target.checked)} label={t('wq.reasons')} /></div>
      <div className="grid gap-4 sm:grid-cols-2"><Party head={t('wq.to')} name={x.supplier ?? t('wq.unknown')} /><Party head={t('wq.from')} name={x.from.name} lines={[x.place.name, x.place.street, x.place.phone ?? x.from.phone]} /></div>
      <Section title={t('wq.goods')}><Table whole caption={t('wq.goods')} rows={items} id={r => r.id} cols={[{ at: 'lead', head: t('f.name'), cell: r => <>{skuName(r)}<span className="block text-sm font-normal text-soft">{r.code}{why && ` · ${said(r)}`}</span></> }, { at: 'side', head: t('f.units'), num: true, cell: r => <b>{num(r.qty)}</b> }, { at: 'note', head: t('f.lot'), cell: r => r.lot }, { at: 'note', head: t('f.expiry'), cell: r => <span className="whitespace-nowrap">{r.expiry ? date(r.expiry) : '–'}</span> }, { at: 'note', head: t('wq.order'), cell: r => <span className="whitespace-nowrap">{r.po ?? '–'}</span> }]} />
        <Facts items={[[t('wq.units'), <b key="u">{num(x.units)}</b>]]} /></Section>
      <section className="grid gap-4 break-inside-avoid sm:grid-cols-2"><Line name={t('wq.gave')} /><Line name={t('wq.took')} /></section></Page> }}</Ready>
}
