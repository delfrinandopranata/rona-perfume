// Goods sent between stores and warehouses: how long each way takes, what was missing on arrival, and what is still on the road.
import { useView } from '../../lib/api.ts'
import type { Row } from '../../lib/api.ts'
import { date, money, num, percent } from '../../lib/format.ts'
import { t } from '../../lib/lang.ts'
import { useKept } from '../../lib/router.tsx'
import { Badge, Field, Ready, Section, Select, Table } from '../../ui/index.tsx'
import { Dyed, Figures, To, skuName } from '../parts/index.tsx'

const HOUR = 3600000
/** Hours up to two days, then days. */
const took = (ms: number | null) => { if (ms === null) return '–'; const h = Math.floor(ms / HOUR); return h < 1 ? t('rd.under') : h < 48 ? t('rd.hours', { n: num(h) }) : t('rd.days', { n: num(Math.floor(h / 24)) }) }
export function OnTheRoad() {
  const [days, set] = useKept('days', '90'), d = useView('onroad', { days }), way = (r: Row) => t('rd.way', { from: r.from, to: r.to })
  return <><Field label={t('ls.days')} className="max-w-xs"><Select value={days} onChange={e => set(e.target.value)}>{[30, 90, 365].map(n => <option key={n} value={n}>{t('ro.days', { n })}</option>)}</Select></Field>
    <Ready of={d} empty={x => !x.ways.length && t('rd.none')}>{x => { const open = x.open as Row[], missing = x.missing as Row[]
      return <><Figures items={[[t('rd.trips'), num(x.trips)], [t('rd.usual'), took(x.usual)], [t('rd.short'), num(x.short)]]} />
        {open.length > 0 && <Section title={t('rd.open')}><Table caption={t('rd.open')} rows={open} id={r => r.id} cols={[{ at: 'lead', head: t('rd.which'), cell: r => <>{way(r)}{r.late && <> <Badge tone="warn">{t('rd.late')}</Badge></>}</> }, { at: 'side', head: t('f.units'), num: true, cell: r => <b>{num(r.units)}</b> }, { at: 'fact', head: t('rd.left'), cell: r => date(r.at) }, { at: 'fact', head: t('rd.so'), num: true, cell: r => took(r.so) }, { at: 'end', head: '', cell: r => <To href={`/staff/transfers/note?${new URLSearchParams({ from: r.a, to: r.b, at: String(r.at) })}`}>{t('sj.title')}<span className="sr-only">: {way(r)}, {date(r.at)}</span></To> }]} />{x.open_more > 0 && <p className="text-sm text-soft">{t('rd.more', { n: num(open.length) })}</p>}</Section>}
        <Section title={t('rd.ways')}><p className="max-w-prose text-sm text-soft">{t('rd.ways.what')}</p><Table caption={t('rd.ways')} rows={x.ways as Row[]} id={r => r.id} cols={[{ at: 'lead', head: t('rd.which'), cell: way }, { at: 'side', head: t('rd.short'), num: true, cell: r => <b className={r.short ? 'text-bad' : ''}>{num(r.short)}</b> }, { at: 'fact', head: t('rd.share'), num: true, cell: r => r.share === null ? '–' : percent(r.share) }, { at: 'fact', head: t('rd.trips'), num: true, cell: r => num(r.trips) }, { at: 'fact', head: t('f.units'), num: true, cell: r => num(r.units) }, { at: 'fact', head: t('rd.usual'), num: true, cell: r => took(r.usual) }, { at: 'fact', head: t('rd.longest'), num: true, cell: r => took(r.longest) }]} /></Section>
        {missing.length > 0 && <Section title={t('rd.missing')}><p className="max-w-prose text-sm text-soft">{t('rd.missing.what')}</p><Table caption={t('rd.missing')} rows={missing} id={r => r.id} cols={[{ at: 'lead', head: t('f.name'), cell: r => <Dyed field={r.field}><To href={'/staff/lots/' + r.lot}>{r.lot_code} · {skuName(r)}</To></Dyed> }, { at: 'side', head: t('rd.short'), num: true, cell: r => <b>{num(r.short)}</b> }, { at: 'note', head: t('rd.which'), cell: way }, { at: 'fact', head: t('tr.sent'), num: true, cell: r => num(r.sent) }, { at: 'fact', head: t('rd.left'), cell: r => date(r.at) }, ...(missing.some(r => r.value !== undefined) ? [{ at: 'fact' as const, head: t('ls.cost'), num: true, cell: (r: Row) => r.value === null ? t('ls.theirs') : <span className="whitespace-nowrap">{money(r.value, x.currency)}</span> }] : [])]} />{x.more && <p className="text-sm text-soft">{t('rd.more', { n: num(missing.length) })}</p>}</Section>}</> }}</Ready></>
}
