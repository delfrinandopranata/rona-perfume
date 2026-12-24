import type * as T from './types.ts'

export class ApiError extends Error {
  code: string; detail: Record<string, unknown>
  constructor(code: string, detail: Record<string, unknown> = {}) { super(code); this.code = code; this.detail = detail }
}
export interface QuoteIn { market: T.Market; location: string; lines: T.Line[]; fulfil: 'pickup' | 'delivery'; lane?: string; promo?: string; credit?: string }
export interface OrderIn {
  quote: string; secret: string; total: number; lang: T.Lang; name?: string; contact?: string; contact_kind?: T.ContactKind; marketing?: boolean
  address?: string; gift?: { wrap: boolean; message?: string; recipient?: string }
}
export type ProfileIn = { secret: string } & (
  | { action: 'view' | 'erase' }
  | { action: 'consent'; purpose: T.Purpose; channel: T.ContactKind | 'none'; grant: boolean; lang: T.Lang }
  | { action: 'save'; scent: string; note?: string; remind_days?: number }
  | { action: 'unsave'; scent: string }
  | { action: 'rename'; name: string }
  | { action: 'ask'; topic: 'order' | 'product' | 'reaction' | 'correction' | 'other'; note: string })

/** Same-origin calls. Keys and contact details travel in the body, never in the address. */
async function call<R>(path: string, body?: unknown): Promise<R> {
  let res: Response
  try {
    res = await fetch('/api/v1/shop/' + path, {
      method: body === undefined ? 'GET' : 'POST', cache: 'no-store', credentials: 'omit', signal: AbortSignal.timeout(15000),
      ...(body === undefined ? {} : { headers: { 'content-type': 'application/json', 'x-rona': '1' }, body: JSON.stringify(body) }),
    })
  } catch { throw new ApiError('OFFLINE') }
  const data = await res.json().catch(() => null)
  if (!res.ok || data === null) throw new ApiError(typeof data?.code === 'string' ? data.code : 'UNAVAILABLE', data?.detail)
  return data as R
}
export const api = {
  catalogue: (m: T.Market) => call<T.Catalogue>('catalogue?market=' + m),
  journal: (m: T.Market) => call<{ items: T.Article[] }>('journal?market=' + m),
  quote: (q: QuoteIn) => call<T.Quote>('quote', q),
  order: (o: OrderIn) => call<{ id: string; expires: number }>('order', o),
  lookup: (secret: string) => call<T.Order>('lookup', { secret }),
  cancel: (secret: string) => call<{ state: string }>('cancel', { secret }),
  gift: (code: string) => call<T.GiftView>('gift', { code }),
  profile: (p: ProfileIn) => call<T.Profile>('profile', p),
}
