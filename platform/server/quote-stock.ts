// Whether a trade quote can be filled: what it still needs beside the goods in its own place, in other places and on order.
import type { Row } from './core.ts'
import type { Ctx, Role } from './bus.ts'
import { DAY, dayIn, need } from './core.ts'
import { quoteLines } from './commands/trade.ts'

const all: Role[] = ['manager', 'warehouse', 'buyer', 'finance', 'owner'], OPEN = ['draft', 'review', 'approved', 'accepted']
/** The first day by which so many more units should have come, or null when no supplier has named one. What came fills the earliest days. */
export function dayOf(orders: { received: number; schedule: string }[], units: number) {
  const due = orders.flatMap(o => { let had = o.received; return (JSON.parse(o.schedule) as { day: string; units: number }[]).sort((a, b) => a.day < b.day ? -1 : 1).flatMap(s => { const used = Math.min(had, s.units); had -= used; return s.units > used ? [{ day: s.day, units: s.units - used }] : [] }) }).sort((a, b) => a.day < b.day ? -1 : 1)
  let sum = 0; for (const d of due) if ((sum += d.units) >= units) return d.day
  return null
}
export async function quoteStock(c: Ctx, p: Record<string, string>) {
  const doc = await c.db.must('DOC', "SELECT state,expires,data FROM doc WHERE id=? AND entity=? AND kind='trade_quote'", p.id, c.entity), d = JSON.parse(doc.data) as Row; c.at(d.location, ...all)
  // Who sees quotes only once they are accepted sees their stock only then too.
  need(doc.state === 'accepted' || c.covers(['buyer', 'finance', 'owner', 'manager'], all), 'FORBIDDEN', 403); need(OPEN.includes(doc.state) && (doc.expires === null || doc.expires > c.now), 'TRANSITION')
  const lines = quoteLines(d), skus = JSON.stringify(lines.map(l => l.sku)), mine = 'IN (SELECT value FROM json_each(?2))'
  const [names, free, kept, road, orders, quotes, taken] = await Promise.all([
    c.db.all(`SELECT k.id,k.code,k.kind,k.volume_ul,s.name FROM sku k JOIN scent s ON s.id=k.scent WHERE k.entity=?1 AND k.id ${mine}`, c.entity, skus),
    c.db.all(`SELECT f.sku,f.location,f.qty FROM free_stock f JOIN location l ON l.id=f.location AND l.state='active' WHERE f.entity=?1 AND f.sku ${mine}`, c.entity, skus),
    c.db.all(`SELECT sku,location,sum(exposure) n FROM allocation WHERE entity=?1 AND sku ${mine} GROUP BY 1,2`, c.entity, skus),
    c.db.all(`SELECT l.sku,sum(s.qty) n FROM lot l CROSS JOIN stock s ON s.entity=l.entity AND s.lot=l.id WHERE l.entity=?1 AND l.sku ${mine} AND l.state='released' AND s.bucket='transit' AND s.location=?3 AND (l.expiry IS NULL OR l.expiry>?4) GROUP BY 1`, c.entity, skus, d.location, c.now + 30 * DAY),
    c.db.all(`SELECT l.sku,l.ordered,l.received,l.schedule FROM po p JOIN po_line l ON l.po=p.id WHERE p.entity=?1 AND p.state='open' AND l.received<l.ordered AND l.sku ${mine}`, c.entity, skus),
    c.db.all("SELECT id,data FROM doc WHERE entity=?1 AND kind='trade_quote' AND state='accepted' AND (expires IS NULL OR expires>?2) AND json_extract(data,'$.location')=?3 AND id<>?4", c.entity, c.now, d.location, p.id),
    // Parcels that wait for an address have no goods yet.
    c.db.all(`SELECT quote,sku,sum(CASE state WHEN 'reserved' THEN qty ELSE qty-back END) n FROM trade_parcel WHERE entity=?1 AND sku ${mine} AND state<>'held' AND NOT (state='purged' AND problem='RELEASED') GROUP BY 1,2`, c.entity, skus)])
  const open = (id: string, data: Row, sku: string) => Math.max(0, (quoteLines(data).find(l => l.sku === sku)?.qty ?? 0) - (taken.find(x => x.quote === id && x.sku === sku)?.n ?? 0)), ready = (r: Row) => Math.max(0, r.qty - (kept.find(k => k.sku === r.sku && k.location === r.location)?.n ?? 0))
  const items = lines.map(({ sku, qty }): Row => {
    const wants = open(p.id, d, sku), others = quotes.reduce((a, q) => a + open(q.id, JSON.parse(q.data), sku), 0), stock = free.filter(f => f.sku === sku), here = stock.filter(f => f.location === d.location).reduce((a, f) => a + ready(f), 0), away = stock.filter(f => f.location !== d.location).reduce((a, f) => a + ready(f), 0), coming = road.find(r => r.sku === sku)?.n ?? 0
    // Buyers who accepted first are served first, so their units come off before this quote is looked at.
    const lacks = Math.min(wants, Math.max(0, wants + others - here - coming)), ordered = orders.filter(o => o.sku === sku), due = ordered.reduce((a, o) => a + o.ordered - o.received, 0), rest = Math.max(0, lacks - away)
    return { ...names.find(k => k.id === sku), id: sku, qty, wants, others, here, coming, away, due, day: rest && due >= rest ? dayOf(ordered as never, rest) : null, lacks, way: !lacks ? null : !rest ? 'move' : due >= rest ? 'wait' : 'buy', buy: Math.max(0, rest - due) }
  }), rank = (x: Row) => ['buy', 'wait', 'move', null].indexOf(x.way)
  return { today: dayIn(c.actor.market, c.now), lead: d.lead_days, short: items.filter(x => x.lacks).length, done: items.every(x => !x.wants), items: items.sort((a, b) => rank(a) - rank(b) || b.lacks - a.lacks || (a.name < b.name ? -1 : a.name > b.name ? 1 : a.id < b.id ? -1 : 1)) }
}
