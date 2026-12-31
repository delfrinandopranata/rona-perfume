// Where the units of a recall are now. The recall's own lines say what was found when it began; this reads the stock as it stands.
import type { Row } from './core.ts'
import type { Ctx } from './bus.ts'

/** The lot and every set that was put together with it. */
export const covered = (lot: string) => `(WITH RECURSIVE a(id) AS (SELECT ${lot} UNION SELECT p.parent FROM lot_component p JOIN a ON a.id=p.child) SELECT id FROM a)`
/** The lot and everything that is inside it. A running recall of any of these covers the lot already. */
export const inside = (lot: string) => `(WITH RECURSIVE b(id) AS (SELECT ${lot} UNION SELECT p.child FROM lot_component p JOIN b ON b.id=p.parent) SELECT id FROM b)`
const HELD = "s.qty>0 AND s.bucket NOT IN ('sold','consumed','disposed','supplier_return')"
export const heldUnits = (entity: string, lot: string) => `COALESCE((SELECT sum(s.qty) FROM stock s WHERE s.entity=${entity} AND ${HELD} AND s.lot IN ${covered(lot)}),0)`

export interface Now { held: number; destroyed: number; returned: number; /** Each place that still holds units. */ rows: Row[] }
export async function recalled(c: Ctx, r: Row): Promise<Now> {
  const [rows, gone] = await Promise.all([
    c.db.all(`SELECT s.lot,l.code,s.location,s.bucket,s.qty FROM stock s JOIN lot l ON l.id=s.lot WHERE s.entity=?1 AND ${HELD} AND s.lot IN ${covered('?2')} ORDER BY l.code,s.location,s.bucket`, c.entity, r.lot),
    c.db.one(`SELECT COALESCE(sum(CASE WHEN m.to_bucket='disposed' THEN m.qty END),0) destroyed,COALESCE(sum(CASE WHEN m.to_bucket='supplier_return' THEN m.qty END),0) returned FROM movement m WHERE m.entity=?1 AND m.lot IN ${covered('?2')} AND m.at>=?3 AND m.to_bucket IN ('disposed','supplier_return')`, c.entity, r.lot, r.at)])
  return { held: rows.reduce((a, x) => a + x.qty, 0), destroyed: gone!.destroyed, returned: gone!.returned, rows }
}
