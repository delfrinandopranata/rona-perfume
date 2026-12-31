import { date, weekday } from '../../lib/format.ts'

/** "Thursday, 31 Dec 2026". */
export const named = (day: string) => `${weekday((new Date(day).getUTCDay() + 6) % 7, true)}, ${date(day)}`
const halves = Array.from({ length: 49 }, (_, n) => String(n >> 1).padStart(2, '0') + (n % 2 ? ':30' : ':00')), pick = (of: string[]) => of.map(v => ({ value: v, label: v }))
/** Half hours to begin at, and to end at. */
export const opening = pick(halves.slice(0, -1)), closing = pick(halves.slice(1))
