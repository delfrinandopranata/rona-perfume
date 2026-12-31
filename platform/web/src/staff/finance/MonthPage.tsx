// One month on one page, for whoever wants to read or print it: the result, what stood at its end, where and what was sold.
import { useView } from '../../lib/api.ts'
import type { Row } from '../../lib/api.ts'
import { money, num } from '../../lib/format.ts'
import { t, useLang } from '../../lib/lang.ts'
import { go } from '../../lib/router.tsx'
import { Button, Field, Notice, Page, Ready, Section, Select, Table } from '../../ui/index.tsx'
import { Figures, channel, skuName } from '../parts/index.tsx'
import { monthName } from './accounts.ts'

const LINES = ['sales', 'goods', 'gross', 'fees', 'running', 'result', 'orders', 'units', 'back'], SUMS = ['gross', 'result']
export default function MonthPage({ params }: { params: Record<string, string> }) {
  useLang(); const d = useView('monthpage', { ym: params.ym })
  if (!d.data) return <Page title={t('mp.title')}><Ready of={d}>{() => null}</Ready></Page>
  return <Ready of={d}>{x => { const books = x.books as Row[], cash = (n: number) => <span className="whitespace-nowrap">{money(n, x.currency)}</span>, name = (k: string) => k === 'back' ? t('mp.back') : ['orders', 'units'].includes(k) ? t('mp.' + k) : t('pl.' + k), show = (k: string, b: Row) => ['orders', 'units'].includes(k) ? num(b[k]) : cash(b[k])
    const pair = (lead: string, cell: (r: Row) => string) => [{ at: 'lead' as const, head: lead, cell }, { at: 'side' as const, head: t('mp.sold'), num: true, cell: (r: Row) => <b>{cash(r.sales)}</b> }, { at: 'fact' as const, head: t('mp.units'), num: true, cell: (r: Row) => num(r.units) }, ...(x.was ? [{ at: 'fact' as const, head: monthName(x.was), num: true, cell: (r: Row) => cash(r.was) }] : [])]
    return <Page title={monthName(x.ym)} lead={<>{t('mp.title')}<br />{x.seller}</>} action={<div className="no-print"><Button look="plain" onClick={() => print()}>{t('print')}</Button></div>}>
      <Field label={t('pl.month')} className="no-print max-w-xs"><Select value={x.ym} onChange={e => go('/staff/profit/' + e.target.value)}>{(x.months as string[]).map(m => <option key={m} value={m}>{monthName(m)}</option>)}</Select></Field>
      {x.none ? <Notice>{t('mp.none')}</Notice> : <div className="one-sheet grid gap-6">{x.state !== 'closed' && <Notice>{t(x.state === 'now' ? 'mp.now' : 'mp.open')}</Notice>}{x.suspense !== 0 && <Notice>{t('mp.suspense', { n: money(Math.abs(x.suspense), x.currency) })}</Notice>}
      <Section title={t('mp.result')}><Table whole caption={t('mp.result')} rows={LINES} id={k => k} cols={[{ at: 'lead', head: t('mp.what'), cell: k => SUMS.includes(k) ? <b>{name(k)}</b> : name(k) }, ...books.map((b, i) => ({ at: i ? 'fact' as const : 'side' as const, head: monthName(b.ym), num: true, cell: (k: string) => i ? show(k, b) : <b className={k === 'result' && b.result < 0 ? 'text-bad' : ''}>{show(k, b)}</b> }))]} /></Section>
      <Section title={t(x.state === 'now' ? 'mp.end.now' : 'mp.end')}><Figures items={[[t('mp.money'), cash(x.end.money)], [t('mp.stock'), cash(x.end.stock)], [t('mp.ours'), cash(x.end.ours)], [t('mp.theirs'), cash(x.end.theirs)]]} /></Section>
      <div className="grid gap-6 print:grid-cols-2">{x.channels.length > 0 && <Section title={t('mp.channels')}><Table whole caption={t('mp.channels')} rows={x.channels as Row[]} id={r => r.id} cols={pair(t('mp.channels'), r => channel(r.id))} /></Section>}
      {x.places.length > 0 && <Section title={t('mp.places')}><Table whole caption={t('mp.places')} rows={x.places as Row[]} id={r => r.id} cols={pair(t('f.location'), r => r.name)} /></Section>}
      {x.best.length > 0 && <Section title={t('mp.best')}><Table whole caption={t('mp.best')} rows={x.best as Row[]} id={r => r.id} cols={pair(t('f.name'), skuName)} /></Section>}
      {x.fell.length > 0 && <Section title={t('mp.fell')}><Table whole caption={t('mp.fell')} rows={x.fell as Row[]} id={r => r.id} cols={pair(t('f.name'), skuName)} /></Section>}</div>
      <p className="max-w-prose text-sm text-soft">{t('mp.note')}</p></div>}</Page> }}</Ready>
}
