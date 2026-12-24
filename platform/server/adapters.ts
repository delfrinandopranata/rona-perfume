// The boundary to marketplaces. Routes are the kit's eight storefronts. A transport talks to one vendor API.
// No transport ships: the official contracts, seller grants and signing rules have not been verified yet, and none are guessed here.
// To add one, record the approved contract evidence (kind "contract"), implement VendorTransport from it and register it below.
import { Fail } from './core.ts'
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
export interface ExtOrder { ext: string; origin: string; currency: string; lines: ExtLine[] }
export interface VendorTransport {
  verify(connection: string): Promise<{ shop: string; market: 'ID' | 'MY'; expires: number; operations: string[] }>
  page(connection: string, cursor: string): Promise<{ orders: ExtOrder[]; cursor: string; more: boolean }>
  getOrder(connection: string, ext: string): Promise<ExtOrder>
  /** Absolute quantity. May throw Timeout when the outcome is not known. */
  publishAllocation(connection: string, item: string, variation: string, qty: number, key: string): Promise<{ receipt: string }>
  readAllocation(connection: string, item: string, variation: string): Promise<number>
  /** Verify a notification against the original bytes. */
  verifyEvent?(connection: string, raw: string, headers: Headers): Promise<{ event: string; ext: string; revision: number; kind: string } | null>
}
export class Timeout extends Error {}
export const transports: Record<string, VendorTransport | undefined> = {}
export function transport(provider: string) { const t = transports[provider]; if (!t) throw new Fail('TRANSPORT_UNAVAILABLE', 409, { provider }); return t }
