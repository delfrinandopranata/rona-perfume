// The one place that talks to the server.
import { useCallback, useEffect, useRef, useState } from 'react'
import { useKept } from './router.tsx'

export type Row = Record<string, any>
export class ApiError extends Error { code: string; status: number; detail: Row; constructor(code: string, status = 0, detail: Row = {}) { super(code); this.code = code; this.status = status; this.detail = detail } }
/** Sounds in the window when a change now waits for a second person, so a page that lists such changes reads them again. */
export const ASKED = 'rona:asked'
/** Set by the staff shell. `signIn` resolves true once the same person has signed in again. `stepUp` resolves true once a fresh authenticator code was accepted. `changed` runs after a saved command. */
export const hooks = { /** The staff shell turns this on: a screen that got no answer asks again by itself. */ again: false, stepUp: async () => false as boolean, signIn: async () => false as boolean, changed: () => {} }
/** Whose page this is, by staff id. Another person may have signed in on this device in a second tab: the server then refuses what this page asks, instead of doing it in their name. `staff/me` alone asks who is signed in now. */
export const page = { of: '' }
/** When the server last answered. The shell warns when it is old. */
export const contact = { at: 0, failed: false, subs: new Set<() => void>() }
export const heard = (ok: boolean) => { if (ok) contact.at = Date.now(); if (contact.failed === ok || !contact.at) { contact.failed = !ok; contact.subs.forEach(f => f()) } }

/** An answer that assets/early.js already asked for. It is used once. */
function early(url: string) { const w = window as unknown as { ronaEarly?: Record<string, Promise<Response>> }, r = w.ronaEarly?.[url]; delete w.ronaEarly; return r }
/** How long to wait for an answer. Imports and calls to a marketplace take longer than a step at the counter. */
const patience = (path: string) => /^staff\/(do\/(bank|import|connection|shipment|offer|archive|batch|payout|data|audit)\.|import)/.test(path) || !path.startsWith('staff/') ? 90000 : 20000
async function call(path: string, init?: RequestInit): Promise<any> {
  // The limit covers the whole answer. One that stops half-way is as lost as one that never came.
  const stop = new AbortController(), limit = setTimeout(() => stop.abort(), patience(path)); let r: Response, body: any
  try { const url = '/api/v1/' + path; r = await ((!init && early(url)) || fetch(url, { credentials: 'same-origin', signal: stop.signal, ...init, headers: { ...init?.headers, ...(page.of && path.startsWith('staff/') && path !== 'staff/me' ? { 'x-rona-staff': page.of } : {}) } })); const text = await r.text(); try { body = JSON.parse(text) } catch { if (r.ok) throw Error('Cut off'); body = {} } } catch { heard(false); throw new ApiError('OFFLINE', 0, { read: !init }) } finally { clearTimeout(limit) }
  heard(true); if (!r.ok) throw new ApiError(body.code ?? 'UNAVAILABLE', r.status, body.detail ?? { ref: body.ref }); return body
}
export const get = (path: string, q: Record<string, string | number | undefined> = {}) => { const s = new URLSearchParams(Object.entries(q).filter(([, v]) => v !== undefined && v !== '').map(([k, v]) => [k, String(v)])).toString(); return call(path + (s ? '?' + s : '')) }
export const post = (path: string, body: Row = {}, headers: Record<string, string> = {}) => call(path, { method: 'POST', headers: { 'content-type': 'application/json', 'x-rona': '1', ...headers }, body: JSON.stringify(body) })
/** Work that a sign-in has run out under waits for the person to sign in again, and then goes on. */
export const held = async <T>(work: () => Promise<T>): Promise<T> => { try { return await work() } catch (e) { if (e instanceof ApiError && e.code === 'SIGN_IN' && await hooks.signIn()) return work(); throw e } }
export const newKey = (): string => crypto.randomUUID()

export const shop = { get: (act: string, market: string, q: Record<string, string> = {}) => get('shop/' + act, { market, ...q }), post: (act: string, body: Row) => post('shop/' + act, body) }
export const staff = {
  view: (name: string, q?: Record<string, string | number | undefined>) => held(() => get('staff/' + name, q)),
  /** Run a command. A retry of the same intent must pass the same key. `{ pending }` means another person has to approve. */
  async do(op: string, input: Row = {}, key = newKey()): Promise<Row> {
    const send = async () => { const r = await held(() => post('staff/do/' + op, input, { 'idempotency-key': key })); hooks.changed(); if (r?.pending) dispatchEvent(new Event(ASKED)); return r }
    try { return await send() } catch (e) { if (e instanceof ApiError && e.code === 'STEP_UP' && await hooks.stepUp()) return send(); throw e }
  }
}

export interface Long extends Loaded<Row> { /** Asks for a hundred rows more. Missing once all are here or the most a list may hold. */ grow?: () => void; growing: boolean }
/** A list that starts short and grows when asked. What is on screen stays while more rows load. */
export function useLong(name: string, q: Record<string, string | number | undefined> = {}, every = 0): Long {
  const key = JSON.stringify([name, q]), [size, set] = useKept('long.' + name, { key, n: 0 }), n = size.key === key ? size.n : 0, d = useView(name, n ? { ...q, n } : q, every), last = useRef<{ key: string; data: Row | null }>({ key, data: null })
  if (d.data) last.current = { key, data: d.data }
  const data = d.data ?? (last.current.key === key ? last.current.data : null), have = data?.items?.length ?? 0
  return { ...d, data, growing: n > 0 && !d.data && !d.error, ...(data?.more && have < 1000 ? { grow: () => set({ key, n: have + 100 }) } : {}) }
}
export interface Loaded<T> { data: T | null; error: ApiError | null; at: number; busy: boolean; reload: () => void }
/** Loads and keeps the last good answer on screen when a refresh fails. `every` is in seconds. */
export function useLoad<T = any>(load: () => Promise<T>, deps: unknown[], every = 0): Loaded<T> {
  const none = { data: null, error: null, at: 0, busy: true }, key = JSON.stringify(deps), [s, set] = useState<{ of: string; data: T | null; error: ApiError | null; at: number; busy: boolean }>({ of: key, ...none }), turn = useRef(0), fn = useRef(load); fn.current = load
  const run = useCallback(async (fresh: boolean, of = '') => {
    const n = ++turn.current; set(x => fresh ? { of, ...none } : { ...x, busy: true })
    try { const data = await fn.current(); if (n === turn.current) set(x => ({ of: x.of, data, error: null, at: Date.now(), busy: false })) } catch (e) { const error = e instanceof ApiError ? e : new ApiError('UNAVAILABLE'); if (n === turn.current) set(x => ({ ...x, error, busy: false })) }
  }, [])
  // No answer: ask again after 3 seconds, then ever less often, and at once when another request gets through.
  const tries = useRef(0), silent = !!s.error && ['OFFLINE', 'UNAVAILABLE'].includes(s.error.code)
  useEffect(() => { if (!s.error) tries.current = 0; if (!silent || !hooks.again || s.busy) return; const go = () => { if (!document.hidden) run(false) }, h = setInterval(go, Math.min(30, 3 * 2 ** tries.current++) * 1000), f = () => { if (!contact.failed) go() }; contact.subs.add(f); return () => { clearInterval(h); contact.subs.delete(f) } }, [s.error, s.busy, silent, run])
  useEffect(() => { run(true, key); const h = every ? setInterval(() => { if (!document.hidden) run(false) }, every * 1000) : 0; return () => { turn.current++; clearInterval(h) } }, [...deps, every])
  // What is on screen answers the question asked before, until the next one has started. It never counts as the answer to this one.
  return { ...(s.of === key ? s : none), reload: useCallback(() => { run(false) }, [run]) }
}
/** `on` is false for a part of the page that this person's role may not read, so nothing is asked and nothing is refused. */
export const useView = <T = any>(name: string, q: Record<string, string | number | undefined> = {}, every = 0, on = true) => useLoad<T>(() => on ? staff.view(name, q) as Promise<T> : Promise.resolve(null as T), [name, JSON.stringify(q), on], every)
export { useDo } from './do.ts'
