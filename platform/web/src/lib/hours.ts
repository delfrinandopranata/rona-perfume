/** From and until, or nothing for a day on which a store is closed. */
export type Span = [string, string] | null
export interface Hours { week: Span[]; days: { day: string; open: Span }[] }
/** The hours of one date: its own when it has some, else those of its weekday. */
export const openOn = (h: Hours, day: string): Span => { const own = h.days.find(d => d.day === day); return own ? own.open : h.week[(new Date(day).getUTCDay() + 6) % 7] }
/** The parts of an open day in which nobody is planned. */
export function alone(open: [string, string], due: { begins: string; until: string }[]): [string, string][] {
  const out: [string, string][] = []; let at = open[0]
  for (const r of [...due].sort((a, b) => a.begins < b.begins ? -1 : 1)) { if (r.begins >= open[1]) break; if (r.begins > at) out.push([at, r.begins]); if (r.until > at) at = r.until }
  if (at < open[1]) out.push([at, open[1]]); return out
}
