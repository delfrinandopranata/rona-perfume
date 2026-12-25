// What was sent to the server and has no answer yet. It is kept on this device, so a lost answer, a closed dialog or a reload never hides whether something was saved, and nothing is recorded twice by accident.
import { ApiError, contact, newKey, held, post, staff } from './api.ts'
import type { Row } from './api.ts'

/** The typed entries behind a change: a sessionStorage key, or one field of the JSON object kept there. They are cleared once the change is known to be saved. */
export interface Draft { store: string; field?: string }
export interface Sent { key: string; op: string; at: number; who: string; tab: string; /** Which record it is about, so that two different orders are not taken for each other. */ about: string; state: 'open' | 'saved' | 'not'; result?: Row; draft?: Draft; mark?: number }
export interface Slot { key: string }
export interface Extra { about?: string; draft?: Draft; /** The change replaces its own earlier copy, so there is nothing to ask when that one was saved with the same entries. */ same?: boolean }

const store = 'rona.sent', changed = 'rona-draft', day = 86400000
const read = (): Sent[] => { try { return JSON.parse(localStorage.getItem(store) ?? '[]') } catch { return [] } }
/** Made on first use: api.ts and this file import each other, so nothing here may run while they load. */
let mine = ''
const tab = () => { if (!mine) { mine = sessionStorage.getItem('rona.tab') ?? crypto.randomUUID(); sessionStorage.setItem('rona.tab', mine) } return mine }
/** `earlier` asks the person whether what they send now is the one that turned out to be saved. */
export const sent = { who: '', subs: new Set<() => void>(), earlier: async (_: Sent) => '' as '' | 'same' | 'other' }
const flying = new Set<string>(), live = new Map<string, (s: Sent) => void>()
let shown: Sent[] = []
function write(f: (l: Sent[]) => Sent[]) { const now = Date.now(); localStorage.setItem(store, JSON.stringify(f(read()).filter(s => now - s.at < 50 * day).slice(-50))); refresh() }
function refresh() { const next = read().filter(s => s.who === sent.who && !flying.has(s.key) && !live.has(s.key) && ours(s)); if (JSON.stringify(next) !== JSON.stringify(shown)) { shown = next; sent.subs.forEach(f => f()) } }
/** Another tab may still be waiting for its own answer. */
const ours = (s: Sent) => s.tab === tab() || Date.now() - s.at > 90000
/** What the shell shows: everything no open form is already telling the person about. */
export const loose = () => shown
export const drop = (key: string) => write(l => l.filter(s => s.key !== key))
export const watchDraft = (key: string, f: () => void) => { const h = (e: Event) => { if ((e as CustomEvent).detail === key) f() }; addEventListener(changed, h); return () => removeEventListener(changed, h) }

const pick = (d: Draft) => { const text = sessionStorage.getItem(d.store); if (!text || !d.field) return text; try { return JSON.parse(text)[d.field] ?? null } catch { return null } }
const mark = (d?: Draft) => { const s = d && pick(d); if (s == null) return undefined; let h = 5381; for (const c of String(s)) h = h * 33 + c.codePointAt(0)! | 0; return h }
/** Only the entries that were sent are cleared. Anything typed since stays. */
function clearDraft(s: Sent) {
  if (!s.draft || s.tab !== tab() || s.mark === undefined || mark(s.draft) !== s.mark) return
  if (s.draft.field) { const o = JSON.parse(sessionStorage.getItem(s.draft.store)!); delete o[s.draft.field]; sessionStorage.setItem(s.draft.store, JSON.stringify(o)) } else sessionStorage.removeItem(s.draft.store)
  dispatchEvent(new CustomEvent(changed, { detail: s.draft.store }))
}
/** A form that is still open tells the outcome itself. Once it closes, the shell takes over. */
export function hold(key: string, f: (s: Sent) => void) { live.set(key, f); refresh() }
export function release(key: string) { if (!live.delete(key)) return; const s = read().find(x => x.key === key); if (s?.state === 'saved') clearDraft(s); if (s?.state === 'not') drop(key); else refresh(); if (s?.state === 'open') tend(0) }

async function settle(s: Sent): Promise<Sent> {
  const r = await held(() => post('staff/settle', { op: s.op, key: s.key })), next: Sent = { ...s, state: r.saved ? 'saved' : 'not', result: r.saved ? { id: r.result?.id, pending: r.result?.pending } : undefined }
  write(l => l.map(x => x.key === s.key ? next : x)); const form = live.get(s.key); if (form) form(next); else if (r.saved) clearDraft(next)
  return next
}
let timer = 0, wait = 0
/** Keeps asking about everything without an answer: soon at first, then every half minute. */
export function tend(first = 2000) {
  clearTimeout(timer); if (!sent.who || !read().some(s => s.who === sent.who && s.state === 'open' && !flying.has(s.key))) { wait = 0; return }
  if (first < 2000) wait = 0
  timer = window.setTimeout(async () => {
    for (const s of read()) if (s.who === sent.who && s.state === 'open' && !flying.has(s.key) && ours(s)) try { await settle(s) } catch (e) { if (e instanceof ApiError && e.status >= 400 && e.status < 500) break }
    wait = Math.min(30000, (wait || 2000) * 2); refresh(); tend(wait)
  }, first)
}
const back = () => { if (!contact.failed) tend(300) }, online = () => tend(0)
export function begin(who: string) { contact.subs.add(back); addEventListener('online', online); sent.who = who; refresh(); tend(0) }

const lost = (e: unknown): e is ApiError => e instanceof ApiError && ['OFFLINE', 'UNAVAILABLE'].includes(e.code)
/** Sends one change. The slot keeps its key while the outcome is open, so sending the same thing again can never record it twice. */
export async function commit(op: string, input: Row, slot: Slot, { about = String(input.id ?? input.order ?? ''), draft, same }: Extra = {}): Promise<Row> {
  if (!sent.who) return staff.do(op, input, slot.key)
  const typed = mark(draft)
  for (const s of read()) {
    if (s.key === slot.key || s.who !== sent.who || s.op !== op || s.about !== about || !ours(s)) continue
    if (flying.has(s.key)) throw new ApiError('EARLIER_SENDING')
    let now = s; if (s.state === 'open') try { now = await settle(s) } catch (e) { throw lost(e) ? new ApiError('EARLIER_OPEN') : e }
    if (now.state === 'saved') {
      const answer = same && s.mark === typed ? 'same' : await sent.earlier(now); if (!answer) throw new ApiError('EARLIER_SAVED')
      drop(s.key); if (answer === 'same') return { ...now.result, replay: true }
    } else drop(s.key)
  }
  const was = read().find(s => s.key === slot.key); if (was?.state === 'not') { drop(slot.key); live.delete(slot.key); slot.key = newKey() }
  if (!navigator.onLine && !was) throw new ApiError('NOT_SENT')
  const key = slot.key; flying.add(key)
  write(l => [...l.filter(s => s.key !== key), { key, op, at: Date.now(), who: sent.who, tab: tab(), about, state: 'open', ...(draft ? { draft, mark: mark(draft) } : {}) }])
  try { const r = await staff.do(op, input, key); flying.delete(key); live.delete(key); drop(key); return r } catch (e) {
    flying.delete(key)
    if (lost(e)) { refresh(); tend(); throw new ApiError('UNSURE', e.status, e.detail) }
    live.delete(key); drop(key); slot.key = newKey(); if (e instanceof ApiError && e.code === 'STOPPED') throw new ApiError('NOT_SAVED'); throw e
  }
}
/** Opens something sealed: an address or a shipping label. Every look is recorded and shown once, so each press is a new request. Nothing changes, so nothing has to be settled when no answer comes. */
export async function look(op: string, input: Row): Promise<Row> { try { return await staff.do(op, input) } catch (e) { throw lost(e) ? new ApiError('NO_LOOK', e.status, e.detail) : e } }
