// When people really worked: everybody says when they start and stop, and whoever leads the store corrects what was forgotten.
import { ChevronLeft, ChevronRight } from 'lucide-react'
import { useState } from 'react'
import type { Row } from '../../lib/api.ts'
import { date, dateTime, wall } from '../../lib/format.ts'
import { t } from '../../lib/lang.ts'
import { Badge, Button, Notice, Ready, Section } from '../../ui/index.tsx'
import { csv, download } from '../office/parts.tsx'
import { Act, ref, text, timeOf } from '../parts/index.tsx'
import { named } from './days.ts'
import { useStore } from './here.tsx'
import { HourSales } from './HourSales.tsx'
import { MonthHours, long } from './MonthHours.tsx'

const plus = (day: string, n: number) => new Date(Date.parse(day) + n * 86400000).toISOString().slice(0, 10), box = 'divide-y divide-line overflow-hidden rounded-lg border border-line bg-surface'
const mins = (of: string) => +of.slice(0, 2) * 60 + +of.slice(3), spent = (r: Row) => r.left_at ? Math.round((r.left_at - r.came) / 60000) : 0, sum = (of: number[]) => of.reduce((a, n) => a + n, 0)

export function Worked() {
  const [week, setWeek] = useState(''), { d, choose } = useStore('attendance', 60, { week })
  return <Ready of={d}>{x => { if (!x.places.length) return <Notice>{t('ck.nowhere')}</Notice>
    const items = x.items as Row[], planned = x.planned as Row[], tz = x.tz as string, clock = (at: number) => wall(at, tz).slice(11, 16), forgotten = new Set((x.forgotten as Row[]).map(r => r.id)), span = (a: number, b: number | null) => `${clock(a)}–${b ? clock(b) : '?'}`
    const people = [...new Map([...planned, ...items].map(r => [r.staff, r.name])).entries()].map(([staff, name]) => ({ staff, name, plan: planned.filter(r => r.staff === staff), work: items.filter(r => r.staff === staff) })).sort((a, b) => a.name.localeCompare(b.name))
    const fix = (r: Row) => x.leading && !r.own && <div className="flex flex-wrap"><Act op="attend.fix" where={x.at} size="sm" look="quiet" label={<>{t('hw.fix')}<span className="sr-only">: {r.name}, {named(r.day)}, {clock(r.came)}</span></>} title={t('hw.fix.title')} submit={t('save')} about={<><p className="font-bold break-words">{r.name}, {named(r.day)}</p><p className="mt-2">{t('hw.fix.what')}</p></>} shapes={{ came: timeOf(), left: timeOf() }} zone={() => tz} initial={{ came: r.came, ...(r.left_at ? { left: r.left_at } : {}) }} fixed={{ id: r.id }} done={d.reload} />
      <Act op="attend.drop" where={x.at} size="sm" look="quiet" label={<>{t('remove')}<span className="sr-only">: {r.name}, {named(r.day)}, {clock(r.came)}</span></>} title={t('hw.drop')} submit={t('hw.drop')} about={<><p className="font-bold break-words">{r.name}, {named(r.day)}, {span(r.came, r.left_at)}</p><p className="mt-2">{t('hw.drop.what')}</p></>} shapes={{ reason: text(300) }} fixed={{ id: r.id }} done={d.reload} /></div>
    const file = () => download(`rona-hours-${x.week}.csv`, csv(items.map(r => ({ [t('f.staff')]: r.name, [t('f.day')]: r.day, [t('f.came')]: clock(r.came), [t('f.left')]: r.left_at ? clock(r.left_at) : '', [t('hw.minutes')]: r.left_at ? spent(r) : '' }))))
    return <>{choose(x)}
      <Section title={t('hw.you')}><p>{x.now ? t('hw.on', { when: dateTime(x.now.came, x.now.tz), place: x.now.place }) : t('hw.off')}</p>
        <div>{x.now ? <Act key="stop" op="attend.stop" look="primary" label={t('hw.stop')} submit={t('hw.stop')} fixed={{ id: x.now.id }} done={d.reload} /> : <Act key="start" op="attend.start" look="primary" label={t('hw.start')} submit={t('hw.start')} about={<p className="font-bold">{(x.places as Row[]).find(p => p.id === x.at)?.name}</p>} fixed={{ location: x.at }} done={d.reload} />}</div></Section>
      {forgotten.size > 0 && <Section title={t('hw.forgot')}><p>{t('hw.forgot.what')}</p><ul className={box}>{(x.forgotten as Row[]).map(r => <li key={r.id} className="flex flex-wrap items-center justify-between gap-x-4 px-4 py-2"><div className="min-w-0 py-1"><p className="font-bold break-words">{r.name}</p><p>{t('hw.began', { when: dateTime(r.came, tz) })}</p></div>{fix(r)}</li>)}</ul></Section>}
      <div className="flex flex-wrap items-center gap-2"><Button size="sm" look="plain" onClick={() => setWeek(plus(x.week, -7))}><ChevronLeft aria-hidden className="size-4" />{t('dy.prev')}</Button>{x.week < x.day && plus(x.week, 7) <= x.day && <Button size="sm" look="plain" onClick={() => setWeek(plus(x.week, 7))}>{t('dy.next')}<ChevronRight aria-hidden className="size-4" /></Button>}</div>
      <Section title={t('dy.week', { a: date(x.week), b: date(plus(x.week, 6)) })}>{people.length ? <div className="grid gap-4">{people.map(p => <div key={p.staff} className={box}><div className="px-4 py-3"><h3 className="font-bold break-words">{p.name}</h3><p className="text-sm text-soft">{t(p.plan.length ? 'hw.sum' : 'hw.sum.free', { a: long(sum(p.work.map(spent))), b: long(sum(p.plan.map(r => mins(r.until) - mins(r.begins)))) })}</p></div>
        <ul className="divide-y divide-line">{[...new Set([...p.plan, ...p.work].map(r => r.day as string))].sort().map(day => { const plan = p.plan.filter(r => r.day === day), work = p.work.filter(r => r.day === day)
          return <li key={day} className="grid gap-x-3 px-4 py-2 sm:grid-cols-[13rem_minmax(0,1fr)]"><div className="py-1 sm:py-2.5"><p>{named(day)}</p>{plan.length > 0 && <p className="text-sm text-soft">{t('hw.planned', { x: plan.map(r => `${r.begins}–${r.until}`).join(', ') })}</p>}</div>
            {work.length ? <ul className="grid min-w-0">{work.map(r => <li key={r.id} className="flex min-h-11 flex-wrap items-center justify-between gap-x-3"><div className="min-w-0 flex-1 basis-40 py-1"><p className="flex flex-wrap items-center gap-x-3"><span className="tabular-nums">{r.left_at ? span(r.came, r.left_at) : clock(r.came)}</span>{r.left_at ? <span className="text-soft">{long(spent(r))}</span> : <Badge tone={Date.now() - r.came > 16 * 3600000 ? 'warn' : 'good'}>{t(Date.now() - r.came > 16 * 3600000 ? 'hw.open' : 'hw.busy')}</Badge>}</p>{r.fixed_by && <p className="text-sm break-words text-soft">{r.first_came ? t('hw.fixed', { name: r.fixed_by, x: span(r.first_came, r.first_left) }) : t('hw.wrote', { name: r.fixed_by })}</p>}</div>{fix(r)}</li>)}</ul> : day < x.day ? <p className="py-1 text-warn sm:py-2.5">{t('hw.none')}</p> : null}</li> })}</ul></div>)}</div> : <p className="text-soft">{t('hw.empty')}</p>}</Section>
      {x.gone?.length > 0 && <Section title={t('hw.gone')}><ul className={box}>{(x.gone as Row[]).map(r => <li key={r.id} className="px-4 py-3"><p className="font-bold break-words">{r.name}</p><p>{named(r.day)}, {span(r.came, r.left_at)}</p><p className="text-sm break-words text-soft">{t('hw.gone.by', { name: r.by, why: r.reason })}</p></li>)}</ul></Section>}
      <div className="flex flex-wrap gap-2">{x.leading && x.people.length > 0 && <Act op="attend.add" where={x.at} label={t('hw.add')} submit={t('save')} about={t('hw.add.what')} shapes={{ staff: ref(), came: timeOf(), left: timeOf() }} picks={{ staff: (x.people as Row[]).map(p => ({ value: p.id, label: p.name })) }} zone={() => tz} fixed={{ location: x.at }} done={d.reload} />}{items.length > 0 && <Button look="plain" onClick={file}>{t('hw.file')}</Button>}</div>
      <MonthHours key={'month' + x.at} at={x.at} leading={x.leading} />
      {x.leading && x.shop && <HourSales key={x.at} at={x.at} />}</> }}</Ready>
}
