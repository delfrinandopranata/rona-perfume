// When a store has most to do at the till, so that enough people are there. Eight whole weeks, so every day of the week counts as often as the others.
import { useState } from 'react'
import { useView } from '../../lib/api.ts'
import type { Row } from '../../lib/api.ts'
import { date, num, weekday } from '../../lib/format.ts'
import { t } from '../../lib/lang.ts'
import { Button, Notice, Ready, Section, cn } from '../../ui/index.tsx'
import { Places } from '../parts/index.tsx'
import { hoursOf, level, peak } from './busy.ts'
import type { Hour } from './busy.ts'

const clock = (h: number) => String(h).padStart(2, '0'), week = [0, 1, 2, 3, 4, 5, 6], shade = ['text-soft', 'bg-wine/10', 'bg-wine/25', 'bg-wine text-paper']
/** Read only when somebody asks for it, because it goes through every receipt of eight weeks. */
export function Busy({ to }: { to: string }) {
  const [open, set] = useState(false)
  return <Section title={t('bz.title')}><p className="max-w-prose text-sm text-soft">{t('bz.what')}</p>{open ? <Hours to={to} /> : <Button look="plain" className="justify-self-start" onClick={() => set(true)}>{t('bz.show')}</Button>}</Section>
}
function Hours({ to }: { to: string }) {
  const d = useView('busy', { to }), [at, set] = useState('')
  return <Ready of={d}>{x => { const all = x.items as Row[], on = all.find(l => l.id === at) ?? all.find(l => l.hours.length) ?? all[0]; if (!on) return <Notice>{t('bz.none')}</Notice>
    return <>{all.length > 1 && <Places of={all.map(l => ({ value: l.id, label: l.name }))} value={on.id} onChange={v => set(v)} />}<Grid name={on.name} of={on.hours as Hour[]} from={x.from} to={x.to} /></> }}</Ready>
}
function Grid({ name, of, from, to }: { name: string; of: Hour[]; from: string; to: string }) {
  const top = peak(of), rows = hoursOf(of), n = (day: number, hour: number) => of.find(x => x.day === day && x.hour === hour)?.n ?? 0, span = `${date(from)} – ${date(to)}`
  if (!top) return <Notice>{t('bz.none')} {span}</Notice>
  return <><p><b>{t('bz.top', { day: weekday(top.day, true), from: clock(top.hour) + ':00', to: clock((top.hour + 1) % 24) + ':00' })}</b> · {t('bz.n', { n: num(top.n) })}</p>
    <table className="w-full max-w-2xl table-fixed border-separate border-spacing-0.5 text-center text-sm tabular-nums"><caption className="pb-2 text-left text-soft">{t('bz.of', { store: name, span })}</caption>
      <thead><tr><th scope="col" className="w-9 sm:w-14"><span className="sr-only">{t('bz.hour')}</span></th>{week.map(w => <th key={w} scope="col" className="py-1 font-bold">{weekday(w)}</th>)}</tr></thead>
      <tbody>{rows.map(h => <tr key={h}><th scope="row" className="font-normal text-soft">{clock(h)}</th>{week.map(w => <td key={w} className={cn('h-9 rounded-sm', shade[level(n(w, h), top.n)])}>{num(n(w, h))}</td>)}</tr>)}</tbody></table></>
}
