// What it would cost to buy what the reorder list asks for, at the newest cost of each product, by supplier.
import type { Row } from './core.ts'
import type { Ctx } from './bus.ts'

const CAP = 300, LEADS = [7, 14, 21, 30, 45, 60, 90]
/** Units that another store can spare need no purchase. Goods whose newest lot was on consignment are paid for when they sell, and a product that never came has no cost to count with: both stand apart. */
export async function restock(c: Ctx, p: Record<string, string>) {
  const { views } = await import('./views.ts'), lead = LEADS.includes(+(p.lead ?? 21)) ? +(p.lead ?? 21) : 21
  // The same list as the buyer's, for the whole company. Who may read this has been checked for the whole company already.
  const list = (await views.reorder!.run(Object.create(c, { places: { value: () => null } }) as Ctx, { lead: String(lead) }) as Row).items as Row[]
  const by = new Map<string, Row>(); for (const r of list) { const n = r.suggest - r.elsewhere; if (n > 0) { const x = by.get(r.sku); if (x) x.units += n; else by.set(r.sku, { id: r.sku, name: r.name, kind: r.kind, volume_ul: r.volume_ul, code: r.code, units: n }) } }
  const lots = await c.db.all("SELECT sku,supplier,unit_cost,ownership,max(received_at) at FROM lot WHERE entity=?1 AND state<>'rejected' AND sku IN (SELECT value FROM json_each(?2)) GROUP BY sku", c.entity, JSON.stringify([...by.keys()]))
  const names = await c.db.all("SELECT id,json_extract(data,'$.legal_name') name FROM doc WHERE entity=? AND id IN (SELECT value FROM json_each(?))", c.entity, JSON.stringify([...new Set(lots.map(l => l.supplier).filter(Boolean))]))
  const all = [...by.values()].map((x): Row => { const l = lots.find(l => l.sku === x.id), how = !l ? 'unknown' : l.ownership === 'consignment' ? 'lent' : 'buy'; return { ...x, how, supplier: l?.supplier ?? null, supplier_name: names.find(n => n.id === l?.supplier)?.name ?? null, cost: how === 'buy' ? l!.unit_cost : null, amount: how === 'buy' ? l!.unit_cost * x.units : 0 } }).sort((a, b) => b.amount - a.amount || b.units - a.units || (a.id < b.id ? -1 : 1))
  const sum = (rows: Row[], k: string) => rows.reduce((a, r) => a + r[k], 0), buy = all.filter(r => r.how === 'buy'), apart = (how: string) => { const mine = all.filter(r => r.how === how); return { products: mine.length, units: sum(mine, 'units') } }
  const suppliers = [...new Set(buy.map(r => r.supplier as string | null))].map((id): Row => { const mine = buy.filter(r => r.supplier === id); return { id: id ?? '', name: mine[0]!.supplier_name, products: mine.length, units: sum(mine, 'units'), amount: sum(mine, 'amount') } }).sort((a, b) => b.amount - a.amount || (a.id < b.id ? -1 : 1))
  return { currency: c.actor.currency, lead, amount: sum(buy, 'amount'), units: sum(buy, 'units'), products: buy.length, lent: apart('lent'), unknown: apart('unknown'), suppliers, items: all.slice(0, CAP), over: Math.max(0, all.length - CAP) }
}
