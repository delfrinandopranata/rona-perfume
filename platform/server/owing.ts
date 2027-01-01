// What still has to go back to the customer of an order and nobody has asked a refund for. It stands on the order, so a list finds it without going through old orders.
import type { Ctx } from './bus.ts'

const paid = "COALESCE((SELECT sum(t.amount) FROM tender t WHERE t.order_id=o.id AND t.state='confirmed'),0)"
const back = (which = '') => `COALESCE((SELECT sum(f.amount) FROM refund f WHERE f.order_id=o.id AND ${which}f.state<>'failed'),0)`
/** Every step that ends a paid order, takes units off, takes goods back or changes a refund calls this last. It never counts more than `refund.request` accepts, nor more than was paid. */
export function owing(c: Ctx, order: string) {
  c.add(`UPDATE orders SET owing=q.n,owing_at=CASE WHEN q.n>0 THEN COALESCE(owing_at,?2) END FROM (SELECT max(0,min(${paid}-${back()},
    max(0,CASE WHEN o.state IN ('cancelled','expired') THEN ${paid} ELSE COALESCE((SELECT sum(l.net-l.net*(l.qty-l.cancelled)/l.qty) FROM order_line l WHERE l.order_id=o.id),0) END-${back('f.rma IS NULL AND ')})
    +COALESCE((SELECT sum(max(0,r.value-${back('f.rma=r.id AND ')})) FROM rma r WHERE r.order_id=o.id AND r.state IN ('received','closed')),0))) n FROM orders o WHERE o.id=?1) q WHERE id=?1 AND pay<>'external' AND (q.n>0 OR owing>0)`, order, c.now)
}
/** The same for an order `o`, less what waits for a second person. `now` is the place of the present moment in the statement. */
export const unasked = (now: string) => `(o.owing-COALESCE((SELECT sum(json_extract(a.input,'$.amount')) FROM approval a WHERE a.entity=o.entity AND a.op='refund.request' AND a.state='pending' AND a.expires>${now} AND json_extract(a.input,'$.order')=o.id),0))`
