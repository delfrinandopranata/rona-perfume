// Who works when in a store, one week at a time. Whoever leads the store plans it, and everybody finds their own days on top.
import { CalendarPlus, ChevronLeft, ChevronRight, Printer } from 'lucide-react'
import { useState } from 'react'
import { useView } from '../../lib/api.ts'
import type { Row } from '../../lib/api.ts'
import { alone } from '../../lib/hours.ts'
import type { Span } from '../../lib/hours.ts'
import { date, num } from '../../lib/format.ts'
import { t, useLang } from '../../lib/lang.ts'
import { useUrl } from '../../lib/router.tsx'
import { Badge, Button, Notice, Page, Ready, Section, Table, problem } from '../../ui/index.tsx'
import { Act, Parts, partOf, ref, text } from '../parts/index.tsx'
import { fewest, rush } from '../finance/busy.ts'
import type { Hour } from '../finance/busy.ts'
import { download } from '../office/parts.tsx'
import { closing, named, opening } from './days.ts'
import { duty } from './duty.ts'
import type { Duty } from './duty.ts'
import { useStore } from './here.tsx'
import { Hours } from './Hours.tsx'
import { Asks, MyOff } from './Off.tsx'
import { News, Offer, Offers, Own } from './Offers.tsx'
import { WeekSheet } from './WeekSheet.tsx'
import { Worked } from './Worked.tsx'

const plus = (day: string, n: number) => new Date(Date.parse(day) + n * 86400000).toISOString().slice(0, 10)
const long = (r: Row) => { const [a, b] = [r.begins, r.until].map((v: string) => +v.slice(0, 2) + +v.slice(3) / 60); return b - a }

export default function Roster() {
  useLang(); const part = partOf(useUrl())
  return <Page title={t('nav.roster')} lead={<span className="print:hidden">{t(part === 'hours' ? 'oh.lead' : part === 'worked' ? 'hw.lead' : 'dy.lead')}</span>}><Parts base="/staff/roster" on={part} label={t('nav.roster')} items={[{ id: '', label: t('dy.plan') }, { id: 'worked', label: t('hw.title') }, { id: 'hours', label: t('oh.title') }]} />{part === 'hours' ? <Hours /> : part === 'worked' ? <Worked /> : <Plan />}</Page>
}
/** When the store sells most on this day of the week, and how many people are planned then. */
function Rush({ hours, day, due }: { hours: Hour[]; day: number; due: Row[] }) {
  const at = rush(hours, day); if (!at) return null
  const people = fewest(due as never, at.from, at.from + 2), each = at.n / 16
  return <p className={people ? 'text-sm text-soft' : 'text-sm text-warn'}>{t('dy.rush', { a: `${String(at.from).padStart(2, '0')}:00`, b: `${String(at.from + 2).padStart(2, '0')}:00`, n: num(each < 10 ? Math.round(each * 10) / 10 : Math.round(each)), p: people })}</p>
}
function Plan() {
  const url = useUrl(), [week, setWeek] = useState(() => new URLSearchParams(url.split('?')[1] ?? '').get('week') ?? ''), [busy, setBusy] = useState(false), /* It goes through every receipt of eight weeks, so it is read only when somebody asks. */ sold = useView('busy', {}, 0, busy), { d, choose } = useStore('roster', 0, { week })
  return <Ready of={d}>{x => { const hours = busy ? (sold.data?.items as Row[] | undefined)?.find(l => l.id === x.at)?.hours as Hour[] | undefined : undefined, items = x.items as Row[], mine = x.mine as Row[], many = x.places.length > 1
    if (!x.places.length) return <Notice>{t('ck.nowhere')}</Notice>
    const people = [...new Map(items.map(r => [r.staff, r.name])).entries()].map(([staff, name]) => { const own = items.filter(r => r.staff === staff); return { staff, name, days: new Set(own.map(r => r.day)).size, hours: own.reduce((a, r) => a + long(r), 0) } })
    const days = Array.from({ length: 7 }, (_, n) => plus(x.week, n)), save = () => download('rona-work-plan.ics', duty(mine as unknown as Duty[], { title: t('dy.cal.title'), about: t('dy.cal.about') }, Date.now()), 'text/calendar')
    return <><WeekSheet x={x} days={days} /><div className="no-print grid min-w-0 gap-5">{x.news && <News rows={x.news as Row[]} done={d.reload} />}<Section title={t('dy.mine')}>{mine.length ? <><Own rows={mine} many={many} done={d.reload} /><div className="flex flex-wrap items-center gap-x-4 gap-y-2"><Button size="sm" look="plain" onClick={save}><CalendarPlus aria-hidden className="size-4" />{t('dy.cal')}</Button><p className="min-w-0 flex-1 basis-56 text-sm text-soft">{t('dy.cal.what')}</p></div></> : <p className="text-soft">{t('dy.mine.none')}</p>}</Section>
      <MyOff rows={x.off as Row[]} done={d.reload} />
      {choose(x)}
      {x.offers.length > 0 && <Offers rows={x.offers as Row[]} where={x.at} done={d.reload} />}
      {x.leading && x.asks.length > 0 && <Asks rows={x.asks as Row[]} where={x.at} done={d.reload} />}
      <div className="flex flex-wrap items-center gap-2"><Button size="sm" look="plain" onClick={() => setWeek(plus(x.week, -7))}><ChevronLeft aria-hidden className="size-4" />{t('dy.prev')}</Button><Button size="sm" look="plain" onClick={() => setWeek(plus(x.week, 7))}>{t('dy.next')}<ChevronRight aria-hidden className="size-4" /></Button><Button size="sm" look="plain" onClick={() => window.print()}><Printer aria-hidden className="size-4" />{t('dy.print')}</Button>{x.leading && x.store && plus(x.week, 6) >= x.day && !sold.data && <Button size="sm" look="plain" busy={busy && !sold.error} onClick={() => busy ? sold.reload() : setBusy(true)}>{t('dy.rush.show')}</Button>}</div>
      {busy && sold.error && <Notice tone="bad">{problem(sold.error)}</Notice>}
      {x.leading && x.store && sold.data && !Array.from({ length: 7 }, (_, n) => rush(hours ?? [], n)).some(Boolean) && <p className="text-soft">{t('dy.rush.few')}</p>}
      <Section title={t('dy.week', { a: date(x.week), b: date(plus(x.week, 6)) })}><ul className="divide-y divide-line overflow-hidden rounded-lg border border-line bg-surface">{days.map((day, n) => { const due = items.filter(r => r.day === day), open = x.open?.[n] as Span | undefined, gaps = x.leading && day >= x.day && open ? alone(open, due as never) : [], plan = x.leading && day >= x.day, off = ((x.away ?? []) as Row[]).filter(r => r.first <= day && r.last >= day)
        return <li key={day} className="grid gap-2 px-4 py-3 sm:grid-cols-[13rem_minmax(0,1fr)_auto] sm:items-start"><div className="sm:py-2"><h3 className="font-bold">{named(day)}</h3>{open !== undefined && <p className="text-sm text-soft">{open ? t('oh.open', { a: open[0], b: open[1] }) : t('oh.shut')}</p>}</div>
          <div className="grid min-w-0">{due.length ? <ul className="grid">{due.map(r => <li key={r.id} className="flex min-h-11 flex-wrap items-center gap-x-3"><span className="flex min-w-0 flex-1 basis-56 flex-wrap gap-x-3"><span className="whitespace-nowrap tabular-nums">{r.begins}–{r.until}</span><span className="min-w-0 break-words">{r.name}</span>{plan && x.people.length < 300 && !(x.people as Row[]).some(p => p.id === r.staff) && <Badge tone="warn">{t('dy.left')}</Badge>}{!!r.offered && <Badge tone="warn">{t('dy.offered')}</Badge>}</span>{!!r.own && day >= x.day && !mine.some(m => m.id === r.id) && <Offer r={r} done={d.reload} />}
            {plan && <Act op="roster.edit" where={x.at} size="sm" look="quiet" label={<>{t('dy.edit')}<span className="sr-only">: {r.name}, {r.begins}</span></>} title={t('dy.edit')} submit={t('save')} about={<><p className="font-bold break-words">{r.name}, {named(day)}, {r.begins}–{r.until}</p><p className="mt-2">{t('dy.edit.what')}</p></>} shapes={{ begins: text(5), until: text(5) }} initial={{ begins: r.begins, until: r.until }} picks={{ begins: opening, until: closing }} fixed={{ id: r.id }} done={d.reload} />}
            {plan && <Act op="roster.drop" where={x.at} size="sm" look="quiet" label={<>{t('remove')}<span className="sr-only">: {r.name}, {r.begins}</span></>} title={t('dy.drop')} submit={t('dy.drop')} about={<p className="font-bold break-words">{r.name}, {named(day)}, {r.begins}–{r.until}</p>} fixed={{ id: r.id }} done={d.reload} />}</li>)}</ul> : open !== null && <p className="text-soft sm:py-2">{t('dy.nobody')}</p>}{open === null && due.length > 0 && day >= x.day && <p className="text-sm text-warn">{t('dy.shut')}</p>}{due.length > 0 && gaps.length > 0 && <p className="text-sm text-warn">{t('dy.gap', { x: gaps.map(g => `${g[0]}–${g[1]}`).join(', ') })}</p>}{x.leading && hours && open !== null && day >= x.day && <Rush hours={hours} day={(new Date(day).getUTCDay() + 6) % 7} due={due} />}{off.length > 0 && <p className="text-sm break-words text-soft">{t('do.away', { names: off.map(r => r.name).join(', ') })}</p>}</div>
          {plan && <div><Act op="roster.add" where={x.at} size="sm" label={<>{t('dy.add')}<span className="sr-only">: {named(day)}</span></>} title={t('dy.add')} submit={t('dy.add')} about={<p className="font-bold">{named(day)}</p>} shapes={{ staff: ref(), begins: text(5), until: text(5) }} picks={{ staff: (x.people as Row[]).map(p => ({ value: p.id, label: p.name })), begins: opening, until: closing }} fixed={{ location: x.at, day }} done={d.reload} /></div>}</li> })}</ul></Section>
      {x.leading && plus(x.week, 6) >= x.day && <div><Act op="roster.copy" where={x.at} label={t('dy.copy')} submit={t('dy.copy')} about={t('dy.copy.what')} fixed={{ location: x.at, week: x.week }} done={d.reload} /></div>}
      {x.leading && people.length > 0 && <Section title={t('dy.sum')}><Table caption={t('dy.sum')} rows={people} id={r => r.staff} cols={[{ at: 'lead', head: t('f.staff'), cell: r => r.name }, { at: 'side', head: t('dy.days'), num: true, cell: r => num(r.days) }, { at: 'side', head: t('dy.hours'), num: true, cell: r => num(r.hours) }]} /></Section>}</div></> }}</Ready>
}
