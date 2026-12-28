import { shop, useLoad } from '../../lib/api.ts'
import { useShop } from '../context.tsx'
import type { Order } from './types.ts'

/** The newest three orders of this country whose keys are on the device. One that cannot be read is left out. */
export function useHeld(): Order[] {
  const { keys, market } = useShop(), mine = keys.filter(k => k.market === market).slice(0, 3).map(k => k.key)
  return useLoad<Order[]>(async () => (await Promise.all(mine.map(secret => (shop.post('lookup', { secret }) as Promise<Order>).catch(() => null)))).filter(o => o !== null), mine).data ?? []
}
