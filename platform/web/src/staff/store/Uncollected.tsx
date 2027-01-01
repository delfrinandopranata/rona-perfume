// Paid orders that stand ready and that nobody collects. Somebody asks the customer and writes down the day.
import type { useView } from '../../lib/api.ts'
import type { Row } from '../../lib/api.ts'
import { date, dateTime } from '../../lib/format.ts'
import { t } from '../../lib/lang.ts'
import { Ready, Table } from '../../ui/index.tsx'
import { may, useMe } from '../me.ts'
import { Act, To, dayOf } from '../parts/index.tsx'

export function Uncollected({ of }: { of: ReturnType<typeof useView<Row>> }) {
  const me = useMe(), left = (x: Row) => (x.orders as Row[]).filter(o => o.uncollected).sort((a, b) => a.ready_at - b.ready_at)
  return <Ready of={of} empty={x => !left(x).length && t('qk.none')}>{x => <><p className="max-w-prose text-sm text-soft">{t('qk.what')}</p><Table caption={t('qk.title')} rows={left(x)} id={r => r.id} cols={[{ at: 'lead', head: t('f.number'), cell: r => <To href={'/staff/orders/' + r.id}>{r.number}</To> }, { at: 'fact', head: t('qk.ready'), cell: r => dateTime(r.ready_at) }, { at: 'fact', head: t('qk.said'), cell: r => r.coming ? date(r.coming) : '–' }, { at: 'note', head: t('f.location'), cell: r => r.store },
    { at: 'end', head: '', cell: r => may(me, 'order.expect', r.location) && <Act op="order.expect" where={r.location} size="sm" label={t('qk.day')} shapes={{ day: dayOf() }} fixed={{ order: r.id }} about={t('qk.day.what')} done={of.reload} /> }]} /></>}</Ready>
}
