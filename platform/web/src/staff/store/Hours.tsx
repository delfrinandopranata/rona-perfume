// When a store is open and where it is. The shop shows it to customers, and the work plan holds the team against it.
import { useState } from 'react'
import { useDo } from '../../lib/api.ts'
import type { Row } from '../../lib/api.ts'
import { date, num, weekday } from '../../lib/format.ts'
import { t } from '../../lib/lang.ts'
import { runs } from '../../lib/open.ts'
import type { Hours as Open, Span } from '../../lib/hours.ts'
import { Button, Dialog, Notice, Ready, Section, Select, problem } from '../../ui/index.tsx'
import { Act, To, dayOf, text, yes } from '../parts/index.tsx'
import { closing, named, opening } from './days.ts'
import { useStore } from './here.tsx'

const said = (o: Span) => o ? `${o[0]}–${o[1]}` : t('oh.shut'), box = 'divide-y divide-line overflow-hidden rounded-lg border border-line bg-surface', line = 'flex flex-wrap items-center justify-between gap-x-4 gap-y-1 px-4 py-2'

export function Hours() {
  const { d, choose } = useStore('hours')
  return <Ready of={d}>{x => { const h = x.hours as Open | null
    if (!x.places.length) return <Notice>{t('ck.nowhere')}</Notice>
    return <>{choose(x)}
      <Section title={t('oh.week')}>{h ? <ul className={box}>{runs(h.week).map(r => <li key={r.days} className={line}><span className="font-bold">{r.days}</span><span className="tabular-nums">{said(r.open)}</span></li>)}</ul> : <Notice>{t(x.store ? 'oh.none' : 'oh.none.depot')}</Notice>}
        {x.leading && <div><Week key={x.at} at={x.at} was={h?.week} done={d.reload} /></div>}</Section>
      {h && <Section title={t('oh.days')}>{h.days.length ? <ul className={box}>{h.days.map(r => <li key={r.day} className={line}><span className="font-bold">{named(r.day)}</span><span className="flex items-center gap-3"><span className="tabular-nums">{said(r.open)}</span>
          {x.leading && <Act op="hours.drop" size="sm" look="quiet" label={<>{t('remove')}<span className="sr-only">: {date(r.day)}</span></>} title={t('oh.drop')} submit={t('oh.drop')} about={<p className="font-bold">{named(r.day)}</p>} fixed={{ location: x.at, day: r.day }} done={d.reload} />}</span>{(x.meets as Row[]).filter(w => w.day === r.day).map(w => <div key={w.day} className="basis-full"><Notice tone="warn">{w.guests > 0 && <p>{t('oh.guests', { n: num(w.guests) })}{x.leading && <> <To href={`/staff/visits?at=${x.at}&day=${r.day}`}>{t('oh.guests.go')}</To></>}</p>}{w.orders > 0 && <p>{t('oh.orders', { n: num(w.orders) })}{x.leading && <> <To href="/staff/dispatch">{t('oh.orders.go')}</To></>}</p>}{w.staff > 0 && <p>{t('oh.staff', { n: num(w.staff) })}{x.leading && <> <To href={`/staff/roster?week=${r.day}`}>{t('oh.staff.go')}</To></>}</p>}</Notice></div>)}</li>)}</ul> : <p className="text-soft">{t('oh.days.none')}</p>}
        {x.leading && <div><Act op="hours.day" label={t('oh.add')} submit={t('oh.add')} about={t('oh.add.what')} shapes={{ day: dayOf(), shut: yes, begins: text(5, true), until: text(5, true) }} picks={{ begins: opening, until: closing }} fixed={{ location: x.at }} done={d.reload} /></div>}</Section>}
      <Section title={t('oh.where')}>{x.place ? <div className="grid gap-1"><p className="break-words">{x.place.street}</p>{x.place.near && <p className="break-words text-soft">{x.place.near}</p>}{x.place.phone && <p className="tabular-nums">{x.place.phone}</p>}</div> : <Notice>{t(x.store ? 'oh.where.none' : 'oh.where.depot')}</Notice>}
        {x.leading && <div><Act op="hours.place" label={t('oh.where.edit')} submit={t('save')} about={x.store ? t('oh.where.what') : undefined} shapes={{ street: text(200), near: text(160, true), phone: text(24, true) }} initial={x.place ? { street: x.place.street, near: x.place.near ?? '', phone: x.place.phone ?? '' } : undefined} fixed={{ location: x.at }} done={d.reload} /></div>}</Section></> }}</Ready>
}
function Week({ at, was, done }: { at: string; was?: Span[]; done: () => void }) {
  const [open, setOpen] = useState(false), [week, set] = useState<[string, string][]>([]), act = useDo((_: Row) => { setOpen(false); done() }), put = (n: number, v: [string, string]) => set(w => w.map((o, i) => i === n ? v : o))
  return <><Button look="plain" onClick={() => { act.clear(); set(was ? was.map(o => o ?? ['', '']) : Array.from({ length: 7 }, () => ['10:00', '22:00'])); setOpen(true) }}>{t('oh.edit')}</Button>
    <Dialog open={open} onClose={() => setOpen(false)} title={t('oh.edit')}><form className="grid gap-3" onSubmit={e => { e.preventDefault(); act.run('hours.week', { location: at, week: week.map(([a, b]) => a ? `${a}-${b}` : '') }) }}>
      {week.map(([a, b], n) => { const day = weekday(n, true); return <fieldset key={n} className="grid gap-1"><legend className="mb-1 text-sm font-bold">{day}</legend><div className="grid grid-cols-2 gap-2">
        <Select aria-label={`${day}: ${t('f.begins')}`} value={a} onChange={e => put(n, [e.target.value, e.target.value ? b || '22:00' : ''])}><option value="">{t('oh.shut')}</option>{opening.map(o => <option key={o.value}>{o.value}</option>)}</Select>
        {a && <Select aria-label={`${day}: ${t('f.until')}`} value={b} onChange={e => put(n, [a, e.target.value])}>{closing.map(o => <option key={o.value}>{o.value}</option>)}</Select>}</div></fieldset> })}
      {act.error && <Notice tone="bad">{problem(act.error)}</Notice>}<Button type="submit" busy={act.busy}>{t('save')}</Button></form></Dialog></>
}
