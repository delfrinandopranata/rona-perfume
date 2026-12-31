// The price each product needs on a marketplace to leave as much as in the own shop, with the share that this marketplace kept of its sales.
import type { Row } from './core.ts'
import type { Ctx } from './bus.ts'
import { need } from './core.ts'
import { CAP, priced, remains } from './leaves.ts'
import type { Rule } from './leaves.ts'
import { kept } from './kept.ts'
import { stepOf } from './try-price.ts'

const MOST = 5
/** What is left once the marketplace has also taken its share of what the customer pays. */
export function after(price: number, lot: Row | null | undefined, rule: Rule | undefined, share: number) { const x = remains(price, lot, rule); return x.left === null ? null : x.left - Math.round(x.pays * share / 10000) }
/** The smallest price in whole steps that leaves at least that much. Past five times the shop's price nobody would ask it, so there is none. */
export function enough(want: number, from: number, lot: Row | null | undefined, rule: Rule | undefined, share: number, step: number) {
  let low = 0, high = Math.ceil(from * MOST / step); const fits = (n: number) => after(n * step, lot, rule, share)! >= want
  if (after(step, lot, rule, share) === null || !fits(high)) return null
  while (high - low > 1) { const n = (low + high) >> 1; if (fits(n)) high = n; else low = n }
  return high * step
}
export async function marketPrice(c: Ctx, p: Record<string, string>) {
  const fees = await kept(c), shops = (fees.items as Row[]).filter(s => s.share !== null).map((s): Row => ({ id: s.id, route: s.route, shop: s.shop, share: s.share, sales: s.sales })), base = { currency: c.actor.currency, from: fees.from, step: stepOf(c.actor.currency), shops }
  if (!shops.length) return { ...base, shop: null, items: [], low: 0, never: 0, open: 0, over: 0 }
  const shop = p.shop ? shops.find(s => s.id === p.shop) : shops[0]; need(shop, 'NOT_FOUND', 404)
  const { skus } = await priced(c), all = skus.flatMap((k): Row[] => {
    // Prices that hold in every store. One for the channel goes before the one for all channels, as in a sale.
    const of = (channel: string) => k.prices.find(q => q.location === '*' && q.channel === channel) ?? k.prices.find(q => q.location === '*' && q.channel === '*'), own = of('web'), there = of(shop!.route); if (!own) return []
    const want = remains(own.amount, k.lot, k.rule).left, now = there ? after(there.amount, k.lot, k.rule, shop!.share) : null, amount = want === null || want <= 0 ? null : enough(want, own.amount, k.lot, k.rule, shop!.share, base.step)
    const why = !k.lot ? 'cost' : !k.rule ? 'tax' : want! <= 0 ? 'loses' : amount === null ? 'never' : null
    return [{ ...k.what, own: remains(own.amount, k.lot, k.rule).pays, want, there: there ? remains(there.amount, k.lot, k.rule).pays : null, now, amount, needs: amount === null ? null : remains(amount, k.lot, k.rule).pays, less: want === null || now === null ? null : want - now, own_price: !!there && there.channel !== '*', why }]
  }).sort((a, b) => +(a.why !== null) - +(b.why !== null) || (b.less ?? 0) - (a.less ?? 0) || (a.name < b.name ? -1 : a.name > b.name ? 1 : a.id < b.id ? -1 : 1))
  return { ...base, shop, low: all.filter(r => r.why === null && r.there !== null && r.less > 0).length, never: all.filter(r => r.why === 'never').length, open: all.filter(r => r.why === 'cost' || r.why === 'tax').length, items: all.slice(0, CAP), over: Math.max(0, all.length - CAP) }
}
