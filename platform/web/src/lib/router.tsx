import { useSyncExternalStore } from 'react'
import type { AnchorHTMLAttributes, ComponentType } from 'react'

const subs = new Set<() => void>(), tell = () => subs.forEach(f => f())
addEventListener('popstate', tell)
export const useUrl = () => useSyncExternalStore(f => { subs.add(f); return () => subs.delete(f) }, () => location.pathname + location.search)
export function go(to: string, replace = false) { history[replace ? 'replaceState' : 'pushState'](null, '', to); tell(); if (!replace) { scrollTo(0, 0); requestAnimationFrame(() => document.getElementById('main')?.focus({ preventScroll: true })) } }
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
