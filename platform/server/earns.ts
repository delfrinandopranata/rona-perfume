// What the money in stock earns: the profit of the last 90 days beside the cost of the company's own goods on hand.
import { DAY } from './core.ts'
import type { Row } from './core.ts'
import type { Ctx } from './bus.ts'

const DAYS = 90, YOUNG = 30, CAP = 300
const share = (earned: number, value: number) => value > 0 ? Math.round(earned * 10000 / value) : null
/** Discovery sets are sold as sets but lie in stock as vials, so per brand the two are one line. Goods of a supplier tie up no money: neither their stock nor their profit counts. */
export async function earns(c: Ctx) {
  const since = c.now - DAYS * DAY, group = "CASE WHEN k.kind IN ('vial','kit') THEN 'set:'||z.house ELSE k.id END"
  const [stock, sold, came] = await Promise.all([
    c.db.all(`SELECT ${group} id,sum(s.qty) units,sum(s.qty*l.unit_cost) value FROM location p CROSS JOIN stock s INDEXED BY stock_place ON s.entity=p.entity AND s.location=p.id AND s.bucket IN ('available','quarantine','transit') AND s.qty>0 JOIN lot l ON l.id=s.lot JOIN sku k ON k.id=l.sku JOIN scent z ON z.id=k.scent WHERE p.entity=? AND l.state IN ('released','quarantine') AND l.ownership<>'consignment' AND k.kind IN ('bottle','partner','vial','kit') GROUP BY 1`, c.entity),
    // What came back is taken off in proportion, with its cost. A line that also took goods of a supplier counts for the company's part only.
    c.db.all(`WITH x AS MATERIALIZED (SELECT l.id,l.sku,l.qty,l.fulfilled,l.fulfilled-l.returned kept,l.net-l.tax net,sum(q.qty) n,sum(CASE WHEN t.ownership<>'consignment' THEN q.qty ELSE 0 END) own,sum(CASE WHEN t.ownership<>'consignment' THEN q.qty*t.unit_cost ELSE 0 END) cost FROM orders o INDEXED BY orders_recent CROSS JOIN order_line l ON l.order_id=o.id CROSS JOIN hold q ON q.order_id=o.id AND q.line=l.id AND q.state='done' AND q.qty>0 JOIN lot t ON t.id=q.lot WHERE o.entity=?1 AND o.at>?2 AND l.fulfilled>l.returned GROUP BY l.id)
      SELECT ${group} id,sum(x.kept*x.own/x.n) sold,sum(x.net*x.kept*x.own/(x.qty*x.n)) sales,sum(x.cost*x.kept/x.fulfilled) cost FROM x JOIN sku k ON k.id=x.sku JOIN scent z ON z.id=k.scent WHERE x.own>0 AND k.kind IN ('bottle','partner','vial','kit') GROUP BY 1`, c.entity, since),
    c.db.all(`SELECT ${group} id,min(l.received_at) at FROM lot l JOIN sku k ON k.id=l.sku JOIN scent z ON z.id=k.scent WHERE l.entity=? GROUP BY 1`, c.entity)])
  const ids = [...new Set([...stock, ...sold].map(r => r.id as string))], names = new Map((await c.db.all(`SELECT ${group} id,z.house,h.name house_name,k.code,k.kind,k.volume_ul,z.name FROM sku k JOIN scent z ON z.id=k.scent JOIN house h ON h.id=z.house WHERE k.entity=?1 AND ${group} IN (SELECT value FROM json_each(?2)) GROUP BY 1`, c.entity, JSON.stringify(ids))).map(r => [r.id as string, r]))
  const all = ids.map((id): Row => {
    const s = stock.find(r => r.id === id), w = sold.find(r => r.id === id), value = s?.value ?? 0, earned = (w?.sales ?? 0) - (w?.cost ?? 0)
    return { ...names.get(id)!, set: id.startsWith('set:'), units: s?.units ?? 0, value, sold: w?.sold ?? 0, sales: w?.sales ?? 0, earned, share: share(earned, value), young: c.now - (came.find(r => r.id === id)?.at ?? 0) < YOUNG * DAY }
  }), of = (rows: Row[]) => { const sum = (k: string) => rows.reduce((a, r) => a + r[k], 0), value = sum('value'), earned = sum('earned'); return { units: sum('units'), value, sales: sum('sales'), earned, share: share(earned, value) } }
  const total = of(all), rate = total.value > 0 ? total.earned / total.value : 0
  // First what falls furthest behind the average of all stock, in money. Goods that just came in had no time to earn, and sold-out ones tie up nothing.
  const behind = (r: Row) => r.value * rate - r.earned, last = (r: Row) => !r.value ? 2 : r.young ? 1 : 0, items = all.sort((a, b) => last(a) - last(b) || behind(b) - behind(a) || (a.id < b.id ? -1 : 1))
  const houses = [...new Set(all.map(r => r.house as string))].map((id): Row => { const mine = all.filter(r => r.house === id); return { id, name: mine[0]!.house_name, ...of(mine) } }).sort((a, b) => b.value - a.value || (a.id < b.id ? -1 : 1))
  return { currency: c.actor.currency, days: DAYS, total, houses, items: items.slice(0, CAP).map(({ house: _h, ...r }): Row => ({ ...r, behind: !r.young && r.value > 0 && behind(r) > 0 })), over: Math.max(0, items.length - CAP) }
}
