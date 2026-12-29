// What a price leaves once the tax and the goods are paid for. The page of one product and the list of all prices use the same sum.
import type { Row } from './core.ts'
import type { Ctx } from './bus.ts'
import { bp } from './core.ts'
import { owed } from './books.ts'
import { marketDay } from './commands/finance.ts'
import { stages } from './policy.ts'

export interface Rule { rate: number; inclusive: boolean }
/** The approved tax rule in force today, or on another day, for each tax class. */
export async function rulesToday(c: Ctx, day = marketDay(c)) {
  const m = new Map<string, Rule>()
  for (const r of await c.db.all("SELECT json_extract(data,'$.tax_class') k,json_extract(data,'$.rate_bp') rate,json_extract(data,'$.inclusive') inclusive FROM doc WHERE entity=? AND kind='tax' AND state='approved' AND json_extract(data,'$.starts')<=? ORDER BY json_extract(data,'$.starts')", c.entity, day)) m.set(r.k, { rate: r.rate, inclusive: !!r.inclusive })
  return m
}
/** What the customer pays, the tax in it, the goods and the rest, rounded as a sale does. A part nobody knows stays open instead of counting as nothing. */
export function remains(price: number, lot: Row | null | undefined, rule: Rule | undefined, qty = 1) {
  const pays = rule && !rule.inclusive ? price + bp(price, rule.rate) : price, tax = !rule ? null : rule.inclusive ? price - Math.floor((price * 10000 + (10000 + rule.rate) / 2) / (10000 + rule.rate)) : pays - price
  // The owner of goods on consignment gets a share of what is left after tax, as in the books.
  const cost = !lot || (lot.commission_bp && tax === null) ? null : owed(lot, qty, pays - (tax ?? 0)).amount
  return { pays, tax, cost, left: tax === null || cost === null ? null : pays - tax - cost }
}
/** Marketplace fees come from the payout, not from a rule, so a price for one marketplace is shown before them. */
export const feesOpen = (channel: string) => !['*', 'web', 'pos', 'trade'].includes(channel)
export const CAP = 300
/** Every product on sale with its prices in force at a moment, the lot that stands for the goods that come next (the newest) and its tax rule. */
export async function priced(c: Ctx, at = c.now, day = marketDay(c)) {
  const [skus, prices, lots, rules, places] = await Promise.all([
    c.db.all("SELECT k.id,k.code,k.kind,k.volume_ul,k.tax_class,s.name FROM sku k JOIN scent s ON s.id=k.scent WHERE k.entity=? AND k.state='active' AND k.kind IN ('bottle','partner','vial','kit')", c.entity),
    c.db.all("SELECT id,sku,location,channel,amount,starts,ends,state FROM price WHERE entity=?1 AND state='approved' AND starts<=?2 AND (ends IS NULL OR ends>?2) ORDER BY starts DESC,id DESC", c.entity, at),
    c.db.all("SELECT sku,unit_cost,commission_bp FROM (SELECT l.sku,l.unit_cost,l.commission_bp,row_number() OVER (PARTITION BY l.sku ORDER BY l.received_at DESC,l.id DESC) n FROM lot l WHERE l.entity=? AND l.state<>'rejected') WHERE n=1", c.entity),
    rulesToday(c, day), c.db.all('SELECT id,name FROM location WHERE entity=?', c.entity)])
  const of = new Map<string, Row[]>(), lot = new Map(lots.map(l => [l.sku as string, l])); for (const p of prices) { const x = of.get(p.sku); if (x) x.push(p); else of.set(p.sku, [p]) }
  return { place: (id: string): string | null => id === '*' ? null : places.find(l => l.id === id)?.name ?? '', skus: skus.map(({ tax_class, ...what }) => ({ what: what as Row, prices: stages(of.get(what.id) ?? [], at).filter(p => p.stage === 'now'), lot: lot.get(what.id), rule: rules.get(tax_class) })) }
}
/** The smallest share first, and what nobody can work out last. */
export const smallest = (a: Row, b: Row) => +(a.share === null) - +(b.share === null) || a.share - b.share || (a.name < b.name ? -1 : a.name > b.name ? 1 : a.id < b.id ? -1 : 1)
/** What is left as a share of the price before tax, or why there is no number. */
export const shareOf = (x: ReturnType<typeof remains>, lot: unknown) => { const net = x.tax === null ? 0 : x.pays - x.tax; return { share: x.left === null || !net ? null : Math.round(x.left / net * 10000), why: !lot ? 'cost' : x.tax === null ? 'tax' : null } }
export async function leaves(c: Ctx) {
  const { skus, place } = await priced(c)
  const all = skus.flatMap(k => k.prices.map((p): Row => {
    const x = remains(p.amount, k.lot, k.rule)
    return { ...k.what, id: `${k.what.id}|${p.location}|${p.channel}`, sku: k.what.id, place: place(p.location), channel: p.channel, ...x, ...shareOf(x, k.lot), fees: feesOpen(p.channel) }
  })).sort(smallest)
  const known = all.filter(x => x.share !== null)
  return { currency: c.actor.currency, prices: all.length, loses: known.filter(x => x.left <= 0).length, thin: known.filter(x => x.left > 0 && x.share < 2000).length, open: all.length - known.length, middle: known.length ? known[known.length >> 1]!.share : null, items: all.slice(0, CAP), over: Math.max(0, all.length - CAP) }
}
