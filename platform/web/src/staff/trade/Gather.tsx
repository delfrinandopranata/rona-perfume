// Everything to take from the shelf for the trade parcels of one place, so that nobody walks once for each parcel. It names no recipient and no price.
import { useView } from '../../lib/api.ts'
import type { Row } from '../../lib/api.ts'
import { date, num } from '../../lib/format.ts'
import { t, useLang } from '../../lib/lang.ts'
import { Link, useKept } from '../../lib/router.tsx'
import { Badge, Button, Facts, Field, Notice, Page, Ready, Section, Select, Table } from '../../ui/index.tsx'
import { Row2, To, skuName } from '../parts/index.tsx'

/** A place for a tick, only on paper: on screen it would look like something to press. */
const Box = () => <span aria-hidden="true" className="mr-2 hidden size-4 rounded-sm border border-ink align-middle print:inline-block" />
export default function Gather() {
  useLang(); const [place, set] = useKept('place', ''), d = useView('trade.gather', place ? { place } : {}, 60), back = <span className="no-print"><To href="/staff/trade">{t('nav.trade')}</To></span>
  if (!d.data) return <Page title={t('gp.title')} lead={back}><Ready of={d}>{() => null}</Ready></Page>
  return <Ready of={d}>{x => <Page title={t('gp.title')} lead={x.place ? <>{(x.places as Row[]).find(l => l.id === x.place)!.name} · {date(Date.now())}</> : t('gp.what')} action={<div className="no-print"><Row2>{back}{x.lots.length > 0 && <Button look="plain" onClick={() => print()}>{t('print')}</Button>}</Row2></div>}>
    {x.places.length > 1 && <div className="no-print"><Field label={t('f.location')} className="max-w-xs"><Select value={x.place} onChange={e => set(e.target.value)}>{(x.places as Row[]).map(l => <option key={l.id} value={l.id}>{t('gp.place', { place: l.name, n: num(l.units) })}</option>)}</Select></Field></div>}
    {x.stuck > 0 && <div className="no-print"><Notice tone="warn">{t('gp.stuck', { n: num(x.stuck) })}</Notice></div>}
    {!x.lots.length ? <Notice>{t('gp.none')}</Notice> : <Section title={t('gp.take')}><Table whole caption={t('gp.take')} rows={x.lots as Row[]} id={r => r.id} cols={[{ at: 'lead', head: t('f.name'), cell: r => <><Box />{skuName(r)}<span className="block text-sm font-normal text-soft">{r.code}</span></> }, { at: 'note', head: t('f.lot'), cell: r => <>{r.lot}{r.expiry && <span className="block text-sm whitespace-nowrap text-soft">{date(r.expiry)}</span>}</> },
      { at: 'note', head: t('gp.for'), cell: r => (r.for as Row[]).map(f => <span key={f.quote} className="block">{f.buyer}: {num(f.qty)}</span>) }, { at: 'side', head: t('f.units'), num: true, cell: r => <b>{num(r.qty)}</b> }]} />
      <Facts items={[[t('f.units'), <b key="u">{num(x.units)}</b>], [t('tr.parcels'), num(x.parcels)]]} /></Section>}
    {x.quotes.length > 0 && <Section title={t('gp.buyers')}><p className="text-sm text-soft">{t('gp.buyers.what')}</p><Table whole caption={t('gp.buyers')} rows={x.quotes as Row[]} id={r => r.quote} cols={[{ at: 'lead', head: t('tr.account'), cell: r => <><Link href={'/staff/trade/quotes/' + encodeURIComponent(r.quote)} className="text-wine underline underline-offset-4 print:text-ink print:no-underline">{r.buyer}</Link><span className="block text-sm font-normal text-soft">{r.ref}</span></> }, { at: 'side', head: t('tr.parcels'), num: true, cell: r => <b>{num(r.parcels)}</b> }, { at: 'fact', head: t('f.units'), num: true, cell: r => num(r.units) },
      ...(x.stuck > 0 ? [{ at: 'fact' as const, head: t('gp.stuck.head'), num: true, cell: (r: Row) => num(r.stuck) }] : []), { at: 'fact', head: t('gp.until'), cell: r => r.until ? <span className="inline-flex flex-wrap items-center gap-1"><span className="whitespace-nowrap">{date(r.until)}</span>{r.soon && <Badge tone="warn">{t('gp.soon')}</Badge>}</span> : '–' }]} /></Section>}</Page>}</Ready>
}
