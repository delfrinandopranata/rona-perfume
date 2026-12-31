// Which scents guests came to smell on store visits, beside what the tills of those stores sold.
import type { Row } from './core.ts'
import type { Ctx } from './bus.ts'

/**
 * A visit counts once for a scent, and only a visit that was held. An adviser may leave the list of scents smelled empty, so a scent counts as asked for and not smelled only where the adviser noted others.
 * Units are bottles sold at the till in the same stores and days, to anybody. They do not say that a guest bought what they smelled.
 */
export async function cameFor(c: Ctx, from: string, to: string, at: { id: string; a: number; b: number }[]) {
  if (!at.length) return { visits: 0, noted: 0, items: [] }
  const held = `FROM slot s INDEXED BY slot_time JOIN json_each(?4) z ON z.value->>'id'=s.location CROSS JOIN booking b INDEXED BY booking_slot ON b.slot=s.id
    WHERE s.entity=?1 AND s.service IN ('consultation','refill') AND s.starts>=?2 AND s.starts<?3 AND s.starts>=z.value->>'a' AND s.starts<z.value->>'b' AND s.state='open' AND b.state='attended'`
  const args = [c.entity, Math.min(...at.map(x => x.a)), Math.max(...at.map(x => x.b)), JSON.stringify(at)]
  const [all, rows] = await Promise.all([
    c.db.one(`SELECT count(*) visits,COALESCE(sum(b.tried<>'[]'),0) noted ${held}`, ...args),
    c.db.all(`WITH v AS MATERIALIZED (SELECT b.id,b.smell,b.tried ${held} AND (b.smell<>'[]' OR b.tried<>'[]')),
      x AS (SELECT v.id,w.value scent,1 asked,0 tried,v.tried<>'[]' noted FROM v CROSS JOIN json_each(v.smell) w UNION ALL SELECT v.id,w.value,0,1,1 FROM v CROSS JOIN json_each(v.tried) w)
      SELECT scent id,sum(asked) asked,sum(tried) tried,sum(asked AND noted AND NOT tried) unmet FROM (SELECT id,scent,max(asked) asked,max(tried) tried,max(noted) noted FROM x GROUP BY 1,2) GROUP BY 1`, ...args)])
  if (!rows.length) return { ...all, items: [] }
  const ids = JSON.stringify(rows.map(r => r.id)), [names, sold] = await Promise.all([
    c.db.all('SELECT s.id,s.name,h.name house FROM json_each(?) w CROSS JOIN scent s ON s.id=w.value JOIN house h ON h.id=s.house', ids),
    c.db.all(`SELECT k.scent id,sum(l.fulfilled) units FROM orders o INDEXED BY orders_day CROSS JOIN order_line l ON l.order_id=o.id JOIN sku k ON k.id=l.sku WHERE o.entity=?1 AND o.day BETWEEN ?2 AND ?3 AND o.origin='pos' AND o.location IN (SELECT value->>'id' FROM json_each(?4)) AND l.fulfilled>0 AND k.kind IN ('bottle','partner') AND k.scent IN (SELECT value FROM json_each(?5)) GROUP BY 1`, c.entity, from, to, args[3], ids)])
  const units = new Map(sold.map(s => [s.id, s.units])), named = new Map(names.map(n => [n.id, n]))
  return { ...all, items: rows.map((r): Row => ({ ...r, name: named.get(r.id)?.name, house: named.get(r.id)?.house, sold: units.get(r.id) ?? 0 })).sort((a, b) => b.asked + b.tried - a.asked - a.tried || b.unmet - a.unmet || (a.name < b.name ? -1 : 1)) }
}
