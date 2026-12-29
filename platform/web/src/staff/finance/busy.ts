/** Receipts in one hour of one day of the week. Monday is 0. */
export interface Hour { day: number; hour: number; n: number }
/** The hours to draw: from the first to the last with a sale on any day, without gaps. */
export const hoursOf = (of: Hour[]): number[] => { const h = of.map(x => x.hour); return h.length ? Array.from({ length: Math.max(...h) - Math.min(...h) + 1 }, (_, i) => Math.min(...h) + i) : [] }
/** The busiest hour. Of equal ones the first in the week. */
export const peak = (of: Hour[]): Hour | null => [...of].sort((a, b) => b.n - a.n || a.day - b.day || a.hour - b.hour)[0] ?? null
/** How strong a field is coloured, from 0 for nothing to 3 for the busiest third. */
export const level = (n: number, top: number): 0 | 1 | 2 | 3 => !n ? 0 : n * 3 > top * 2 ? 3 : n * 3 > top ? 2 : 1
