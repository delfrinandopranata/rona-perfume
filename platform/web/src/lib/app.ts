// The installed app: its offline copy, new releases and the home screen.
import { useSyncExternalStore } from 'react'

interface InstallEvent extends Event { prompt: () => Promise<{ outcome: string }> }
const subs = new Set<() => void>(), standalone = matchMedia('(display-mode: standalone)').matches || (navigator as { standalone?: boolean }).standalone === true
/** `install`: the browser can add it now, only the person can (Safari on a phone), or neither. */
let state: { fresh: boolean; install: 'ask' | 'manual' | null } = { fresh: false, install: !standalone && 'standalone' in navigator && navigator.maxTouchPoints > 0 ? 'manual' : null }
let waiting: ServiceWorker | null = null, offer: InstallEvent | null = null, mine = false
const agreed = 'rona.renewed'
const set = (p: Partial<typeof state>) => { state = { ...state, ...p }; subs.forEach(f => f()) }
export const useApp = () => useSyncExternalStore(f => { subs.add(f); return () => subs.delete(f) }, () => state)
export async function install() { const e = offer; offer = null; set({ install: null }); await e?.prompt() }
/** Moves to the new release. Only the page that asked reloads by itself, so another tab never loses its work.
 *  The browser keeps the old worker while any request of any tab is open, for minutes if a file never comes. The page itself always loads from the network, so it does not wait for that, and the next page knows that the change of worker is already agreed. */
export function renew() {
  mine = true; if (waiting?.state !== 'installed') return location.reload()
  waiting.postMessage('now'); setTimeout(() => { try { sessionStorage.setItem(agreed, '1') } catch { /* The offer then shows once more. */ } location.reload() }, 3000)
}

export function start() {
  addEventListener('beforeinstallprompt', e => { e.preventDefault(); offer = e as InstallEvent; set({ install: 'ask' }) }); addEventListener('appinstalled', () => set({ install: null }))
  if (!import.meta.env.PROD || !('serviceWorker' in navigator)) return
  const sw = navigator.serviceWorker, known = !!sw.controller; let settled = false
  try { settled = !!sessionStorage.getItem(agreed); sessionStorage.removeItem(agreed) } catch { /* private window */ }
  sw.addEventListener('controllerchange', () => { if (mine) location.reload(); else if (settled) settled = false; else if (known) set({ fresh: true }) })
  addEventListener('load', async () => {
    try {
      const r = await sw.register('/sw.js'), ready = (w: ServiceWorker | null) => { if (w && sw.controller) { waiting = w; set({ fresh: true }) } }
      if (settled && r.waiting) r.waiting.postMessage('now'); else { settled = false; ready(r.waiting) } r.addEventListener('updatefound', () => { const w = r.installing; w?.addEventListener('statechange', () => { if (w.state === 'installed') ready(w) }) })
      // This page loaded before its offline copy existed, so hand over what it already has.
      const live = (await sw.ready).active; live?.postMessage({ files: performance.getEntriesByType('resource').map(e => new URL(e.name)).filter(u => u.origin === location.origin).map(u => u.pathname) })
      let last = Date.now(); addEventListener('visibilitychange', () => { if (!document.hidden && Date.now() - last > 600000) { last = Date.now(); r.update().catch(() => {}) } }); setInterval(() => { r.update().catch(() => {}) }, 3600000)
    } catch { /* The site works without an offline copy. */ }
  })
}
