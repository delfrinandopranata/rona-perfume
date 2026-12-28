/** The server takes this many times at once. */
export const most = 200
const mins = (x: string) => Number(x.slice(0, 2)) * 60 + Number(x.slice(3, 5)), two = (n: number) => String(n).padStart(2, '0')
/** Every start as the clock in the store shows it, such as "2026-12-28T10:00". Stops soon after the limit, so a wrong year cannot stall the page. */
export function hours(v: { from: string; to: string; week: number[]; first: string; last: string }, minutes: number): string[] {
  const out: string[] = [], [a, b] = [Date.parse(v.from), Date.parse(v.to)]; if (!(a <= b) || !v.first || !v.last || !(minutes > 0)) return out
  for (let d = a, n = 0; d <= b && n < 400 && out.length <= most; d += 86400000, n++) { const day = new Date(d); if (v.week.includes(day.getUTCDay())) for (let m = mins(v.first); m <= mins(v.last); m += minutes) out.push(`${day.toISOString().slice(0, 10)}T${two(Math.floor(m / 60))}:${two(m % 60)}`) }
  return out
}
