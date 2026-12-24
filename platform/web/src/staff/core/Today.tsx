import { useView } from '../../lib/api.ts'
import type { Row } from '../../lib/api.ts'
import { dateTime, money, num } from '../../lib/format.ts'
import { t, useLang } from '../../lib/lang.ts'
import { Page, Ready, Section, State, Table, cn } from '../../ui/index.tsx'
import { useMe } from '../me.ts'

export default function Today() {
  useLang(); const me = useMe(), d = useView('console', {}, 60)
  return <Page title={t('nav.today')} lead={t('td.lead')}><Ready of={d}>{c => {
    const facts: [string, string | number, boolean, string?][] = [['td.waiting', num(c.orders.waiting ?? 0), c.orders.waiting > 0, c.orders.oldest ? t('td.oldest', { at: dateTime(c.orders.oldest) }) : undefined], ['td.held', num(c.orders.held ?? 0), c.orders.held > 0], ['td.available', num(c.stock.available ?? 0), false], ['td.blocked', num(c.stock.blocked ?? 0), c.stock.blocked > 0]]
    if (c.oversell !== null) facts.push(['td.oversell', num(c.oversell), c.oversell > 0]); facts.push(['td.approvals', num(c.approvals), c.approvals > 0]); if (c.deposits !== null) facts.push(['td.deposits', money(c.deposits, me.currency), false])
    return <><dl className="grid grid-cols-2 gap-px overflow-hidden rounded-lg border border-line bg-surface md:grid-cols-4">{facts.map(([k, v, hot, sub]) => <div key={k} className="grid content-start gap-1 p-4 outline outline-line"><dt className="text-sm text-soft">{t(k)}</dt><dd className={cn('text-2xl font-bold tabular-nums', hot && 'text-wine')}>{v}{sub && <span className="block text-xs font-normal text-soft">{sub}</span>}</dd></div>)}</dl>
      {c.holds.length > 0 && <Section title={t('td.holds')}><Table caption={t('td.holds')} rows={c.holds as Row[]} id={r => r.scope + r.target + r.channel} cols={[{ head: t('f.kind'), cell: r => r.scope }, { head: t('f.subject'), cell: r => r.target }, { head: t('f.channels'), cell: r => r.channel }]} /></Section>}
      {c.channels.length > 0 && <Section title={t('td.channels')}><Table caption={t('td.channels')} rows={c.channels as Row[]} id={r => r.id} cols={[{ head: t('td.channels'), cell: r => r.route }, { head: t('td.shop'), cell: r => r.shop }, { head: t('td.mode'), cell: r => <State of={r.mode} /> }, { head: t('td.last'), cell: r => r.last_ok ? dateTime(r.last_ok) : t('td.never') }]} /></Section>}</>
  }}</Ready></Page>
}
