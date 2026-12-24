// What is waiting for this person, shared by the start page and the menu so both show one answer from one read.
import { useEffect, useSyncExternalStore } from 'react'
import { hooks, staff } from '../lib/api.ts'
import type { Row } from '../lib/api.ts'

const MINUTE = 60000
let work: Row[] = [], at = 0, turn = 0
const subs = new Set<() => void>()
/** The start page hands over what it has just read. */
export function setWork(w: Row[]) { turn++; work = w; at = Date.now(); subs.forEach(f => f()) }
/** A failed read keeps the last counts. The shell already says when the server is silent. */
const read = async () => { const n = ++turn; try { const r = await staff.view('work'); if (n === turn) setWork(r.work) } catch { /* kept */ } }
/** Keeps the counts fresh: every three minutes while the page is in view, and shortly after a change saved here. `own` pauses it where a screen reads the list itself. */
export function useWork(on: boolean, own: boolean) {
  useEffect(() => { if (!on) { turn++; work = []; at = 0; subs.forEach(f => f()) } }, [on])
  useEffect(() => {
    if (!on || own) return
    let soon: ReturnType<typeof setTimeout> | undefined
    const due = () => { if (!document.hidden && Date.now() - at >= 3 * MINUTE) read() }, h = setInterval(due, MINUTE)
    hooks.changed = () => { clearTimeout(soon); soon = setTimeout(read, 1500) }
    due(); document.addEventListener('visibilitychange', due)
    return () => { clearInterval(h); clearTimeout(soon); hooks.changed = () => {}; document.removeEventListener('visibilitychange', due) }
  }, [on, own])
  return useSyncExternalStore(f => { subs.add(f); return () => subs.delete(f) }, () => work)
}
/** Counts per screen. A record to review counts at the records screen. */
export function perScreen(work: Row[]) {
  const out = new Map<string, { n: number; late: number }>()
  for (const w of work) { const path = (w.href as string).split('?')[0].replace(/^(\/staff\/records)\/.*/, '$1'), x = out.get(path) ?? { n: 0, late: 0 }; out.set(path, { n: x.n + w.n, late: x.late + w.late }) }
  return out
}
