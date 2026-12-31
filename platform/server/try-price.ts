// A price change that nobody has made: what each price would leave, and how much the sales may fall, or must rise, before less is left than today.
import type { Row } from './core.ts'
import type { Ctx } from './bus.ts'
import { need } from './core.ts'
import { CAP, feesOpen, priced, remains, shareOf, smallest } from './leaves.ts'

/** Prices that people read end on a thousand rupiah or ten sen. A small price can stay where it is. */
export const stepOf = (currency: string) => currency === 'IDR' ? 1000 : 10
export const changed = (price: number, percent: number, step: number) => Math.max(step, Math.round(price * (100 + percent) / 100 / step) * step)
/** The change in units that leaves the same money in all, in hundredths of a percent and rounded to the careful side. Without something left before and after there is none. */
export const room = (before: number | null, after: number | null) => before === null || after === null || before <= 0 || after <= 0 ? null : Math.ceil((before - after) * 1000 / after) * 10 || 0
export async function tryPrice(c: Ctx, p: Record<string, string>) {
  const percent = Number(p.percent); need(Number.isInteger(percent) && percent !== 0 && percent >= -50 && percent <= 100, 'INPUT', 400, { field: 'percent' })
  const { skus, place } = await priced(c), step = stepOf(c.actor.currency)
  const all = skus.flatMap(k => k.prices.map((q): Row => {
    const next = changed(q.amount, percent, step), was = remains(q.amount, k.lot, k.rule), x = remains(next, k.lot, k.rule)
    return { ...k.what, id: `${k.what.id}|${q.location}|${q.channel}`, sku: k.what.id, place: place(q.location), channel: q.channel, was: was.pays, before: was.left, ...x, ...shareOf(x, k.lot), amount: next, same: next === q.amount, room: room(was.left, x.left), fees: feesOpen(q.channel) }
  })).sort(smallest)
  const known = all.filter(x => x.left !== null)
  return { currency: c.actor.currency, percent, step, prices: all.length, loses: known.filter(x => x.left <= 0 && x.before > 0).length, already: known.filter(x => x.left <= 0 && x.before <= 0).length, same: all.filter(x => x.same).length, open: all.length - known.length, items: all.slice(0, CAP), over: Math.max(0, all.length - CAP) }
}
