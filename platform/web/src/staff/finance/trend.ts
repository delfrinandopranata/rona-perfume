export interface Sold { day: string; units: number; sales: number }
export interface Bar { from: string; to: string; units: number; sales: number }
/** One bar for each day. More than 62 days are put together in weeks, counted from the first day, so a bar stays wide enough to touch. */
export function bars(days: Sold[]): Bar[] {
  const step = days.length > 62 ? 7 : 1, out: Bar[] = []
  for (let i = 0; i < days.length; i += step) { const part = days.slice(i, i + step); out.push({ from: part[0].day, to: part.at(-1)!.day, units: part.reduce((a, d) => a + d.units, 0), sales: part.reduce((a, d) => a + d.sales, 0) }) }
  return out
}
/** The change in whole percent, or nothing when there was nothing before. */
export const change = (now: number, was: number) => was > 0 ? Math.round((now - was) / was * 100) : null
