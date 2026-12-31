// Hours worked in one store in a month, added up for each person and set beside the plan.
import type { Ctx } from './bus.ts'
import { localDay, need } from './core.ts'
import type { Row } from './core.ts'
import { before } from './commands/chores.ts'
import { KEEP } from './commands/roster.ts'

const minutes = (hhmm: string) => +hhmm.slice(0, 2) * 60 + +hhmm.slice(3), step = (ym: string, n: number) => new Date(Date.UTC(+ym.slice(0, 4), +ym.slice(5) - 1 + n, 1)).toISOString().slice(0, 7)
/** Only days that are over count, on both sides, so that a month that still runs compares like with like. `only` limits it to one person's own hours. */
export async function monthHours(c: Ctx, at: string, tz: string, ym: string | undefined, only: string | null) {
  const last = before(localDay(tz, c.now), 1), newest = last.slice(0, 7), kept = before(localDay(tz, c.now), KEEP), /* The first month of which every day is still kept. */ oldest = kept.endsWith('-01') ? kept.slice(0, 7) : step(kept.slice(0, 7), 1), on = ym || newest
  need(/^2\d\d\d-(0[1-9]|1[0-2])$/.test(on) && on >= oldest && on <= newest, 'INPUT', 400, { field: 'ym' })
  const from = on + '-01', end = before(step(on, 1) + '-01', 1), to = end < last ? end : last
  const [worked, planned] = await Promise.all([
    c.db.all('SELECT a.staff,s.name,a.day,a.came,a.left_at,a.fixed_by FROM attendance a INDEXED BY attendance_place JOIN staff s ON s.id=a.staff WHERE a.entity=?1 AND a.location=?2 AND a.day>=?3 AND a.day<=?4 AND (?5 IS NULL OR a.staff=?5)', c.entity, at, from, to, only),
    c.db.all('SELECT r.staff,s.name,r.day,r.begins,r.until FROM roster r INDEXED BY roster_place JOIN staff s ON s.id=r.staff WHERE r.entity=?1 AND r.location=?2 AND r.day>=?3 AND r.day<=?4 AND (?5 IS NULL OR r.staff=?5)', c.entity, at, from, to, only)])
  const items = [...new Map([...planned, ...worked].map(r => [r.staff as string, r.name as string])).entries()].map(([staff, name]): Row => {
    const w = worked.filter(r => r.staff === staff), p = planned.filter(r => r.staff === staff), came = new Set(w.map(r => r.day))
    return { staff, name, days: came.size, minutes: w.reduce((a, r) => a + (r.left_at === null ? 0 : Math.round((r.left_at - r.came) / 60000)), 0), planned: p.reduce((a, r) => a + minutes(r.until) - minutes(r.begins), 0),
      missing: new Set(p.filter(r => !came.has(r.day)).map(r => r.day)).size, open: w.filter(r => r.left_at === null).length, fixed: w.filter(r => r.fixed_by).length }
  }).sort((a, b) => a.name.localeCompare(b.name) || (a.staff < b.staff ? -1 : 1))
  return { at, ym: on, from, to, older: on > oldest ? step(on, -1) : null, newer: on < newest ? step(on, 1) : null, items }
}
