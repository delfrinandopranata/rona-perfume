import { createContext, useContext, useLayoutEffect } from 'react'
import { ApiError } from '../lib/api.ts'
import { problem } from '../ui/index.tsx'
import type { Baskets } from './lib/basket.ts'
import type { Held } from './lib/device.ts'
import type { Route, Page } from './lib/route.ts'
import type { Catalogue, Market, Scent } from './lib/types.ts'
import { isKey, s } from './lang.ts'

export interface Shop {
  route: Route; market: Market; currency: string; cat: Catalogue; scents: Scent[]; reload: () => void
  store: string; storeName: string; setStore: (id: string) => void
  bags: Baskets; setQty: (sku: string, qty: number) => void; clearBag: () => void; sets: string[][]; setSets: (sets: string[][]) => void; say: (text: string) => void
  list: string[]; toggle: (slug: string) => void
  keys: Held[]; hold: (key: string, market: Market, keep: boolean) => void; forgetAll: () => void
  to: (page?: Page, slug?: string, query?: string) => string
  setField: (field: string) => void
}
export const ShopContext = createContext<Shop | null>(null)
export const useShop = (): Shop => useContext(ShopContext)!
/** Lets a page that opens on a colour carry it up through the header. */
export function useField(field: string) { const { setField } = useShop(); useLayoutEffect(() => { setField(field); return () => setField('') }, [field]) }
/** Customer wording for a refusal, falling back to the shared one. */
export function explain(e: ApiError): string {
  const k = 'e_' + (e.status >= 500 && e.code !== 'CHECKOUT_PAUSED' ? 'UNAVAILABLE' : e.code)
  return isKey(k) ? s(k) : problem(e)
}
export const asError = (e: unknown): ApiError => (e instanceof ApiError ? e : new ApiError('UNAVAILABLE', 503))
