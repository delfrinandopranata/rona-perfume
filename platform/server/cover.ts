// How long the company's own stock lasts at the pace of the last 90 days, and the money in goods beyond the next 90.
import { DAY } from './core.ts'
import type { Row } from './core.ts'
import type { Ctx } from './bus.ts'
import { paceOf } from './store-views.ts'

const AHEAD = 90, YOUNG = 30, CAP = 300
/** Goods that wait for their check or are on the road will be for sale soon, so they count. What is reserved is sold, and goods of a supplier tie up no money. */
export async function cover(c: Ctx) {
  const rows = await c.db.all("SELECT l.sku,k.code,k.kind,k.volume_ul,z.name,sum(s.qty) units,sum(s.qty*l.unit_cost) value FROM location p CROSS JOIN stock s INDEXED BY stock_place ON s.entity=p.entity AND s.location=p.id AND s.bucket IN ('available','quarantine','transit') AND s.qty>0 JOIN lot l ON l.id=s.lot JOIN sku k ON k.id=l.sku JOIN scent z ON z.id=k.scent WHERE p.entity=? AND l.state IN ('released','quarantine') AND l.ownership<>'consignment' AND k.kind IN ('bottle','partner','vial','kit') GROUP BY l.sku", c.entity)
  const [pace, due] = await Promise.all([paceOf(c, rows.map(r => r.sku)), c.db.all("SELECT l.sku,sum(l.ordered-l.received) n FROM po p JOIN po_line l ON l.po=p.id WHERE p.entity=? AND p.state='open' AND l.received<l.ordered GROUP BY 1", c.entity)])
  const all = rows.map(({ sku, ...r }): Row => {
    const p = pace.get(sku)!, young = c.now - p.first < YOUNG * DAY, spare = young ? 0 : Math.max(0, r.units - Math.ceil(p.day * AHEAD))
    return { id: sku, ...r, sold: p.sold, young, weeks: p.sold ? Math.round(r.units / p.day / 7) : null, spare, tied: Math.round(r.value * spare / r.units), due: due.find(d => d.sku === sku)?.n ?? 0 }
  }).sort((a, b) => b.tied - a.tied || b.value - a.value || (a.id < b.id ? -1 : 1)), sum = (k: string) => all.reduce((a, r) => a + r[k], 0), value = sum('value')
  return { currency: c.actor.currency, value, tied: sum('tied'), products: all.filter(r => r.spare > 0).length, due: all.filter(r => r.spare > 0 && r.due > 0).length, items: all.slice(0, CAP), over: Math.max(0, all.length - CAP) }
}
