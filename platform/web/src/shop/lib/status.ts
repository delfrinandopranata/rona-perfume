import type { Key } from '../lang.ts'
import type { Order } from './types.ts'

/** Where an order stands, as the name of its words. */
export function statusOf(o: Order): Key {
  if (o.state === 'cancelled') return 's_cancelled'; if (o.state === 'expired') return 's_expired'; if (o.state === 'held') return 's_held'; if (o.state === 'done') return 's_done'
  if (o.pay === 'review') return 's_review'; if (o.pay === 'part') return 's_part'; if (o.pay === 'unpaid') return 's_unpaid'
  if (o.parcels.some(p => ['accepted', 'labelled'].includes(p.state))) return 's_sent'
  return o.ready && o.fulfil === 'pickup' ? 's_ready' : 's_paid'
}
