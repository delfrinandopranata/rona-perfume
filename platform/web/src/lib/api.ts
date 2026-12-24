// The one place that talks to the server.
import { useCallback, useEffect, useRef, useState } from 'react'

export type Row = Record<string, any>
export class ApiError extends Error { code: string; status: number; detail: Row; constructor(code: string, status = 0, detail: Row = {}) { super(code); this.code = code; this.status = status; this.detail = detail } }
/** Set by the staff shell. `stepUp` resolves true once a fresh authenticator code was accepted. `changed` runs after a saved command. */
export const hooks = { stepUp: async () => false as boolean, signedOut: () => {}, changed: () => {} }
/** When the server last answered. The shell warns when it is old. */
export const contact = { at: 0, failed: false, subs: new Set<() => void>() }
export const heard = (ok: boolean) => { if (ok) contact.at = Date.now(); if (contact.failed === ok || !contact.at) { contact.failed = !ok; contact.subs.forEach(f => f()) } }

/** An answer that assets/early.js already asked for. It is used once. */
function early(url: string) { const w = window as unknown as { ronaEarly?: Record<string, Promise<Response>> }, r = w.ronaEarly?.[url]; delete w.ronaEarly; return r }
async function call(path: string, init?: RequestInit): Promise<any> {
  let r: Response; try { const url = '/api/v1/' + path; r = await ((!init && early(url)) || fetch(url, { credentials: 'same-origin', ...init })) } catch { heard(false); throw new ApiError('OFFLINE') }
  heard(true); const body = await r.json().catch(() => ({})); if (!r.ok) throw new ApiError(body.code ?? 'UNAVAILABLE', r.status, body.detail ?? { ref: body.ref }); return body
}
export const get = (path: string, q: Record<string, string | number | undefined> = {}) => { const s = new URLSearchParams(Object.entries(q).filter(([, v]) => v !== undefined && v !== '').map(([k, v]) => [k, String(v)])).toString(); return call(path + (s ? '?' + s : '')) }
export const post = (path: string, body: Row = {}, headers: Record<string, string> = {}) => call(path, { method: 'POST', headers: { 'content-type': 'application/json', 'x-rona': '1', ...headers }, body: JSON.stringify(body) })
export const newKey = (): string => crypto.randomUUID()

export const shop = { get: (act: string, market: string, q: Record<string, string> = {}) => get('shop/' + act, { market, ...q }), post: (act: string, body: Row) => post('shop/' + act, body) }
export const staff = {
  view: (name: string, q?: Record<string, string | number | undefined>) => get('staff/' + name, q),
  /** Run a command. A retry of the same intent must pass the same key. `{ pending }` means another person has to approve. */
  async do(op: string, input: Row = {}, key = newKey()): Promise<Row> {
    const send = async () => { const r = await post('staff/do/' + op, input, { 'idempotency-key': key }); hooks.changed(); return r }
    try { return await send() } catch (e) { if (e instanceof ApiError && e.code === 'STEP_UP' && await hooks.stepUp()) return send(); throw e }
  }
}

export interface Loaded<T> { data: T | null; error: ApiError | null; at: number; busy: boolean; reload: () => void }
/** Loads and keeps the last good answer on screen when a refresh fails. `every` is in seconds. */
export function useLoad<T = any>(load: () => Promise<T>, deps: unknown[], every = 0): Loaded<T> {
  const [s, set] = useState<{ data: T | null; error: ApiError | null; at: number; busy: boolean }>({ data: null, error: null, at: 0, busy: true }), turn = useRef(0), fn = useRef(load); fn.current = load
  const run = useCallback(async (fresh: boolean) => {
    const n = ++turn.current; set(x => ({ ...(fresh ? { data: null, error: null, at: 0 } : x), busy: true }))
    try { const data = await fn.current(); if (n === turn.current) set({ data, error: null, at: Date.now(), busy: false }) } catch (e) { const error = e instanceof ApiError ? e : new ApiError('UNAVAILABLE'); if (error.code === 'SIGN_IN') hooks.signedOut(); if (n === turn.current) set(x => ({ ...x, error, busy: false })) }
  }, [])
  useEffect(() => { run(true); const h = every ? setInterval(() => { if (!document.hidden) run(false) }, every * 1000) : 0; return () => { turn.current++; clearInterval(h) } }, [...deps, every])
  return { ...s, reload: useCallback(() => { run(false) }, [run]) }
}
export const useView = <T = any>(name: string, q: Record<string, string | number | undefined> = {}, every = 0) => useLoad<T>(() => staff.view(name, q), [name, JSON.stringify(q)], every)
/** One staff action with its busy state and lasting outcome. The key is kept until the input changes, so pressing again after a lost answer is safe. */
export function useDo(after?: (r: Row) => void) {
  const [s, set] = useState<{ busy: boolean; error: ApiError | null; result: Row | null }>({ busy: false, error: null, result: null }), last = useRef({ sig: '', key: '' })
  const run = async (op: string, input: Row = {}) => {
    const sig = op + JSON.stringify(input); if (last.current.sig !== sig) last.current = { sig, key: newKey() }; set({ busy: true, error: null, result: null })
    try { const result = await staff.do(op, input, last.current.key); last.current = { sig: '', key: '' }; set({ busy: false, error: null, result }); after?.(result); return result } catch (e) { const error = e instanceof ApiError ? e : new ApiError('UNAVAILABLE'); if (error.code !== 'OFFLINE' && error.status < 500) last.current = { sig: '', key: '' }; set({ busy: false, error, result: null }); return null }
  }
  return { ...s, run, clear: () => set({ busy: false, error: null, result: null }) }
}
