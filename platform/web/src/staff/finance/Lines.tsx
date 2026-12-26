// The rows behind one figure of the performance report.
import { useView } from '../../lib/api.ts'
import type { Row } from '../../lib/api.ts'
import { date, money, num } from '../../lib/format.ts'
import { t, useLang } from '../../lib/lang.ts'
import { Link, useUrl } from '../../lib/router.tsx'
import { Button, Page, Ready, Table } from '../../ui/index.tsx'
import { csv, download, word } from '../office/parts.tsx'
import { To } from '../parts/index.tsx'

export default function Lines() {
  useLang(); const q = new URLSearchParams(useUrl().split('?')[1]), f = { channel: q.get('channel') ?? '', house: q.get('house') ?? '', from: q.get('from') ?? '', to: q.get('to') ?? '' }, d = useView('report.lines', f), trade = f.channel === 'trade'
  return <Page title={[f.channel && word('origin', f.channel), f.house].filter(Boolean).join(' · ') || t('nav.performance')} lead={<><Link href={`/staff/performance?from=${f.from}&to=${f.to}`} className="text-wine underline underline-offset-4">{t('nav.performance')}</Link> · {date(f.from)} – {date(f.to)}</>} action={d.data?.items.length ? <Button look="plain" onClick={() => download(`rona-${f.channel || 'all'}-${f.from}-${f.to}.csv`, csv((d.data!.items as Row[]).map(({ id: _, order_id: __, ...r }) => ({ ...r, currency: d.data!.currency }))))}>{t('of.export')}</Button> : undefined}><Ready of={d} empty={x => !x.items.length && t('pf.none')}>{x => <><Table caption={t('of.lines')} rows={x.items as Row[]} id={r => r.id} cols={[{ at: 'lead', head: trade ? t('tr.quote') : t('f.order'), cell: r => trade ? <To href={'/staff/trade/quotes/' + encodeURIComponent(r.number)}>{t('tr.quote.open')}</To> : <To href={'/staff/orders/' + r.order_id}>{r.number}</To> }, { at: 'note', head: t('of.day'), cell: r => date(r.day) }, { at: 'note', head: t('f.sku'), cell: r => r.name + ' · ' + r.code }, { at: 'fact', head: t('f.qty'), num: true, cell: r => num(r.units) }, ...(trade ? [] : [{ at: 'fact' as const, head: t('pf.returned'), num: true, cell: (r: Row) => num(r.returned) }]), { at: 'side', head: t('pf.sales'), num: true, cell: r => money(r.sales, x.currency) }, { at: 'fact', head: t('pf.tax'), num: true, cell: r => money(r.tax, x.currency) }, ...(x.items[0].cost !== undefined ? [{ at: 'fact' as const, head: t('pf.cost'), num: true, cell: (r: Row) => money(r.cost, x.currency) }] : [])]} />{x.items.length === 200 && <p className="text-sm text-soft">{t('pf.cut')}</p>}</>}</Ready></Page>
}
