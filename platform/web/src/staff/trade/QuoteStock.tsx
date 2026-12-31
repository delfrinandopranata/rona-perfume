// Inside an open quote: whether there are enough goods for it, what is missing first.
import { useView } from '../../lib/api.ts'
import type { Row } from '../../lib/api.ts'
import { date, num } from '../../lib/format.ts'
import { t } from '../../lib/lang.ts'
import { Notice, Ready, Section, Table } from '../../ui/index.tsx'
import { skuName } from '../parts/index.tsx'

export function QuoteStock({ id, state, gone, turn, place }: { id: string; state: string; gone: boolean; turn: string; place: string }) {
  if (gone || !['draft', 'review', 'approved', 'accepted'].includes(state)) return null
  return <Section title={t('qs.title')}><Goods key={turn} id={id} place={place} /></Section>
}
function Goods({ id, place }: { id: string; place: string }) {
  const d = useView('trade.stock', { id })
  return <Ready of={d} empty={x => x.done && t('qs.done')}>{x => { const rows = x.items as Row[], way = (r: Row) => r.way === 'move' ? t('qs.move') : r.way === 'wait' ? r.day ? t('qs.wait', { day: date(r.day) }) : t('qs.wait.open') : t('qs.buy', { n: num(r.buy) })
    return <>{x.short ? <Notice tone="warn">{t('qs.short', { n: num(x.short), of: num(rows.length) })}</Notice> : <Notice tone="good">{t('qs.enough', { place })}</Notice>}
      <Table caption={t('qs.title')} rows={rows} id={r => r.id} cols={[{ at: 'lead', head: t('lv.product'), cell: r => <>{skuName(r)}{r.lacks > 0 && <span className="block text-sm font-normal text-warn">{way(r)}</span>}</> },
        { at: 'side', head: t('qs.lacks'), num: true, cell: r => <b className={r.lacks ? 'text-warn' : ''}>{num(r.lacks)}</b> }, { at: 'fact', head: t('qs.wants'), num: true, cell: r => num(r.wants) }, { at: 'fact', head: t('qs.here'), num: true, cell: r => num(r.here) },
        ...(rows.some(r => r.others) ? [{ at: 'fact' as const, head: t('qs.others'), num: true, cell: (r: Row) => num(r.others) }] : []), ...(rows.some(r => r.coming) ? [{ at: 'fact' as const, head: t('qs.coming'), num: true, cell: (r: Row) => num(r.coming) }] : []),
        { at: 'fact', head: t('qs.away'), num: true, cell: r => num(r.away) }, { at: 'fact', head: t('qs.due'), num: true, cell: r => num(r.due) }]} />
      <p className="max-w-prose text-sm text-soft">{t('qs.what', { place })}{rows.some(r => r.others) && ' ' + t('qs.first')}</p></> }}</Ready>
}
