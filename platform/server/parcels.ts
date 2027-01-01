// Parcels that stand still: packed but not given to the courier, or with the courier for too long.
import { DAY } from './core.ts'

/** Days until somebody has to look, and until that is late. A courier calls every day, and a parcel on the road takes days by itself. */
const HERE = [1, 2], AWAY = [10, 14]
const past = (now: string, n: 0 | 1) => `(p.state IN ('packed','labelled') AND p.moved_at<=${now}-${HERE[n] * DAY} OR p.state='accepted' AND p.moved_at<=${now}-${AWAY[n] * DAY})`
/** SQL for such a parcel (p). `now` is the place of the present moment in the statement. */
export const slow = (now: string) => past(now, 0), overdue = (now: string) => past(now, 1)
