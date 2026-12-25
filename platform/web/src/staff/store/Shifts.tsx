import { useView } from '../../lib/api.ts'
import type { Row } from '../../lib/api.ts'
import { date, dateTime, money } from '../../lib/format.ts'
import { t, useLang } from '../../lib/lang.ts'
import { Badge, Notice, Page, Ready, Table } from '../../ui/index.tsx'
import { MonthStep } from '../finance/Path.tsx'
import { useMe } from '../me.ts'
import { Act, Row2, ref, text, useChoices, whole, why } from '../parts/index.tsx'

export default function Shifts() {
  useLang(); const me = useMe(), d = useView('shifts'), pick = useChoices()
  return <Page title={t('nav.shifts')} lead={t('sh.lead')} action={<Act op="till.save" label={t('sh.newtill')} shapes={{ location: ref(), name: text(60) }} picks={{ location: pick.places.filter(l => l.kind === 'store').map(l => ({ value: l.id, label: l.name })) }} done={d.reload} />}><MonthStep at="tills"><Ready of={d} empty={x => !x.items.length && t('sh.none')}>{x => <>{x.items.some((s: Row) => s.state === 'variance') && <Notice tone="warn">{t('sh.review')}</Notice>}<Table caption={t('nav.shifts')} rows={x.items as Row[]} id={r => r.id} cols={[{ at: 'note', head: t('f.day'), cell: r => date(r.day) }, { at: 'lead', head: t('nav.till'), cell: r => `${r.store} · ${r.till}` }, { at: 'note', head: t('sh.cashier'), cell: r => r.cashier }, { at: 'off', head: t('sh.closed'), cell: r => r.closed ? dateTime(r.closed) : '–' }, { at: 'fact', head: t('sh.expected'), cell: r => money(r.expected, me.currency), num: true }, { at: 'fact', head: t('ct.counted'), cell: r => money(r.counted, me.currency), num: true }, { at: 'fact', head: t('ct.diff'), num: true, cell: r => r.counted === null ? '–' : <b className={r.counted !== r.expected ? 'text-bad' : ''}>{money(r.counted - r.expected, me.currency)}</b> }, { at: 'off', head: t('sh.adjusted'), cell: r => r.adjusted ? money(r.adjusted, me.currency) : '–', num: true }, { at: 'side', head: 'Status', cell: r => <Badge tone={r.state === 'variance' ? 'bad' : r.state === 'open' ? 'warn' : 'good'}>{t('shift.' + r.state)}</Badge> }, { at: 'end', head: '', cell: r => <Row2>{r.state === 'variance' && (r.mine ? <Badge>{t('sh.mine')}</Badge> : <Act op="shift.approve" size="sm" label={t('sh.accept')} shapes={why} fixed={{ shift: r.id }} about={t('sh.accept.what', { amount: money(r.counted - r.expected, me.currency) })} done={d.reload} />)}{r.state === 'sealed' && <Act op="shift.adjust" size="sm" label={t('sh.adjust')} shapes={{ amount: whole(-10000000000), reason: text() }} fixed={{ shift: r.id }} about={t('sh.adjust.what')} done={d.reload} />}</Row2> }]} /></>}</Ready></MonthStep></Page>
}
