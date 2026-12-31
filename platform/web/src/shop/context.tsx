import { createContext, useContext, useLayoutEffect } from 'react'
import { ApiError } from '../lib/api.ts'
import { problem } from '../ui/index.tsx'
import type { Baskets } from './lib/basket.ts'
import type { Held } from './lib/device.ts'
import type { Route, Page } from './lib/route.ts'
import type { Catalogue, Line, Market, Scent } from './lib/types.ts'
import { missing } from './lib/head.ts'
import { isKey, s } from './lang.ts'

/** A short message can offer one thing to do about it. */
export interface Act { label: string; run: () => void }
export interface Shop {
  route: Route; market: Market; currency: string; cat: Catalogue; scents: Scent[]; reload: () => void
  /** The server refused this product here: none of it is left (`all`), or fewer than were asked for. */
  refuse: (sku: string, store: string, all: boolean) => void
  store: string; storeName: string; setStore: (id: string) => void
  bags: Baskets; setQty: (sku: string, qty: number) => void; clearBag: () => void; sets: string[][]; setSets: (sets: string[][]) => void; /** `bag` offers the way to the bag, for a message about what is in it. */
  /** Kept for another time. `split` sets how many of a product are in the bag and how many are kept, and notes the price when it is put aside. */
  later: Line[]; /** What each kept product cost when it was put aside. */ was: Record<string, number>; split: (sku: string, bag: number, later: number, price?: number) => void
  say: (text: string, act?: Act | 'bag') => void
  /** What was typed at checkout. It lives in memory only, so going back to the bag loses nothing and a closed page keeps nothing. */
  draft: { current: Record<string, any> }
  list: string[]; toggle: (slug: string) => void
  /** Sold-out sizes to look out for. A size leaves the list once the customer has seen that it is back. */
  wait: string[]; watch: (sku: string, on: boolean) => void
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
function meta(name: string, value: string) { let m = document.head.querySelector<HTMLMetaElement>(`meta[name="${name}"]`); if (!m) { m = document.createElement('meta'); m.name = name; document.head.append(m) } m.content = value }
/** Names the page. Example data, a missing page and a private one must never be indexed; `null` leaves that open while nothing is known yet. */
export function setHead(head: { title: string; text: string } | null, lang: number, index: boolean | null) {
  const { title, text } = head ?? missing(lang); document.title = title; meta('description', text)
  if (!head || index !== null) meta('robots', head && index ? 'index,follow' : 'noindex,nofollow')
}
