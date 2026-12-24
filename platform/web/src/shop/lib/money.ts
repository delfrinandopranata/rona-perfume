import type { Market } from './types.ts'

export const zone: Record<Market, string> = { ID: 'Asia/Jakarta', MY: 'Asia/Kuala_Lumpur' }
/** Price per ml in minor units, rounded half up. For comparison only, never for charging. */
export function perMl(price: number, ml: number): number {
  if (!(ml > 0) || !Number.isSafeInteger(price) || price < 0) throw new RangeError('VOLUME')
  return Math.floor(price / ml + 0.5)
}
