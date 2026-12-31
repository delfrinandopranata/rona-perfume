import { weekday } from './format.ts'
import type { Span } from './hours.ts'

/** The week in as few lines as it takes: days in a row with the same hours share one. */
export const runs = (week: Span[]): { days: string; open: Span }[] => { const out: { from: number; to: number; open: Span }[] = []
  week.forEach((open, n) => { const last = out.at(-1); if (last && String(last.open) === String(open)) last.to = n; else out.push({ from: n, to: n, open }) })
  return out.map(r => ({ days: r.from === r.to ? weekday(r.from, true) : `${weekday(r.from, true)}–${weekday(r.to, true)}`, open: r.open })) }
