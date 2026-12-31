// What each kind of running cost may come to in a month, how much is spent, and what is left.
import { useView } from '../../lib/api.ts'
import type { Row } from '../../lib/api.ts'
import { money, num, percent, scale } from '../../lib/format.ts'
import { t, useLang } from '../../lib/lang.ts'
import { useKept } from '../../lib/router.tsx'
import { Badge, Button, Field, Notice, Page, Ready, Section, Select, Table } from '../../ui/index.tsx'
import { useMe } from '../me.ts'
import { Focus, csv, download } from '../office/parts.tsx'
import { Act, To, text, whole } from '../parts/index.tsx'
import { accountName, monthName } from './accounts.ts'

export default function Budget() {
  useLang(); const me = useMe(), [ym, set] = useKept('ym', ''), d = useView('budget', { ym: ym || undefined })
  return <Page title={t('bg.title')} lead={t('bg.lead')} action={<To href="/staff/profit">{t('nav.profit')}</To>}><Ready of={d}>{x => {
    const cash = (n: number) => <span className="whitespace-nowrap">{money(n, x.currency)}</span>, items = x.items as Row[], sum = x.total as Row, left = sum.budget - sum.spent, unit = scale(x.currency), live = x.ym === x.now
    const file = () => download(`rona-budget-${me.market}-${x.ym}.csv`, csv(items.map(r => ({ [t('pl.month')]: x.ym, [t('pl.account')]: accountName(r.id), [t('bg.budget')]: r.budget ? r.budget / unit : '', [t('bg.spent')]: r.spent / unit, [t('bg.left')]: r.budget ? (r.budget - r.spent) / unit : '', [t('pt.currency')]: x.currency }))))
    return <><Field label={t('pl.month')} className="max-w-xs"><Select value={x.ym} onChange={e => set(e.target.value)}>{[...new Set([x.ym as string, ...x.months as string[]])].sort().reverse().map(m => <option key={m} value={m}>{monthName(m)}</option>)}</Select></Field>
      {sum.budget ? <Focus label={t(left < 0 ? 'bg.over' : 'bg.left')} value={money(Math.abs(left), x.currency)} hot={left < 0} facts={[{ label: t('bg.budget'), value: money(sum.budget, x.currency) }, { label: t('bg.spent'), value: money(sum.spent, x.currency), sub: percent(Math.round(sum.spent * 1000 / sum.budget) * 10) }, ...(sum.unplanned ? [{ label: t('bg.unplanned'), value: money(sum.unplanned, x.currency) }] : [])]} /> : <Notice>{t('bg.none')}</Notice>}
      {live && <p className="text-sm text-soft">{t('bg.day', { n: num(x.day), of: num(x.days) })}</p>}
      <Section title={t('bg.costs')} action={<Button look="plain" size="sm" onClick={file}>{t('of.export')}</Button>}><p className="max-w-prose text-sm text-soft">{t('bg.what')}</p>
        <Table caption={t('bg.costs')} rows={items} id={r => r.id} cols={[{ at: 'lead', head: t('pl.account'), cell: r => <>{accountName(r.id)}{r.next && <span className="block text-sm font-normal text-soft">{r.next.amount ? t('bg.next', { month: monthName(r.next.since), amount: money(r.next.amount, x.currency) }) : t('bg.ends', { month: monthName(r.next.since) })}</span>}</> },
          { at: 'side', head: t('bg.left'), num: true, cell: r => !r.budget ? '–' : r.spent > r.budget ? <Badge tone="bad">{t('bg.overby', { amount: money(r.spent - r.budget, x.currency) })}</Badge> : <b>{cash(r.budget - r.spent)}</b> },
          { at: 'fact', head: t('bg.budget'), num: true, cell: r => r.budget ? cash(r.budget) : '–' }, { at: 'fact', head: t('bg.spent'), num: true, cell: r => r.spent ? <To href={`/staff/books/${x.ym}/${encodeURIComponent(r.id)}`}>{money(r.spent, x.currency)}</To> : cash(0) },
          { at: 'fact', head: t('bg.year', { year: x.ym.slice(0, 4) }), num: true, cell: r => r.ytd.budget ? <span className="whitespace-nowrap">{t('bg.of', { spent: money(r.ytd.spent, x.currency), budget: money(r.ytd.budget, x.currency) })}</span> : '–' },
          { at: 'end', head: '', cell: r => <Act op="budget.set" size="sm" label={t('bg.set')} title={t('bg.for', { cost: accountName(r.id) })} shapes={{ since: text(7), amount: whole(0) }} picks={{ since: (x.starts as string[]).map(m => ({ value: m, label: monthName(m) })) }} initial={{ since: x.now, ...(r.budget ? { amount: r.budget } : {}) }} hints={{ amount: t('bg.zero') }} fixed={{ account: r.id }} done={d.reload} /> }]} /></Section></> }}</Ready></Page>
}
