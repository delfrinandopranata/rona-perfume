// Paid orders that stand ready in a store and that nobody collects: which ones to ask about, and the day the customer named when asked.
import { DAY, day, id, need } from './core.ts'
import type { Row } from './core.ts'
import type { Ctx, Role } from './bus.ts'
import { order } from './books.ts'
import { comes, coming } from './coming.ts'

/** As many days as an order may stand ready before somebody asks. A named day counts instead, once it has passed. */
export const WAIT = 3
/** SQL for such an order (o). `now` and `today` are the places of the present moment and of the day in the statement. */
export const uncollected = (now: string, today: string) => `(o.state='open' AND o.fulfil='pickup' AND o.pay='paid' AND o.ready_at IS NOT NULL AND CASE WHEN json_extract(o.gift,'$.coming') IS NULL THEN o.ready_at<${now}-${WAIT * DAY} ELSE json_extract(o.gift,'$.coming')<${today} END)`
const who: Role[] = ['cashier', 'manager', 'care']
/** The customer said it to the store instead of on their order page. It is the same day, so they see it there and can change it. */
export const expect = {
  roles: who, input: { order: id, day },
  async run(c: Ctx, i: Row) {
    const o = await order(c, i.order); c.at(o.location, ...who); need(comes(o), 'COME_CLOSED'); need((await coming(c.db, o, c.now)).days.some(d => d.day === i.day), 'COME_DAY')
    c.object = o.id; c.guard('COME_CLOSED', "EXISTS(SELECT 1 FROM orders WHERE id=? AND state='open' AND pay='paid')", o.id)
    c.add("UPDATE orders SET gift=json_set(COALESCE(gift,'{}'),'$.coming',?) WHERE id=?", i.day, o.id); return { id: o.id, day: i.day }
  }
}
