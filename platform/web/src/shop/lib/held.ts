import { shop, useLoad } from '../../lib/api.ts'
import { useShop } from '../context.tsx'
import type { Order } from './types.ts'

/** The newest three orders of this country whose keys are on the device, each with its place in that row. One that cannot be read is left out. */
export function useHeld(): (Order & { nth: number })[] {
  const { keys, market } = useShop(), mine = keys.filter(k => k.market === market).slice(0, 3).map(k => k.key)
  return useLoad<(Order & { nth: number })[]>(async () => (await Promise.all(mine.map((secret, nth) => (shop.post('lookup', { secret }) as Promise<Order>).then(o => ({ ...o, nth })).catch(() => null)))).filter(o => o !== null), mine).data ?? []
}
