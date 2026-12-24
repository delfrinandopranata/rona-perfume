import { ApiError, type Api, type Code } from './api.ts'

const codes: Code[] = ['PRICE_CHANGED', 'SHORTAGE', 'QUOTE_EXPIRED', 'CREDIT_USED', 'NOT_FOUND', 'SIGNED_OUT', 'WRONG_CODE', 'TOO_MANY', 'INVALID', 'CONFLICT', 'BLOCKED', 'UNAVAILABLE']
const byStatus: Record<number, Code> = { 400: 'INVALID', 401: 'SIGNED_OUT', 403: 'BLOCKED', 404: 'NOT_FOUND', 409: 'CONFLICT', 429: 'TOO_MANY' }

/** Same-origin calls with the HttpOnly session cookie. Secrets go in the body, never the address. */
export function httpApi(base = '/v1/shop', send: typeof fetch = (...a) => fetch(...a)): Api {
  async function call<R>(method: string, path: string, body?: unknown, key?: string): Promise<R> {
    let res: Response
    try {
      res = await send(base + path, {
        method, cache: 'no-store', credentials: 'same-origin', redirect: 'error', signal: AbortSignal.timeout(15000),
        headers: { accept: 'application/json', ...(body === undefined ? {} : { 'content-type': 'application/json' }), ...(key ? { 'idempotency-key': key } : {}) },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      })
    } catch { throw new ApiError('UNAVAILABLE') }
    const data = await res.json().catch(() => null)
    if (!res.ok) throw new ApiError(codes.includes(data?.code) ? data.code : byStatus[res.status] ?? 'UNAVAILABLE')
    if (data === null && res.status !== 204) throw new ApiError('UNAVAILABLE')
    return data as R
  }
  const get = <R>(p: string) => call<R>('GET', p), post = <R>(p: string, b: unknown, key?: string) => call<R>('POST', p, b, key)
  return {
    scents: m => get(`/${m}/scents`), branches: m => get(`/${m}/branches`), articles: m => get(`/${m}/articles`),
    quote: q => post('/quotes', q), place: ({ key, ...o }) => post('/orders', o, key),
    lookup: (reference, contact) => post('/orders/lookup', { reference, contact }),
    requestCode: email => post('/session/code', { email }), verifyCode: (email, code) => post('/session', { email, code }),
    me: () => get<{ member: Awaited<ReturnType<Api['me']>> }>('/session').then(r => r.member), signOut: () => call('DELETE', '/session', {}),
    orders: m => get(`/${m}/orders`), wallet: m => get(`/${m}/wallet`),
    consents: m => get(`/${m}/consents`), setConsent: (m, lang, c) => post(`/${m}/consents`, { lang, ...c }),
    saved: m => get(`/${m}/saved`), setSaved: (m, slug, on) => post(`/${m}/saved`, { slug, on }),
    wearNotes: m => get(`/${m}/wear-notes`), setWearNote: (m, slug, text) => post(`/${m}/wear-notes`, { slug, text }),
    reminders: m => get(`/${m}/reminders`), setReminder: (m, r) => post(`/${m}/reminders`, r),
    dataRequests: m => get(`/${m}/data-requests`), requestData: (m, kind, detail) => post(`/${m}/data-requests`, { kind, detail }),
    inquiries: m => get(`/${m}/inquiries`), inquire: (m, i) => post(`/${m}/inquiries`, i),
    gift: token => post('/gifts/view', { token }), setGiftAddress: (token, address) => post('/gifts/address', { token, address }),
  }
}
