// What each month left over, from the booked entries: sales, the cost of the goods, fees and running costs.
import { useView } from '../../lib/api.ts'
import type { Row } from '../../lib/api.ts'
import { dayAt, money, percent, scale } from '../../lib/format.ts'
import { t, useLang } from '../../lib/lang.ts'
import { Badge, Button, Facts, Notice, Page, Ready, Section, Table } from '../../ui/index.tsx'
import { useMe } from '../me.ts'
import { Focus, csv, download } from '../office/parts.tsx'
import { To } from '../parts/index.tsx'
import { accountName, monthName } from './accounts.ts'

/** The sales a month needs before anything is left, beside a usual month and the one that runs now. */
function Even({ of: e, cash }: { of: Row; cash: (n: number) => string }) {
  const none = e.why === 'early' ? 'be.early' : e.why === 'costs' ? 'be.costs.none' : 'be.margin', gap = e.need === null ? 0 : e.need - e.sofar, one = (n: number, hot = false) => <span key="n" className={'whitespace-nowrap' + (hot ? ' font-bold text-bad' : '')}>{cash(n)}</span>
  return <Section title={t('be.title')}>{e.why ? <Notice>{t(none)}</Notice> : <><p className="max-w-prose text-sm text-soft">{t('be.what', { months: [...new Set([e.months.at(-1), e.months[0]])].map(m => monthName(m as string)).join(' – ') })}</p>
    <Facts items={[[t('be.need'), <b key="n" className="whitespace-nowrap">{cash(e.need)}</b>], [t('be.day'), one(Math.ceil(e.need * 12 / 365))], [t('be.usual'), one(e.usual, e.usual < e.need)], [t('be.costs'), one(e.costs)], [t('be.share'), <span key="n" className="whitespace-nowrap">{percent(Math.round(e.share / 10) * 10)}</span>], [t('be.sofar'), one(e.sofar)]]} />
    <p className="font-bold">{gap > 0 ? t('be.left', { n: cash(gap) }) : t('be.done')}</p></>}</Section>
}

const PARTS = ['sales', 'goods', 'gross', 'fees', 'running', 'result']
export default function Profit() {
  useLang(); const me = useMe(), d = useView('profit')
  return <Page title={t('nav.profit')} lead={t('pl.lead')}><Ready of={d}>{x => {
    const cash = (n: number) => money(n, x.currency), some = (n: number) => n ? cash(n) : '–', months = x.months as Row[], accounts = x.accounts as Row[], sum = x.total as Row, unit = scale(x.currency)
    if (!accounts.length) return <><Notice>{t('pl.none')}</Notice><div><To href="/staff/budget">{t('bg.title')}</To></div></>
    const file = () => download(`rona-profit-${me.market}-${dayAt()}.csv`, csv(months.map(m => ({ [t('pl.month')]: m.ym, ...Object.fromEntries(PARTS.map(k => [t('pl.' + k), m[k] / unit])), [t('pt.currency')]: x.currency }))))
    return <><Focus label={t('pl.year')} value={cash(sum.result)} hot={sum.result < 0} facts={[{ label: t('pl.sales'), value: cash(sum.sales) }, { label: t('pl.gross'), value: cash(sum.gross), ...(sum.sales > 0 ? { sub: t('pl.share', { n: percent(Math.round(sum.gross / sum.sales * 1000) * 10) }) } : {}) }, { label: t('pl.fees'), value: cash(sum.fees) }, { label: t('pl.running'), value: cash(sum.running) }]} />
      {!x.rent && <Notice tone="warn">{t('pl.norent')}</Notice>}{x.suspense !== 0 && <Notice>{t('pl.suspense', { n: cash(x.suspense) })}</Notice>}
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2"><To href={'/staff/profit/' + (months[1] ?? months[0])!.ym}>{t('mp.link')}</To><To href="/staff/budget">{t('bg.title')}</To><Button look="plain" size="sm" onClick={file}>{t('of.export')}</Button></div>
      <Section title={t('pl.months')}><Table caption={t('pl.months')} rows={months} id={m => m.ym} cols={[{ at: 'lead', head: t('pl.month'), cell: m => <><To href={'/staff/books?ym=' + m.ym}>{monthName(m.ym)}</To>{m.state !== 'closed' && <span className="block"><Badge>{t(m.state === 'now' ? 'pl.now' : 'pl.open')}</Badge></span>}</> }, ...PARTS.slice(0, 5).map(k => ({ head: t('pl.' + k), num: true, cell: (m: Row) => some(m[k]) })), { at: 'side', head: t('pl.result'), num: true, cell: m => <b className={m.result < 0 ? 'text-bad' : ''}>{cash(m.result)}</b> }]} /></Section>
      <Even of={x.even} cash={cash} />
      <Section title={t('pl.accounts')}><p className="max-w-prose text-sm text-soft">{t('pl.accounts.what')}</p><Table caption={t('pl.accounts')} rows={accounts} id={a => a.id} cols={[{ at: 'lead', head: t('pl.account'), cell: a => <>{accountName(a.id)}{accountName(a.id) !== t('pl.' + a.group) && <span className="block text-sm font-normal text-soft">{t('pl.' + a.group)}</span>}</> }, { at: 'side', head: t('pl.total'), num: true, cell: a => <b>{cash(a.total)}</b> }, { head: monthName(x.last), num: true, cell: a => some(a.last) }, { head: monthName(x.now), num: true, cell: a => some(a.now) }]} /></Section></> }}</Ready></Page>
}
