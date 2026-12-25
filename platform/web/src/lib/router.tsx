import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react'
import type { AnchorHTMLAttributes, ComponentType } from 'react'

/** What a person set on a page (a search, a filter, how much of a list) stays with that page's entry in the browser's history, so Back shows the page as it was left.
 *  A link always opens a page fresh. The entry names its person, so the next one at the same device gets nothing of it. */
interface Left { who: string; set: Record<string, unknown> }
let who = '', left: Left | undefined = history.state?.left, saving = 0, unsaved = false
export const keepFor = (person: string) => { who = person }
const save = () => { if (unsaved) { unsaved = false; history.replaceState({ ...history.state, left }, '') } }
/** As useState, for what Back should bring again. `name` is unique on the page. */
export function useKept<T>(name: string, first: T | (() => T)): [T, (v: T) => void] {
  const read = () => left?.who === who && name in left.set ? left.set[name] as T : first instanceof Function ? first() : first, [v, put] = useState<T>(read), now = useRef(read); now.current = read
  useEffect(() => { const again = () => put(() => now.current()); backs.add(again); return () => { backs.delete(again) } }, [])
  // Browsers refuse too many changes to the history in a row, so while someone types it is written now and then.
  return [v, useCallback((x: T) => { left = { who, set: { ...(left?.who === who ? left.set : {}), [name]: x } }; unsaved = true; if (!saving) { save(); saving = window.setTimeout(() => { saving = 0; save() }, 400) } put(() => x) }, [name])]
}
const backs = new Set<() => void>()
const subs = new Set<() => void>(), tell = () => subs.forEach(f => f())
/** How far each page was read stays with its entry in the browser's history, so Back returns to that place even when the page has to load first. */
const keep = () => { save(); clearTimeout(later); if (!seeking) history.replaceState({ ...history.state, y: Math.round(scrollY) }, '') }, still = () => { seeking = 0 }
let later = 0, seeking = 0
function seek(y: number, until = Date.now() + 5000) {
  const turn = ++turns; seeking = turn
  const step = () => {
    if (seeking !== turn) return
    const room = document.documentElement.scrollHeight - innerHeight, done = room >= y || Date.now() > until
    if (done) { scrollTo(0, y); requestAnimationFrame(() => { if (seeking === turn) seeking = 0 }) } else requestAnimationFrame(step)
  }
  requestAnimationFrame(step)
}
let turns = 0
history.scrollRestoration = 'manual'
if (history.state?.y > 0) seek(history.state.y)
addEventListener('scroll', () => { clearTimeout(later); later = window.setTimeout(keep, 200) }, { passive: true }); addEventListener('pagehide', keep)
for (const k of ['wheel', 'touchstart', 'pointerdown', 'keydown']) addEventListener(k, still, { passive: true })
// A link inside the page also lands here, without a stored place. The browser has already moved for it.
addEventListener('popstate', e => { clearTimeout(later); unsaved = false; left = e.state?.left; if (here === location.pathname) backs.forEach(f => f()); tell(); if (here !== location.pathname) rest(); here = location.pathname; if (e.state) seek(e.state.y ?? 0) })
/** A new page is read from its start, whether a link or Back led to it. */
let here = location.pathname
const rest = () => requestAnimationFrame(() => document.getElementById('main')?.focus({ preventScroll: true }))
export const useUrl = () => useSyncExternalStore(f => { subs.add(f); return () => subs.delete(f) }, () => location.pathname + location.search)
export function go(to: string, replace = false, top = !replace) {
  const stays = new URL(to, location.href).pathname === location.pathname; save(); if (!stays) left = undefined
  if (replace) history.replaceState({ ...history.state, left }, '', to); else { still(); keep(); history.pushState({ left }, '', to) }
  here = location.pathname; tell(); if (top) { still(); scrollTo(0, 0); rest() }
}
export function Link({ href, onClick, ...p }: AnchorHTMLAttributes<HTMLAnchorElement> & { href: string }) {
  return <a href={href} {...p} onClick={e => { onClick?.(e); if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.shiftKey || e.button || p.target) return; e.preventDefault(); go(href) }} />
}
export type Params = Record<string, string>
export type Screen = ComponentType<{ params: Params }>
/** '/staff/orders/:id' against a path. Returns the named parts, or null. */
export function match(pattern: string, path: string): Params | null {
  const a = pattern.split('/').filter(Boolean), b = path.split('/').filter(Boolean); if (a.length !== b.length) return null
  const out: Params = {}; for (let i = 0; i < a.length; i++) if (a[i][0] === ':') { try { out[a[i].slice(1)] = decodeURIComponent(b[i]) } catch { return null } } else if (a[i] !== b[i]) return null; return out
}
