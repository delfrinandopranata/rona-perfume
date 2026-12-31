/** Receipts in one hour of one day of the week. Monday is 0. */
export interface Hour { day: number; hour: number; n: number }
/** The hours to draw: from the first to the last with a sale on any day, without gaps. */
export const hoursOf = (of: Hour[]): number[] => { const h = of.map(x => x.hour); return h.length ? Array.from({ length: Math.max(...h) - Math.min(...h) + 1 }, (_, i) => Math.min(...h) + i) : [] }
/** The busiest hour. Of equal ones the first in the week. */
export const peak = (of: Hour[]): Hour | null => [...of].sort((a, b) => b.n - a.n || a.day - b.day || a.hour - b.hour)[0] ?? null
/** How strong a field is coloured, from 0 for nothing to 3 for the busiest third. */
export const level = (n: number, top: number): 0 | 1 | 2 | 3 => !n ? 0 : n * 3 > top * 2 ? 3 : n * 3 > top ? 2 : 1
/** Fewer receipts than this on one day of the week, over the eight weeks, say nothing. */
export const ENOUGH = 8
/** The two hours in a row with the most receipts on one day of the week, or nothing while there are too few. Of equal ones the first. */
export function rush(of: Hour[], day: number): { from: number; n: number } | null {
  const at = Array.from({ length: 24 }, (_, h) => of.find(x => x.day === day && x.hour === h)?.n ?? 0); if (at.reduce((a, n) => a + n, 0) < ENOUGH) return null
  return at.slice(0, 23).map((n, from) => ({ from, n: n + at[from + 1] })).reduce((a, b) => b.n > a.n ? b : a)
}
/** The fewest people planned at any moment between two full hours. */
export function fewest(due: { begins: string; until: string }[], from: number, to: number): number {
  const clock = (h: number) => `${String(Math.floor(h)).padStart(2, '0')}:${h % 1 ? '30' : '00'}`
  return Math.min(...Array.from({ length: (to - from) * 2 }, (_, i) => clock(from + i / 2)).map(at => due.filter(r => r.begins <= at && r.until > at).length))
}
