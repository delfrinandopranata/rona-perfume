// What a promotion leaves of each price it lowers, so that whoever approves it sees the prices that fall under cost.
import type { Row } from './core.ts'
import type { Ctx } from './bus.ts'
import { bp, need } from './core.ts'
import { marketDay } from './commands/finance.ts'
import { CAP, feesOpen, priced, remains, shareOf, smallest } from './leaves.ts'
import { choosePrice } from './policy.ts'

/** The smallest basket of one product that gets the promotion, and what comes off it. An amount off weighs most there. */
export function lowered(d: Row, price: number) {
  const units = d.type === 'percent' || !price ? 1 : Math.max(1, Math.ceil(d.min_basket / price)), gross = price * units
  return { units, gross, cut: d.type === 'percent' ? bp(gross, Math.min(d.value, 10000)) : Math.min(d.value, gross) }
}
export async function promoLeaves(c: Ctx, p: Record<string, string>) {
  const doc = await c.db.must('DOC', "SELECT data FROM doc WHERE id=? AND entity=? AND kind='promotion'", p.id, c.entity), d = JSON.parse(doc.data) as Row, today = marketDay(c)
  need(d.expires >= today, 'PERIOD')
  // A promotion that starts later is worked out with the prices and tax rules of its first day.
  const later = d.starts > today, day = later ? d.starts as string : today, at = later ? Date.parse(`${day}T00:00:00${c.actor.market === 'ID' ? '+07:00' : '+08:00'}`) : c.now, { skus, place } = await priced(c, at, day)
  const all = skus.filter(k => (!d.skus.length || d.skus.includes(k.what.id)) && !d.exclude.includes(k.what.id)).flatMap(k => {
    // A price counts when a sale on one of the channels of the promotion would really use it.
    const used = new Map<string, { p: Row; on: string[] }>(), every = d.channels.includes('*')
    for (const l of new Set(['*', ...k.prices.map(x => x.location as string)])) for (const ch of new Set<string>(every ? ['*', ...k.prices.map(x => x.channel as string)] : d.channels)) { const x = choosePrice(k.prices, k.what.id, l, ch, at); if (x) { const u = used.get(x.id); if (u) u.on.push(ch); else used.set(x.id, { p: x, on: [ch] }) } }
    return [...used.values()].map(({ p: price, on }): Row => {
      const { units, gross, cut } = lowered(d, price.amount), x = remains(gross - cut, k.lot, k.rule, units), was = remains(gross, k.lot, k.rule, units)
      return { ...k.what, id: price.id, sku: k.what.id, place: place(price.location), channel: price.channel, units, was: was.pays, before: was.left, ...x, ...shareOf(x, k.lot), fees: on.every(feesOpen) }
    })
  }).sort(smallest)
  const known = all.filter(x => x.left !== null)
  return { currency: c.actor.currency, day, funded: d.funded_by, stackable: !!d.stackable, prices: all.length, loses: known.filter(x => x.left <= 0 && x.before > 0).length, already: known.filter(x => x.before <= 0).length, open: all.length - known.length, items: all.slice(0, CAP), over: Math.max(0, all.length - CAP) }
}
