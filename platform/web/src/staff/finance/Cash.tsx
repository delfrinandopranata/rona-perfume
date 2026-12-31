// What has to be paid in the next eight weeks, week by week, and whether the money in the bank covers it.
import type { ReactNode } from 'react'
import { useView } from '../../lib/api.ts'
import type { Row } from '../../lib/api.ts'
import { date, dayAt, money, num, scale } from '../../lib/format.ts'
import { t, useLang } from '../../lib/lang.ts'
import { Button, Facts, Notice, Page, Ready, Section, Table } from '../../ui/index.tsx'
import { useMe } from '../me.ts'
import { accountName, monthName } from './accounts.ts'
import { Focus, csv, download } from '../office/parts.tsx'
import { To } from '../parts/index.tsx'
import { Restock } from './Restock.tsx'

/** Rent, salaries and the like: what the last full months cost, and what stays in the bank once the weeks ahead cost the same. */
function Usual({ of: u, cash }: { of: Row; cash: (n: number) => string }) {
  const costs = u.costs as Row[], months = u.months as string[]
  return <Section title={t('wk.u.title')} action={<To href="/staff/profit">{t('nav.profit')}</To>}>{!costs.length ? <Notice>{t(months.length ? 'wk.u.none' : 'wk.u.early')}</Notice> : <><p className="max-w-prose text-sm text-soft">{t('wk.u.what')}</p>
    <Table caption={t('wk.u.title')} rows={costs} id={r => r.id} cols={[{ at: 'lead', head: t('wk.u.cost'), cell: r => accountName(r.id) }, ...months.map((ym, i) => ({ head: monthName(ym), num: true, cell: (r: Row) => r.by[i] ? cash(r.by[i]) : '–' })), { at: 'side', head: t('wk.u.month'), num: true, cell: r => <b>{cash(r.month)}</b> }]} />
    <Facts items={[[t('wk.u.ahead'), <span key="n" className="whitespace-nowrap">{cash(u.ahead)}</span>], [t('wk.u.left'), <b key="n" className={'whitespace-nowrap' + (u.left < 0 ? ' text-bad' : '')}>{cash(u.left)}</b>]]} /></>}</Section>
}

export default function Cash() {
  useLang(); const me = useMe(), d = useView('cash')
  return <Page title={t('nav.cash')} lead={t('wk.lead')}><Ready of={d}>{x => {
    const cash = (n: number) => money(n, x.currency), some = (n: number) => n ? cash(n) : '–', rows = x.rows as Row[], items = x.items as Row[], open = x.open as Row[], week = (r: Row) => r.part === 'late' ? t('ow.late') : `${date(r.from)} – ${date(r.to)}`
    const file = () => download(`rona-payments-ahead-${me.market}-${dayAt()}.csv`, csv([...rows.map(r => ({ week: week(r), bills: r.bills, goods: r.goods, left: r.left }))].map(r => ({ [t('wk.week')]: r.week, [t('wk.bills')]: r.bills / scale(x.currency), [t('wk.goods')]: r.goods / scale(x.currency), [t('wk.left')]: r.left / scale(x.currency), [t('pt.currency')]: x.currency }))))
    return <>{x.short ? <Notice tone="warn">{x.short.from ? t('wk.short', { day: date(x.short.from), n: cash(x.short.gap) }) : t('wk.short.now', { n: cash(x.short.gap) })}</Notice> : x.usual.left < 0 ? <Notice tone="warn">{t('wk.u.short', { n: cash(-x.usual.left) })}</Notice> : null}
      <Focus label={t('wk.bank')} value={cash(x.bank)} hot={x.bank < 0} facts={[{ label: t('wk.out'), value: cash(x.out) }, { label: t('wk.left'), value: cash(x.left), hot: x.left < 0 }, ...(x.way ? [{ label: t('wk.way'), value: cash(x.way), sub: t('ow.apart') }] : []), ...(x.hand ? [{ label: t('wk.hand'), value: cash(x.hand), sub: t('ow.apart') }] : [])]} />
      {x.unplaced.n > 0 && <Notice>{t('wk.unplaced', { n: num(x.unplaced.n), sum: cash(x.unplaced.amount) })} <To href="/staff/payments?part=bank">{t('wk.place')}</To></Notice>}
      <Button look="plain" size="sm" className="justify-self-start" onClick={file}>{t('of.export')}</Button>
      <Section title={t('wk.weeks')}><p className="max-w-prose text-sm text-soft">{t('wk.weeks.what')}</p><Table caption={t('wk.weeks')} rows={rows} id={r => r.id} cols={[{ at: 'lead', head: t('wk.week'), cell: week }, { head: t('wk.bills'), num: true, cell: r => some(r.bills) }, { head: t('wk.goods'), num: true, cell: r => some(r.goods) }, { at: 'side', head: t('wk.left'), num: true, cell: r => <b className={r.left < 0 ? 'text-bad' : ''}>{cash(r.left)}</b> }]} /></Section>
      <Section title={t('wk.items')} action={<To href="/staff/partners?part=bills">{t('nav.partners')}</To>}>{items.length ? <Table caption={t('wk.items')} rows={items} id={r => r.id} cols={[{ at: 'lead', head: t('ow.supplier'), cell: r => <>{r.supplier ?? t('ow.unknown')}<span className="block text-sm font-normal text-soft">{t(r.of === 'bill' ? 'wk.bill' : 'wk.po', { n: r.number })}</span></> }, { at: 'note', head: t('wk.day'), cell: r => <>{date(r.day)}{r.late && <span className="block font-bold text-bad">{t(r.of === 'bill' ? 'ow.late' : 'wk.missed')}</span>}</> }, { at: 'side', head: t('wk.amount'), num: true, cell: r => <b>{cash(r.amount)}</b> }]} /> : <Notice>{t('wk.none')}</Notice>}{x.more && <p className="text-sm text-soft">{t('wk.more')}</p>}</Section>
      <Usual of={x.usual} cash={cash} />
      <Restock left={x.left} usual={x.usual.left} />
      {(open.length > 0 || x.later > 0) && <Section title={t('wk.open')}><p className="max-w-prose text-sm text-soft">{t('wk.open.what')}</p><Facts items={[...open.map(o => [t('wk.o.' + o.of), <span key="n" className="whitespace-nowrap">{cash(o.amount)}</span>] as [string, ReactNode]), ...(x.later ? [[t('wk.later', { day: date(x.until) }), <span key="n" className="whitespace-nowrap">{cash(x.later)}</span>] as [string, ReactNode]] : [])]} /></Section>}</> }}</Ready></Page>
}
