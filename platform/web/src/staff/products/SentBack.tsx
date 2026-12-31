// What went back to each supplier in twelve months, how much of what it sent that is, and the note for each trip.
import { useView } from '../../lib/api.ts'
import type { Row } from '../../lib/api.ts'
import { date, money, num, percent } from '../../lib/format.ts'
import { t } from '../../lib/lang.ts'
import { Notice, Ready, Section, Table } from '../../ui/index.tsx'
import { Figures, To } from '../parts/index.tsx'

export function SentBack() {
  const d = useView('sentback'), who = (r: Row) => r.name ?? t('wq.unknown')
  return <Ready of={d} empty={x => !x.items.length && t('wq.none')}>{x => { const priced = x.value !== undefined, shares = (x.suppliers as Row[]).some(r => r.share !== null)
    return <><Figures items={[[t('wq.units'), num(x.units)], ...(priced ? [[t('wq.value'), money(x.value, x.currency)] as [string, string]] : [])]} />
      <Section title={t('wq.suppliers')}><p className="max-w-prose text-sm text-soft">{t('wq.what')}{shares && ' ' + t('wq.share.what')}</p><Table caption={t('wq.suppliers')} rows={x.suppliers as Row[]} id={r => r.id} cols={[{ at: 'lead', head: t('kind.supplier'), cell: r => <>{who(r)}{r.customer > 0 && <span className="block text-sm font-normal text-soft">{t('wq.customer', { n: num(r.customer) })}</span>}</> }, { at: 'side', head: t('wq.units'), num: true, cell: r => <b>{num(r.units)}</b> }, ...(shares ? [{ at: 'fact' as const, head: t('wq.share'), num: true, cell: (r: Row) => r.share === null ? '–' : percent(Math.round(r.share / 10) * 10) }] : []), { at: 'fact', head: t('wq.times'), num: true, cell: r => num(r.times) }, ...(priced ? [{ at: 'fact' as const, head: t('wq.value'), num: true, cell: (r: Row) => <span className="whitespace-nowrap">{money(r.value, x.currency)}</span> }] : [])]} /></Section>
      <Section title={t('wq.trips')}>{x.more && <Notice>{t('wq.more', { n: num(x.items.length) })}</Notice>}<Table caption={t('wq.trips')} rows={x.items as Row[]} id={r => r.id} cols={[{ at: 'lead', head: t('kind.supplier'), cell: r => <>{who(r)}{r.why.length > 0 && <span className="block text-sm font-normal text-soft">{(r.why as string[]).join(', ')}</span>}</> }, { at: 'side', head: t('wq.units'), num: true, cell: r => <b>{num(r.units)}</b> }, { at: 'note', head: t('of.day'), cell: r => date(r.day) }, { at: 'note', head: t('f.location'), cell: r => r.place }, { at: 'end', head: '', cell: r => <To href={`/staff/partners/sent-back?${new URLSearchParams({ supplier: r.supplier, location: r.location, day: r.day })}`}>{t('wq.note')}<span className="sr-only">: {who(r)}, {date(r.day)}</span></To> }]} /></Section></> }}</Ready>
}
