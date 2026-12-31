import { date, weekday } from '../../lib/format.ts'

/** "Thursday, 31 Dec 2026". */
export const named = (day: string) => `${weekday((new Date(day).getUTCDay() + 6) % 7, true)}, ${date(day)}`
