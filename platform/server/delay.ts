// The day that an order was promised for: whether it has passed, and a new one that the customer reads on their order page.
import { DAY, day, id, localDay, need, oneOf } from './core.ts'
import type { Row } from './core.ts'
import type { Ctx } from './bus.ts'
import { order } from './books.ts'
import { hoursOf, openOn } from './commands/hours.ts'

/** Why it takes another day. The customer reads it in their own language, so it is chosen and not written. */
export const causes = ['stock', 'label', 'courier', 'closed', 'other'] as const
/** As far as a new day may lie ahead. */
const AHEAD = 60
/** SQL for a paid order (o) that the store has not finished its part of: nothing is ready to collect and nothing left with a courier. */
export const unready = "o.state IN ('open','held') AND o.pay='paid' AND (o.fulfil='pickup' AND o.ready_at IS NULL OR o.fulfil='delivery' AND NOT EXISTS(SELECT 1 FROM parcel p WHERE p.order_id=o.id AND p.state NOT IN ('packed','labelled','label_unknown','cancelled')))"
/** What the customer was told last. */
export const delayOf = (o: Row): { at: number; was: string; cause: string } | null => ['open', 'held'].includes(o.state) ? JSON.parse(o.gift ?? '{}').delay ?? null : null
export const delay = {
  roles: ['warehouse', 'manager', 'care'] as ('warehouse' | 'manager' | 'care')[], input: { order: id, day, cause: oneOf(...causes) },
  async run(c: Ctx, i: Row) {
    const o = await order(c, i.order); c.at(o.location, 'warehouse', 'manager', 'care'); need(['pickup', 'delivery'].includes(o.fulfil) && ['open', 'held'].includes(o.state), 'ORDER_STATE'); need(o.pay === 'paid', 'UNPAID')
    const g = JSON.parse(o.gift ?? '{}'), at = (await c.db.one('SELECT tz FROM location WHERE id=?', o.location))!, today = localDay(at.tz, c.now); need(g.promise, 'ORDER_STATE'); need(i.day >= today && i.day <= localDay(at.tz, c.now + AHEAD * DAY) && i.day !== g.promise, 'NEW_DAY')
    if (o.fulfil === 'pickup') { const hours = hoursOf(await c.db.all('SELECT day,begins,until FROM open_hours WHERE entity=? AND location=?', c.entity, o.location), today); need(!hours || openOn(hours, i.day), 'NEW_DAY_SHUT') }
    c.object = o.id; c.guard('ORDER_READY', `EXISTS(SELECT 1 FROM orders o WHERE o.id=? AND ${unready})`, o.id)
    // A day on which the customer wanted to come before the goods are there no longer helps anyone. They choose again.
    c.add(`UPDATE orders SET gift=json_set(${g.coming && g.coming < i.day ? "json_remove(gift,'$.coming')" : 'gift'},'$.promise',?,'$.delay',json_object('at',CAST(? AS INTEGER),'was',?,'cause',?)) WHERE id=?`, i.day, c.now, g.promise, i.cause, o.id)
    return { id: o.id, day: i.day }
  }
}
