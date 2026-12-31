// The delivery note for goods sent from one place to another: what left, from which lot, and room for the driver and two signatures.
import { useView } from '../../lib/api.ts'
import type { Row } from '../../lib/api.ts'
import { date, dateTime, num } from '../../lib/format.ts'
import { t, useLang } from '../../lib/lang.ts'
import { useUrl } from '../../lib/router.tsx'
import { Button, Facts, Page, Ready, Section, Table } from '../../ui/index.tsx'
import { Row2, To, skuName } from '../parts/index.tsx'

const Party = ({ head, name, lines }: { head: string; name: string; lines: (string | null | undefined)[] }) => <div><p className="text-sm text-soft">{head}</p><p className="font-bold">{name}</p>{lines.filter(Boolean).map(l => <p key={l} className="text-sm">{l}</p>)}</div>, Line = ({ name }: { name: string }) => <div><div className="h-14 border-b border-ink" /><p className="pt-1 text-sm">{name}</p></div>
export default function RoadNote() {
  useLang(); const q = new URLSearchParams(useUrl().split('?')[1] ?? ''), d = useView('onroad.note', { from: q.get('from') ?? '', to: q.get('to') ?? '', at: q.get('at') ?? '' }), back = <span className="no-print"><To href="/staff/transfers?part=road">{t('rd.title')}</To></span>
  if (!d.data) return <Page title={t('sj.title')} lead={back}><Ready of={d}>{() => null}</Ready></Page>
  return <Ready of={d}>{x => <Page title={t('sj.title')} lead={<>{t('sj.number', { n: x.number })} · {dateTime(x.at)}</>} action={<div className="no-print"><Row2>{back}<Button look="plain" onClick={() => print()}>{t('print')}</Button></Row2></div>}>
    <div className="grid gap-4 sm:grid-cols-2"><Party head={t('lot.from')} name={x.from.name} lines={[x.company, x.from.street, x.from.phone]} /><Party head={t('lot.to')} name={x.to.name} lines={[x.company, x.to.street, x.to.phone]} /></div>
    <Section title={t('sj.goods')}><Table whole caption={t('sj.goods')} rows={x.items as Row[]} id={r => r.id} cols={[{ at: 'lead', head: t('f.name'), cell: r => <>{skuName(r)}<span className="block text-sm font-normal text-soft">{r.code}</span></> }, { at: 'note', head: t('f.lot'), cell: r => r.lot }, { at: 'note', head: t('f.expiry'), cell: r => <span className="whitespace-nowrap">{r.expiry ? date(r.expiry) : '–'}</span> }, { at: 'side', head: t('sj.sent'), num: true, cell: r => <b>{num(r.sent)}</b> }, { at: 'fact', head: t('sj.came'), num: true, cell: () => <span className="inline-block h-6 w-14 border-b border-ink align-bottom" /> }]} />
      <Facts items={[[t('f.units'), <b key="u">{num(x.units)}</b>]]} /></Section>
    <section className="grid gap-4 break-inside-avoid sm:grid-cols-3"><Line name={t('sj.gave')} /><Line name={t('sj.drove')} /><Line name={t('sj.took')} /></section></Page>}</Ready>
}
