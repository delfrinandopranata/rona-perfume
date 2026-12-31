// Every store side by side, as it is at this moment. A tap on a store opens its day.
import { useView } from '../../lib/api.ts'
import type { Row } from '../../lib/api.ts'
import { dateTime, money, num } from '../../lib/format.ts'
import { t } from '../../lib/lang.ts'
import { go } from '../../lib/router.tsx'
import { Badge, Notice, Ready, Table } from '../../ui/index.tsx'
import { Figures } from '../office/parts.tsx'

export function StoresNow() {
  const d = useView('storesnow', {}, 300)
  return <Ready of={d}>{x => { const rows = x.items as Row[], cash = (n: number) => money(n, x.currency), sum = (of: (r: Row) => number) => rows.reduce((a, r) => a + of(r), 0)
    if (!rows.length) return <Notice>{t('ck.nowhere')}</Notice>
    const state = (r: Row) => r.state === 'unknown' ? null : r.state === 'open' ? <Badge tone="good">{t('sn.open', { b: r.open[1] })}</Badge> : <Badge>{t('sn.' + r.state, { a: r.open?.[0] ?? '', b: r.open?.[1] ?? '' })}</Badge>
    return <><Figures items={[{ label: t('sn.sales'), value: cash(sum(r => r.sales)), sub: t('dg.tax') }, { label: t('dg.receipts'), value: num(sum(r => r.receipts)) }, { label: t('sn.there'), value: num(sum(r => r.there)) }, { label: t('sn.trading'), value: t('ck.of', { n: num(rows.filter(r => r.state === 'open').length), of: num(rows.length) }) }]} />
      <Table caption={t('sn.title')} rows={rows} id={r => r.id} onOpen={r => { localStorage.setItem('rona.place', r.id); go('/staff/day') }} cols={[{ at: 'lead', head: t('sx.store'), cell: r => r.name }, { at: 'side', head: t('sn.sales'), num: true, cell: r => <b>{cash(r.sales)}</b> },
        { at: 'note', head: t('sn.state'), cell: r => { const s = state(r), bad = r.stops.length > 0 || r.out.length > 0 || r.waiting > 0; return s || bad ? <span className="flex flex-wrap items-center gap-2">{s}{r.waiting > 0 && <Badge tone="warn">{t('ln.now', { n: num(r.waiting) })}</Badge>}{r.stops.map((v: string, n: number) => <Badge key={'s' + n} tone="bad">{t('sn.stops', { x: v })}</Badge>)}{r.out.map((v: string, n: number) => <Badge key={'o' + n} tone="warn">{t('sn.out', { x: v })}</Badge>)}</span> : null } },
        { at: 'fact', head: t('dg.receipts'), num: true, cell: r => num(r.receipts) }, { at: 'fact', head: t('dg.visitors'), num: true, cell: r => r.visitors ? num(r.visitors) : '–' }, { at: 'fact', head: t('sn.there'), num: true, cell: r => t(r.planned ? 'sn.of' : 'sn.free', { n: num(r.there), of: num(r.planned) }) }, { at: 'fact', head: t('sn.tills'), num: true, cell: r => num(r.tills) }, { at: 'fact', head: t('sn.tasks'), num: true, cell: r => r.due ? t('ck.of', { n: num(r.done), of: num(r.due) }) : '–' }]} />
      <p className="text-sm text-soft">{t('sn.at', { at: dateTime(d.at) })}</p></> }}</Ready>
}
