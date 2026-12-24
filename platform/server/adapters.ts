// The boundary to marketplaces. Routes are the kit's eight storefronts. A transport talks to one vendor API.
// The transports in ./vendors were written from each vendor's own published pages (docs/commerce/VENDOR_APIS.md). They stay unavailable until
// that market's app credentials are set as Worker secrets, and every live mode still needs approved contract evidence and a tested seller grant.
import { Fail } from './core.ts'
import type { Env, Market } from './core.ts'
export interface Route { market: 'ID' | 'MY'; provider: string; namespace: string; origin: string }
export const routes: Record<string, Route> = {
  'shopee-id': { market: 'ID', provider: 'shopee', namespace: 'shopee', origin: 'shopee' }, 'shopee-my': { market: 'MY', provider: 'shopee', namespace: 'shopee', origin: 'shopee' },
  'lazada-id': { market: 'ID', provider: 'lazada', namespace: 'lazada', origin: 'lazada' }, 'lazada-my': { market: 'MY', provider: 'lazada', namespace: 'lazada', origin: 'lazada' },
  // Tokopedia and TikTok Shop Indonesia share a provider namespace but stay separate storefronts.
  'tokopedia-id': { market: 'ID', provider: 'tiktok', namespace: 'tt-id', origin: 'tokopedia' }, 'tiktok-id': { market: 'ID', provider: 'tiktok', namespace: 'tt-id', origin: 'tiktok' },
  'tiktok-my': { market: 'MY', provider: 'tiktok', namespace: 'tt-my', origin: 'tiktok' }, 'blibli-id': { market: 'ID', provider: 'blibli', namespace: 'blibli', origin: 'blibli' },
  // Other approved partners use file mode through the same contract and start disabled.
  'partner-id': { market: 'ID', provider: 'other', namespace: 'partner-id', origin: 'partner' }, 'partner-my': { market: 'MY', provider: 'other', namespace: 'partner-my', origin: 'partner' }
}
export const operations = ['order_read', 'offer', 'price', 'stock', 'cancel', 'pack', 'label', 'return', 'statement', 'message'] as const
export interface ExtLine { line: string; item: string; variation: string; units: number; amount: number; revision: number; status: 'new' | 'cancelled'; pickup: string; attribution: string; deadline: number | null }
/** `hold` names why a person has to look at the order before it may reserve stock. */
export interface ExtOrder { ext: string; origin: string; currency: string; lines: ExtLine[]; hold?: string }
export interface ExtStatement { ext: string; day: string; declared: number; lines: { order: string; line: string; kind: string; amount: number }[] }
/** One of our parcels as the vendor knows it: the order, its lines and, once arranged, the vendor's package. */
export interface Bundle { ext: string; lines: { line: string; item: string; variation: string; units: number }[]; tracking: string }
/** A way the vendor offers to collect a package. `id` goes back to the vendor client unchanged. */
export interface Way { id: string; kind: 'pickup' | 'dropoff' | 'assigned'; place: string; from: number | null; to: number | null }
/** open: nothing arranged. arranged: the vendor has a package and a carrier. ready: handover was announced. gone: the carrier has it. */
export interface Package { id: string; state: 'open' | 'arranged' | 'ready' | 'gone' | 'cancelled' | 'unknown'; tracking: string }
/** A label is a PDF in base64, or the vendor's own short-lived address. It holds the buyer's address, so it is never stored. */
export type Label = { pdf: string } | { url: string }
/** What the shop shows now. `locked` means a promotion owns the price. */
export interface Offer { title: string; price: number; state: 'live' | 'review' | 'off'; locked: boolean; category: string }
export interface ExtReturn { ext: string; order: string; status: string; ended: boolean; goods: boolean; at: number; lines: { line: string; item: string; variation: string; units: number }[] }
/** What a transport needs from the outside: secrets, database, clock and, for notifications, the exact address that was called. */
export interface At { env: Env; now: number; url?: string }
export interface Grant { access: string; refresh: string; cipher?: string; accessUntil: number; refreshUntil: number; ref: string }
export interface VendorTransport {
  /** Names of the Worker secrets this market still needs. */
  missing?(at: At, market: Market): string[]
  verify(connection: string, at: At): Promise<{ shop: string; market: 'ID' | 'MY'; expires: number; operations: string[] }>
  page(connection: string, cursor: string, at: At): Promise<{ orders: ExtOrder[]; cursor: string; more: boolean }>
  getOrder(connection: string, ext: string, at: At): Promise<ExtOrder>
  /** Absolute quantity. May throw Timeout when the outcome is not known. */
  publishAllocation(connection: string, item: string, variation: string, qty: number, key: string, at: At): Promise<{ receipt: string }>
  readAllocation(connection: string, item: string, variation: string, at: At): Promise<number>
  /** Payout statements between two local days, both included. */
  statements?(connection: string, from: string, to: string, cursor: string, at: At): Promise<{ statements: ExtStatement[]; cursor: string; more: boolean }>
  /** Package state. Always read before anything is arranged, and again after an unknown outcome. */
  parcel?(connection: string, b: Bundle, at: At): Promise<Package>
  ways?(connection: string, b: Bundle, at: At): Promise<Way[]>
  arrange?(connection: string, b: Bundle, way: string, at: At): Promise<void>
  /** Only for vendors where handover is announced apart from packing. */
  ready?(connection: string, b: Bundle, at: At): Promise<void>
  label?(connection: string, b: Bundle, at: At): Promise<Label>
  offer?(connection: string, item: string, variation: string, at: At): Promise<Offer>
  publishPrice?(connection: string, item: string, variation: string, amount: number, at: At): Promise<void>
  publishTitle?(connection: string, item: string, title: string, at: At): Promise<void>
  /** Returns the vendor changed since the last look. */
  returns?(connection: string, cursor: string, at: At): Promise<{ returns: ExtReturn[]; cursor: string; more: boolean }>
  /** Verify a notification against the original bytes. */
  verifyEvent?(connection: string, raw: string, headers: Headers, at: At): Promise<{ event: string; ext: string; revision: number; kind: string } | null>
  /** True when the vendor signed these bytes for this app, whichever shop they are about. */
  authentic?(market: Market, raw: string, headers: Headers, at: At): Promise<boolean>
  /** The vendor's own sign-in page. Absent for vendors that issue keys instead. */
  signIn?(market: Market, state: string, callback: string, at: At): string
  exchange?(connection: string, params: URLSearchParams, at: At): Promise<Grant>
}
/** The outcome of the call is not known. */
export class Timeout extends Error {}
/** The vendor asked us to slow down, or another worker is renewing the grant. */
export class Busy extends Error {}
export const transports: Record<string, VendorTransport | undefined> = {}
export function transport(provider: string, at?: At, market?: Market) {
  const t = transports[provider], missing = t && at && market ? t.missing?.(at, market) ?? [] : []
  if (!t || missing.length) throw new Fail('TRANSPORT_UNAVAILABLE', 409, { provider, ...(missing.length ? { missing: missing.join(', ') } : {}) })
  return t
}
