// The delivery note for a trade customer: the goods of one day, and what still has to come. It is handed over, so it holds no price and no recipient's address.
import { useView } from '../../lib/api.ts'
import type { Row } from '../../lib/api.ts'
import { date, num } from '../../lib/format.ts'
import { t, useLang } from '../../lib/lang.ts'
import { useKept } from '../../lib/router.tsx'
import { Button, Facts, Field, Notice, Page, Ready, Section, Select, Table } from '../../ui/index.tsx'
import { Row2, To, skuName } from '../parts/index.tsx'

const Line = ({ name }: { name: string }) => <div><div className="h-14 border-b border-ink" /><p className="pt-1 text-sm">{name}</p></div>, good = (r: Row) => <>{skuName(r)}<span className="block text-sm font-normal text-soft">{r.code}</span></>
export default function SentPaper({ params }: { params: Record<string, string> }) {
  useLang(); const [day, set] = useKept('day', ''), d = useView('trade.sent', { id: params.id, ...(day ? { day } : {}) }), back = <span className="no-print"><To href={'/staff/trade/quotes/' + params.id}>{t('qp.back')}</To></span>
  if (!d.data) return <Page title={t('tz.title')} lead={back}><Ready of={d}>{() => null}</Ready></Page>
  return <Ready of={d}>{x => { const returned = (x.progress as Row[]).some(r => r.back)
    return <Page title={t('tz.title')} lead={<>{t('tz.ref', { ref: x.ref })}{x.day && <> · {date(x.day)}</>}</>} action={<div className="no-print"><Row2>{back}{x.day && <Button look="plain" onClick={() => print()}>{t('print')}</Button>}</Row2></div>}>
      {x.days.length > 1 && <div className="no-print"><Field label={t('tz.day')} className="max-w-xs"><Select value={x.day} onChange={e => set(e.target.value)}>{(x.days as Row[]).map(r => <option key={r.day} value={r.day}>{t('tz.day.row', { day: date(r.day), n: num(r.units) })}</option>)}</Select></Field></div>}
      <div className="grid gap-4 sm:grid-cols-2"><div><p className="text-sm text-soft">{t('qp.from')}</p><p className="font-bold">{x.from.name}</p>{[x.from.place, x.from.street, x.from.line].filter(Boolean).map(l => <p key={l} className="text-sm">{l}</p>)}</div><div><p className="text-sm text-soft">{t('qp.to')}</p><p className="font-bold">{x.buyer}</p></div></div>
      {x.old > 0 && <div className="no-print"><Notice>{t('tz.old', { n: num(x.old) })}</Notice></div>}{!x.day ? !x.old && <Notice>{t('tz.none')}</Notice> : <Section title={t('tz.goods')}><Table whole caption={t('tz.goods')} rows={x.items as Row[]} id={r => r.id} cols={[{ at: 'lead', head: t('f.name'), cell: good }, { at: 'note', head: t('f.lot'), cell: r => r.lot }, { at: 'note', head: t('f.expiry'), cell: r => <span className="whitespace-nowrap">{r.expiry ? date(r.expiry) : '–'}</span> }, { at: 'side', head: t('f.units'), num: true, cell: r => <b>{num(r.qty)}</b> }, { at: 'fact', head: t('tr.parcels'), num: true, cell: r => num(r.parcels) }]} />
        <Facts items={[[t('f.units'), <b key="u">{num(x.units)}</b>], [t('tr.parcels'), num(x.parcels)]]} /></Section>}
      <Section title={t('tz.progress')}><p className="text-sm text-soft">{t('tz.progress.what')}</p><Table whole caption={t('tz.progress')} rows={x.progress as Row[]} id={r => r.id} cols={[{ at: 'lead', head: t('f.name'), cell: good }, { at: 'fact', head: t('tz.ordered'), num: true, cell: r => num(r.qty) }, { at: 'fact', head: t('tz.sent'), num: true, cell: r => num(r.sent) }, ...(returned ? [{ at: 'fact' as const, head: t('tz.back'), num: true, cell: (r: Row) => num(r.back) }] : []), { at: 'side', head: t('tz.left'), num: true, cell: r => <b>{num(r.left)}</b> }]} /></Section>
      {x.day && <section className="grid gap-4 break-inside-avoid sm:grid-cols-2"><Line name={t('tz.gave')} /><Line name={t('tz.took')} /></section>}</Page> }}</Ready>
}
