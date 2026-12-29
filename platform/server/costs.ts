// Which products got dearer or cheaper to buy in the last twelve months, and what that leaves of today's price.
// Goods on consignment have no purchase cost of their own, so they are left out.
import { DAY, dayIn } from './core.ts'
import type { Row } from './core.ts'
import type { Ctx } from './bus.ts'
import { CAME } from './store-views.ts'

const LOTS = 5000
/** The newest cost, the one before it, and the arrivals since the change. Lots come newest first. */
export function change(lots: Row[]) {
  const cost = lots[0]?.unit_cost ?? null, at = lots.findIndex(l => l.unit_cost !== cost); if (at < 0) return { cost, before: null, since: null, units: 0 }
  return { cost, before: lots[at]!.unit_cost as number, since: lots[at - 1]!.received_at as number, units: lots.slice(0, at).reduce((a, l) => a + Math.max(0, l.units), 0) }
}
export async function costs(c: Ctx) {
  const [lots, orders] = await Promise.all([
    c.db.all(`SELECT l.sku,l.supplier,l.unit_cost,l.received_at,${CAME} units FROM lot l INDEXED BY lot_recent WHERE l.entity=? AND l.received_at>? AND l.po IS NOT NULL AND l.ownership<>'consignment' AND l.state<>'rejected' ORDER BY l.received_at DESC,l.id DESC LIMIT ${LOTS + 1}`, c.entity, c.now - 365 * DAY),
    c.db.all("SELECT l.sku,l.unit_cost,p.number FROM po p JOIN po_line l ON l.po=p.id WHERE p.entity=? AND p.state='open' AND l.received<l.ordered ORDER BY p.number DESC", c.entity)])
  const by = new Map<string, Row[]>(); for (const l of lots.slice(0, LOTS)) { const x = by.get(l.sku); if (x) x.push(l); else by.set(l.sku, [l]) }
  const found = [...by].map(([sku, mine]): Row => { const x = change(mine), next = orders.find(o => o.sku === sku); return { sku, supplier: mine[0]!.supplier, ...x, next: next && next.unit_cost !== x.cost ? { cost: next.unit_cost, order: next.number } : null } }).filter(x => x.before !== null || x.next)
  const ids = JSON.stringify(found.map(x => x.sku)), [skus, suppliers, prices] = await Promise.all([
    c.db.all('SELECT k.id,k.kind,k.volume_ul,k.code,s.name FROM sku k JOIN scent s ON s.id=k.scent WHERE k.entity=? AND k.id IN (SELECT value FROM json_each(?))', c.entity, ids),
    c.db.all("SELECT id,json_extract(data,'$.legal_name') name FROM doc WHERE entity=? AND id IN (SELECT value FROM json_each(?))", c.entity, JSON.stringify([...new Set(found.map(x => x.supplier))])),
    // The price that holds everywhere. A store or channel may have its own beside it.
    c.db.all("SELECT sku,amount FROM price WHERE entity=?1 AND state='approved' AND location='*' AND channel='*' AND starts<=?3 AND (ends IS NULL OR ends>?3) AND sku IN (SELECT value FROM json_each(?2)) ORDER BY starts DESC,id DESC", c.entity, ids, c.now)])
  const items = found.map((x): Row => {
    const k = skus.find(s => s.id === x.sku)!, step = x.before === null ? 0 : x.cost - x.before
    return { id: x.sku, name: k.name, kind: k.kind, volume_ul: k.volume_ul, code: k.code, supplier: suppliers.find(s => s.id === x.supplier)?.name ?? null, cost: x.cost, before: x.before, rise: x.before ? Math.round(step / x.before * 10000) : null, since: x.since && dayIn(c.actor.market, x.since), units: x.units, extra: step * x.units, price: prices.find(p => p.sku === x.sku)?.amount ?? null, next: x.next }
  }).sort((a, b) => (b.rise ?? 0) - (a.rise ?? 0) || (a.name < b.name ? -1 : 1))
  return { currency: c.actor.currency, up: items.filter(i => i.before !== null && i.cost > i.before).length, down: items.filter(i => i.before !== null && i.cost < i.before).length, extra: items.reduce((a, i) => a + i.extra, 0), items, ...(lots.length > LOTS ? { more: true } : {}) }
}
