// The week of a store on paper, for the wall: a line for each person, a column for each day.
import type { Row } from '../../lib/api.ts'
import { date, weekday } from '../../lib/format.ts'
import type { Span } from '../../lib/hours.ts'
import { t } from '../../lib/lang.ts'

const cell = 'border border-black px-1 py-1.5 align-top'
export function WeekSheet({ x, days }: { x: Row; days: string[] }) {
  const items = x.items as Row[], people = [...new Map(items.map(r => [r.staff, r.name])).entries()].sort((a, b) => a[1].localeCompare(b[1]))
  return <section className="hidden gap-3 text-black print:grid" aria-label={t('dy.sheet')}><h2 className="text-lg font-bold">{x.name}, {t('dy.week', { a: date(days[0]), b: date(days[6]) })}</h2>
    <table className="w-full table-fixed border-collapse text-xs tabular-nums"><thead><tr><th scope="col" className={cell + ' w-[16%] text-left'}>{t('f.staff')}</th>{days.map((d, n) => <th key={d} scope="col" className={cell}><span className="block">{weekday(n)}</span><span className="block font-normal">{+d.slice(8)}/{+d.slice(5, 7)}</span></th>)}</tr></thead>
      <tbody>{x.open && <tr>{[<th key="h" scope="row" className={cell + ' text-left font-normal'}>{t('dy.opens')}</th>, ...days.map((d, n) => { const o = x.open[n] as Span | null; return <td key={d} className={cell + ' text-center'}>{o ? `${o[0]}–${o[1]}` : t('oh.shut')}</td> })]}</tr>}
        {people.map(([staff, name]) => <tr key={staff} className="break-inside-avoid"><th scope="row" className={cell + ' text-left break-words'}>{name}</th>{days.map(d => <td key={d} className={cell + ' text-center'}>{items.filter(r => r.staff === staff && r.day === d).map(r => <span key={r.id} className="block">{r.begins}–{r.until}</span>)}</td>)}</tr>)}</tbody></table>
    {!people.length && <p>{t('dy.nobody')}</p>}</section>
}
