import type { Key } from '../lang.ts'
import type { Order, Refund } from './types.ts'

/** Money that was paid back, whether or not goods came with it. */
export const paidBack = (o: Pick<Order, 'returns' | 'refunds'>): Refund[] => [...o.refunds, ...o.returns.flatMap(r => r.refunds)].filter(r => r.day)
/** When the store answered each review in this order. */
export const reviewsAnswered = (o: Pick<Order, 'lines'>): number[] => o.lines.flatMap(l => l.review?.answered ? [l.review.answered] : [])

/** Where an order stands, as the name of its words. */
export function statusOf(o: Order): Key {
  if (o.state === 'cancelled') return 's_cancelled'; if (o.state === 'expired') return 's_expired'; if (o.state === 'held') return 's_held'; if (o.state === 'done') return 's_done'
  if (o.pay === 'review') return 's_review'; if (o.pay === 'part') return 's_part'; if (o.pay === 'unpaid') return 's_unpaid'
  if (o.parcels.some(p => ['accepted', 'labelled'].includes(p.state))) return 's_sent'
  return o.ready && o.fulfil === 'pickup' ? 's_ready' : 's_paid'
}
