// Units that stand in a store or the warehouse and are not for sale: what each one waits for, and since when.
import { ground } from './core.ts'
import type { Row } from './core.ts'
import type { Ctx, Role } from './bus.ts'

const SHOWN = 300
/** The same units as "Stock on hold" on the start page: all of these states, and goods on the shelf whose lot may not be sold or ends too soon. */
const HELD = "s.bucket IN ('available','quarantine','damaged','recall','exception') AND s.qty>0 AND NOT (s.bucket='available' AND l.state='released' AND (l.expiry IS NULL OR l.expiry>unixepoch()*1000+2592000000))"
export const NEXT = `CASE WHEN s.bucket='exception' THEN 'find' WHEN s.bucket='recall' OR l.state='recalled' THEN 'recall'
  WHEN s.bucket='quarantine' AND EXISTS(SELECT 1 FROM rma r INDEXED BY rma_open CROSS JOIN movement b INDEXED BY movement_ref ON b.entity=r.entity AND b.ref=r.id AND b.reason='return' AND b.to_loc=s.location WHERE r.entity=s.entity AND r.state IN ('requested','received') AND r.state='received' AND r.lot=s.lot) THEN 'return'
  WHEN s.bucket='damaged' OR l.state='rejected' THEN 'away' WHEN l.state='quarantine' THEN 'check' WHEN l.state='held' THEN 'held' WHEN s.bucket='available' THEN 'late' ELSE 'look' END`

/** `at` is the filter of the places this person works in, on s.location, with ?2 as its value. */
export async function aside(c: Ctx, at: { sql: string; arg: string }, cost: boolean) {
  const rows = await c.db.all(`SELECT s.lot,s.location,n.name store,s.bucket,s.qty,l.code,l.ownership,l.unit_cost,k.kind,k.volume_ul,z.name,${ground('z')},${NEXT} next,
    CASE WHEN s.bucket<>'available' THEN (SELECT max(m.at) FROM movement m INDEXED BY movement_lot WHERE m.entity=s.entity AND m.lot=s.lot AND m.to_loc=s.location AND m.to_bucket=s.bucket) END since
    FROM location n CROSS JOIN stock s INDEXED BY stock_place ON s.entity=n.entity AND s.location=n.id JOIN lot l ON l.id=s.lot JOIN sku k ON k.id=l.sku JOIN scent z ON z.id=k.scent
    WHERE n.entity=?1 AND ${HELD} AND ${at.sql.replace('?', '?2')} ORDER BY since IS NULL,since,s.qty DESC,s.lot,s.location,s.bucket`, c.entity, at.arg)
  // Goods of a supplier are not the company's money.
  const items = rows.map(({ unit_cost, ...r }): Row => ({ ...r, ...(cost ? { value: r.ownership === 'consignment' ? 0 : unit_cost * r.qty } : {}) })), groups = new Map<string, Row>()
  for (const r of items) { const g = groups.get(r.next) ?? { id: r.next, units: 0, ...(cost ? { value: 0 } : {}) }; g.units += r.qty; if (cost) g.value += r.value; groups.set(r.next, g) }
  return { currency: c.actor.currency, units: items.reduce((a, r) => a + r.qty, 0), groups: [...groups.values()].sort((a, b) => b.units - a.units || (a.id < b.id ? -1 : 1)), items: items.slice(0, SHOWN), over: Math.max(0, items.length - SHOWN) }
}
export type Aside = Awaited<ReturnType<typeof aside>>
export const readers: Role[] = ['buyer', 'manager', 'owner', 'warehouse', 'finance']
