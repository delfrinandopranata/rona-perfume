// What is waiting for this person, shared by the start page and the menu so both show one answer from one read.
import { useEffect, useSyncExternalStore } from 'react'
import { hooks, staff } from '../lib/api.ts'
import type { Row } from '../lib/api.ts'
import { chime, loud } from './chime.ts'

const MINUTE = 60000
let work: Row[] = [], at = 0, turn = 0
const subs = new Set<() => void>()
/** Orders to pack that came in since this page was opened and were not looked at yet. */
let news = false
const orders = (w: Row[]) => w.find(x => x.id === 'pick') ?? { n: 0, newest: 0 }
export function seenOrders() { if (news) { news = false; subs.forEach(f => f()) } }
/** The start page hands over what it has just read. */
export function setWork(w: Row[]) {
  // The first read tells what was there already. An order paid later than it was placed only shows in the number.
  const was = orders(work), now = orders(w); if (at && (now.n > was.n || now.n > 0 && (now.newest ?? 0) > (was.newest ?? 0))) { news = true; chime() } else if (!now.n) news = false
  turn++; work = w; at = Date.now(); subs.forEach(f => f())
}
/** A failed read keeps the last counts. The shell already says when the server is silent. */
const read = async () => { const n = ++turn; try { const r = await staff.view('work'); if (n === turn) setWork(r.work) } catch { /* kept */ } }
/** Reads at once, when a message says that an order came in. */
export const freshen = () => { if (at) read() }
/** Keeps the counts fresh: every three minutes while the page is in view, and shortly after a change saved here. `own` pauses it where a screen reads the list itself. With the sound on it goes on in the background, because nobody may be looking. */
export function useWork(on: boolean, own: boolean) {
  useEffect(() => { if (!on) { turn++; work = []; at = 0; news = false; subs.forEach(f => f()) } }, [on])
  useEffect(() => {
    if (!on) return
    let soon: ReturnType<typeof setTimeout> | undefined
    const due = () => { if ((document.hidden ? loud() : !own) && Date.now() - at >= 3 * MINUTE) read() }, h = setInterval(due, MINUTE)
    if (!own) hooks.changed = () => { clearTimeout(soon); soon = setTimeout(read, 1500) }
    due(); document.addEventListener('visibilitychange', due)
    return () => { clearInterval(h); clearTimeout(soon); hooks.changed = () => {}; document.removeEventListener('visibilitychange', due) }
  }, [on, own])
  return useSyncExternalStore(f => { subs.add(f); return () => subs.delete(f) }, () => work)
}
export const useNews = () => useSyncExternalStore(f => { subs.add(f); return () => subs.delete(f) }, () => news)
/** Counts per screen. A record to review counts at the records screen. */
export function perScreen(work: Row[]) {
  const out = new Map<string, { n: number; late: number }>()
  for (const w of work) { const path = (w.href as string).split('?')[0].replace(/^(\/staff\/records)\/.*/, '$1'), x = out.get(path) ?? { n: 0, late: 0 }; out.set(path, { n: x.n + w.n, late: x.late + w.late }) }
  return out
}
