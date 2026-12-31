// Results for a span of days. Every figure opens the lines behind it, and gaps in coverage are named.
import { useState } from 'react'
import { useView } from '../../lib/api.ts'
import type { Row } from '../../lib/api.ts'
import { date, dateTime, money, num } from '../../lib/format.ts'
import { t, useLang } from '../../lib/lang.ts'
import { Link, go, useUrl } from '../../lib/router.tsx'
import { Badge, Button, Field, Input, Notice, Page, Ready, Section, Table } from '../../ui/index.tsx'
import { holds, useMe } from '../me.ts'
import { To } from '../parts/index.tsx'
import { Back } from './Back.tsx'
import { Busy } from './Busy.tsx'
import { Discounts } from './Discounts.tsx'
import { Visited } from './Visited.tsx'
import { Fresh } from './Fresh.tsx'
import { Goals } from './Goals.tsx'
import { Pairs } from './Pairs.tsx'
import { PaidBy } from './PaidBy.tsx'
import { PayCost } from './PayCost.tsx'
import { Range } from './Range.tsx'
import { Speed } from './Speed.tsx'
import { Stores } from './Stores.tsx'
import { Trend } from './Trend.tsx'
import { Unpaid } from './Unpaid.tsx'
import { Focus, Scent, csv, download, word } from '../office/parts.tsx'

export default function Performance() {
  useLang(); const me = useMe(), q = new URLSearchParams(useUrl().split('?')[1]), from = q.get('from') ?? '', to = q.get('to') ?? '', d = useView('report', { from, to })
  return <Page title={t('nav.performance')} lead={t('pf.lead')}><Ready of={d}>{r => {
    const lines = r.lines as Row[], sum = (k: string, l = lines) => l.reduce((a, x) => a + (x[k] ?? 0), 0), cost = lines.some(l => l.cost !== undefined), cash = (n: number) => money(n, r.currency), kinds = [...new Set(lines.map(l => l.channel as string))].map(c => ({ c, n: sum('sales', lines.filter(l => l.channel === c)), units: sum('units', lines.filter(l => l.channel === c)) })).sort((a, b) => b.n - a.n), top = Math.max(1, ...kinds.map(k => k.n)), drill = (c: string, h = '') => `/staff/performance/lines?${new URLSearchParams({ channel: c, house: h, from: r.from, to: r.to })}`, files = (r.coverage as Row[]).filter(c => c.source === 'files')
    return <><Span key={r.from + r.to} from={r.from} to={r.to} />{r.scope === 'outlets' && <Notice>{t('pf.outlets')}</Notice>}{files.length > 0 && <Notice tone="warn">{t('pf.files', { names: files.map(c => word('origin', c.channel)).join(', ') })}</Notice>}
      <Focus label={t('pf.sales')} value={cash(sum('sales'))} note={t('pf.tax.in', { n: cash(sum('tax')) })} facts={[{ label: t('pf.refunds'), value: cash(r.refunds) }, ...(cost ? [{ label: t('pf.contribution'), value: cash(sum('contribution')), hot: sum('contribution') < 0, sub: t('pf.contribution.sub') }] : []), { label: t('pf.conversion'), value: r.conversion.rate == null ? t('of.unavailable') : new Intl.NumberFormat(undefined, { style: 'percent', maximumFractionDigits: 1 }).format(r.conversion.rate), sub: t('pf.conversion.sub', { n: num(r.conversion.converted), of: num(r.conversion.delivered) }) }, ...(r.samplingCost != null ? [{ label: t('pf.testers'), value: cash(r.samplingCost) }] : []), { label: t('pf.stockouts'), value: num(r.stockouts), sub: t('pf.stockouts.sub', { n: num(r.stockouts_open) }), hot: r.stockouts_open > 0 }]} />
      <Trend key={'t' + r.from + r.to} from={r.from} to={r.to} />
      <Stores key={'x' + r.from + r.to} from={r.from} to={r.to} />
      <Goals key={'g' + r.to} ym={r.to.slice(0, 7)} />
      <Busy key={'b' + r.to} to={r.to} />
      <Pairs key={'p' + r.from + r.to} from={r.from} to={r.to} />
      <Range key={'r' + r.from + r.to} from={r.from} to={r.to} />
      <Fresh />
      <Back key={'c' + r.from + r.to} from={r.from} to={r.to} />
      <PaidBy key={'m' + r.from + r.to} from={r.from} to={r.to} />
      {holds(me, ['finance', 'owner']) && <PayCost key={'w' + r.from + r.to} from={r.from} to={r.to} />}
      <Discounts key={'d' + r.from + r.to} from={r.from} to={r.to} />
      <Speed key={'s' + r.from + r.to} from={r.from} to={r.to} />
      <Unpaid key={'u' + r.from + r.to} from={r.from} to={r.to} />
      <Visited key={'v' + r.from + r.to} from={r.from} to={r.to} />
      <Section title={t('pf.channels')}>{kinds.length ? <ul className="grid gap-1">{kinds.map(k => { const label = `${word('origin', k.c)}: ${cash(k.n)}, ${t('tr.units', { n: num(k.units) })}`; return <li key={k.c}><Link href={drill(k.c)} title={label} className="grid gap-x-4 gap-y-1 rounded-md px-2 py-2 hover:bg-wash sm:grid-cols-[9rem_1fr_10rem] sm:items-center"><span className="flex justify-between gap-4 text-sm font-bold text-wine underline underline-offset-4 sm:block">{word('origin', k.c)}<span className="text-ink no-underline tabular-nums sm:hidden">{cash(k.n)}</span></span><svg aria-hidden className="h-4 w-full"><rect width={Math.max(0.5, k.n / top * 100) + '%'} height="100%" rx="4" className="fill-wine" /><rect width="4" height="100%" className="fill-wine" /></svg><span className="hidden text-right text-sm tabular-nums sm:block">{cash(k.n)}</span></Link></li> })}</ul> : <p className="text-soft">{t('pf.none')}</p>}</Section>
      {lines.length > 0 && <Section title={t('pf.houses')} action={<Button look="plain" size="sm" onClick={() => download(`rona-${me.market}-${r.from}-${r.to}.csv`, csv(lines.map(l => ({ ...l, currency: r.currency }))))}>{t('of.export')}</Button>}><Table caption={t('pf.houses')} rows={lines} id={l => l.channel + l.house} onOpen={l => go(drill(l.channel, l.house))} cols={[{ head: t('f.channel'), cell: l => word('origin', l.channel) + ' · ' + l.house }, { head: t('f.qty'), num: true, cell: l => num(l.units) }, { head: t('pf.sales'), num: true, cell: l => cash(l.sales) }, { head: t('pf.tax'), num: true, cell: l => cash(l.tax) }, { head: t('pf.refunds'), num: true, cell: l => cash(l.returned) }, ...(cost ? [{ head: t('pf.cost'), num: true, cell: (l: Row) => cash(l.cost) }, { head: t('pf.contribution'), num: true, cell: (l: Row) => <b>{cash(l.contribution)}</b> }] : [])]} /></Section>}
      <div className="grid items-start gap-x-10 gap-y-5 lg:grid-cols-2">
        <Section title={t('pf.slow')}>{r.slow.length ? <Table caption={t('pf.slow')} rows={r.slow as Row[]} id={l => l.id} cols={[{ at: 'lead', head: t('f.sku'), cell: l => <Scent field={l.field}>{l.name}<span className="block text-sm font-normal text-soft">{l.lot}</span></Scent> }, { head: t('f.qty'), num: true, cell: l => num(l.qty) }, { at: 'side', head: t('pf.days'), num: true, cell: l => num(l.days) }, ...(cost || r.slow[0].cost !== undefined ? [{ head: t('pf.cost'), num: true, cell: (l: Row) => cash(l.cost) }] : [])]} /> : <p className="text-soft">{t('pf.slow.none')}</p>}</Section>
        <Section title={t('pf.ageing')}>{r.ageing.length ? <Table caption={t('pf.ageing')} rows={r.ageing as Row[]} id={o => o.id} cols={[{ at: 'lead', head: t('f.order'), cell: o => <To href={'/staff/orders/' + o.id}>{o.number}</To> }, { at: 'note', head: t('f.channel'), cell: o => word('origin', o.origin) }, { at: 'side', head: t('of.total'), num: true, cell: o => cash(o.total) }, { head: t('pf.days'), num: true, cell: o => num(o.days) }]} /> : <p className="text-soft">{t('pf.ageing.none')}</p>}</Section>
        {r.scope !== 'outlets' && <Section title={t('pf.payouts')}>{r.payoutsWaiting.length ? <Table caption={t('pf.payouts')} rows={r.payoutsWaiting as Row[]} id={p => p.id} cols={[{ at: 'lead', head: t('pf.statement'), cell: p => p.ext }, { at: 'note', head: t('of.day'), cell: p => date(p.day) }, { at: 'side', head: t('pf.waiting'), num: true, cell: p => cash(p.waiting) }, { head: t('pf.days'), num: true, cell: p => num(p.days) }]} /> : <p className="text-soft">{t('pf.payouts.none')}</p>}</Section>}
        <Section title={t('pf.coverage')}><Table caption={t('pf.coverage')} rows={r.coverage as Row[]} id={c => c.channel} cols={[{ at: 'lead', head: t('f.channel'), cell: c => word('origin', c.channel) }, { at: 'side', head: t('pf.source'), cell: c => <Badge tone={c.source === 'files' ? 'warn' : 'plain'}>{t('pf.source.' + c.source)}</Badge> }, { head: t('pf.last'), cell: c => c.source === 'own' ? t('pf.live') : c.last ? dateTime(c.last) : t('pf.never') }, { head: t('pf.fees'), cell: c => c.source === 'own' ? '–' : c.fees_to ? date(c.fees_to) : t('pf.never') }]} /></Section>
      </div></> }}</Ready></Page>
}
function Span({ from, to }: { from: string; to: string }) {
  const [a, setA] = useState(from), [b, setB] = useState(to), bad = !a || !b || a > b, back = (n: number) => new Date(Date.parse(to) - n * 86400000).toISOString().slice(0, 10)
  return <form className="flex flex-wrap items-end gap-3" onSubmit={e => { e.preventDefault(); if (!bad) go(`/staff/performance?from=${a}&to=${b}`, true) }}><Field label={t('of.from')} className="min-w-36 flex-1 sm:w-44 sm:flex-none"><Input type="date" value={a} onChange={e => setA(e.target.value)} /></Field><Field label={t('of.to')} className="min-w-36 flex-1 sm:w-44 sm:flex-none"><Input type="date" value={b} onChange={e => setB(e.target.value)} /></Field><Button type="submit" look="plain" disabled={bad}>{t('pf.apply')}</Button><span className="flex gap-1">{[7, 30, 90].map(n => <Button key={n} look="quiet" className="px-2" onClick={() => go(`/staff/performance?from=${back(n - 1)}&to=${to}`, true)}>{t('pf.days.n', { n })}</Button>)}</span></form>
}
