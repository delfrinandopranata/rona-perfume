// One day of a store on one page, to read before going home or to print.
import { ChevronLeft, ChevronRight } from 'lucide-react'
import { useState } from 'react'
import type { ReactNode } from 'react'
import type { Row } from '../../lib/api.ts'
import { money, num } from '../../lib/format.ts'
import { t, useLang } from '../../lib/lang.ts'
import { Badge, Button, Field, Input, Notice, Page, Ready, Section, Table } from '../../ui/index.tsx'
import { useUrl } from '../../lib/router.tsx'
import { useMe } from '../me.ts'
import { Figures } from '../office/parts.tsx'
import { Parts, partOf } from '../parts/index.tsx'
import { named } from './days.ts'
import { useStore } from './here.tsx'
import { Inspect } from './Inspect.tsx'
import { StoresNow } from './StoresNow.tsx'

const plus = (day: string, n: number) => new Date(Date.parse(day) + n * 86400000).toISOString().slice(0, 10)
const percent = (n: number) => new Intl.NumberFormat(undefined, { style: 'percent', maximumFractionDigits: 0 }).format(n)
const Lines = ({ of, side }: { of: Row[]; side?: (r: Row) => ReactNode }) => <ul className="divide-y divide-line rounded-lg border border-line bg-surface">{of.map(r => <li key={r.id} className="flex flex-wrap items-center justify-between gap-x-4 px-4 py-2 break-inside-avoid"><span className="min-w-0 flex-1 basis-48 break-words">{r.task ?? r.thing}{r.wrong && <span className="block text-sm text-soft">{r.wrong}</span>}</span>{side?.(r)}</li>)}</ul>

export default function DayReport() {
  useLang(); const me = useMe(), part = partOf(useUrl()), led = me.grants.filter(g => g.role === 'owner' || g.role === 'manager').map(g => g.location), many = led.includes('*') || new Set(led).size > 1
  return <Page title={t('nav.day')} lead={<span className="print:hidden">{t(part === 'stores' ? 'sn.lead' : part === 'check' ? 'iv.lead' : 'dg.lead')}</span>}><Parts base="/staff/day" on={part} label={t('nav.day')} items={[{ id: '', label: t('sn.one') }, ...(many ? [{ id: 'stores', label: t('sn.title') }] : []), { id: 'check', label: t('iv.title') }]} />{part === 'stores' ? many && <StoresNow /> : part === 'check' ? <Inspect /> : <OneDay />}</Page>
}
function OneDay() {
  const [day, setDay] = useState(''), { d, choose } = useStore('daypage', 0, { day })
  return <Ready of={d}>{x => { if (!x.places.length) return <Notice>{t('ck.nowhere')}</Notice>
    const cash = (n: number) => money(n, x.currency), s = x.sold as Row, share = x.visitors > 0 && s.receipts <= x.visitors ? percent(s.receipts / x.visitors) : ''
    return <><div className="no-print grid gap-3">{choose(x)}<div className="flex flex-wrap items-end gap-2"><Field label={t('ck.day')}><Input type="date" min={x.first} max={x.today} value={x.day} onChange={e => e.target.value && setDay(e.target.value)} /></Field>{x.day > x.first && <Button look="plain" onClick={() => setDay(plus(x.day, -1))}><ChevronLeft aria-hidden className="size-4" />{t('dg.prev')}</Button>}{x.day < x.today && <Button look="plain" onClick={() => setDay(plus(x.day, 1))}>{t('dg.next')}<ChevronRight aria-hidden className="size-4" /></Button>}<Button look="plain" onClick={() => window.print()}>{t('print')}</Button></div></div>
      <Section title={`${x.name}, ${named(x.day)}`}><Figures items={[{ label: t('dg.sales'), value: cash(s.sales), sub: t('dg.before', { n: cash(x.before.sales) }) }, { label: t('dg.receipts'), value: num(s.receipts), sub: s.receipts > 0 && t('dg.each', { n: cash(Math.round(s.sales / s.receipts)) }) }, { label: t('dg.units'), value: num(s.units), sub: t('dg.before', { n: num(x.before.units) }) }, { label: t('dg.visitors'), value: x.visitors ? num(x.visitors) : '–', sub: x.visitors ? share && `${t('vc.share')}: ${share}` : t('dg.uncounted') },
        { label: t('dg.worked'), value: num(Math.round(x.minutes / 6) / 10), sub: <>{t('dg.people', { n: num(x.people) })}{x.running > 0 && <span className="block">{t('dg.running', { n: num(x.running) })}</span>}{x.missing > 0 && <span className="block">{t('dg.missing', { n: num(x.missing) })}</span>}</> }, { label: t('dg.back'), value: cash(x.back) }]} /><p className="text-sm text-soft">{t('dg.tax')}</p></Section>
      <Section title={t('dg.best')}>{x.best.length ? <Table caption={t('dg.best')} rows={x.best as Row[]} id={r => r.id} cols={[{ at: 'lead', head: t('dg.product'), cell: r => <>{r.name}{r.volume_ul > 0 && <span className="text-soft"> {num(r.volume_ul / 1000)} ml</span>}</> }, { at: 'side', head: t('dg.units'), num: true, cell: r => <b>{num(r.units)}</b> }, { at: 'fact', head: t('dg.sales'), num: true, cell: r => cash(r.sales) }]} /> : <p className="text-soft">{t('dg.best.none')}</p>}</Section>
      <Section title={t('dg.tills')}>{x.shifts.length ? <Table caption={t('dg.tills')} rows={x.shifts as Row[]} id={r => r.id} cols={[{ at: 'lead', head: t('nav.till'), cell: r => r.till }, { at: 'side', head: t('ct.diff'), num: true, cell: r => r.state === 'open' ? <Badge tone="warn">{t('dg.open')}</Badge> : <b className={r.diff ? 'text-warn' : ''}>{cash(r.diff)}</b> }, { at: 'fact', head: t('sh.cashier'), cell: r => r.cashier }, { at: 'note', head: t('f.note'), cell: r => r.note }]} /> : <p className="text-soft">{t('dg.tills.none')}</p>}</Section>
      {x.tasks && <Section title={t('dg.tasks')}><p>{t('dg.tasks.of', { n: num(x.tasks.due - x.tasks.left.length), of: num(x.tasks.due) })}</p>{x.tasks.left.length > 0 && <Lines of={x.tasks.left} side={r => <span className="text-sm text-soft">{t('ck.' + r.part)}</span>} />}</Section>}
      {x.faults.length > 0 && <Section title={t('dg.faults')}><Lines of={x.faults} side={r => r.fixed ? <Badge tone="good">{t('dg.fixed')}</Badge> : !!r.stops && <Badge tone="bad">{t('dg.stops')}</Badge>} /></Section>}
      {x.short.length > 0 && <Section title={t('dg.short')}><Lines of={x.short} side={r => <span className="flex flex-wrap gap-2">{r.ordered_at && <Badge tone="good">{t('dg.ordered')}</Badge>}<Badge tone={r.level === 'out' ? 'bad' : 'warn'}>{t('dg.' + r.level)}</Badge></span>} /></Section>}
      {x.asked.length > 0 && <Section title={t('dg.asked')}><Lines of={x.asked} side={r => <span className="tabular-nums">{num(r.n)} ×</span>} /></Section>}</> }}</Ready>
}
