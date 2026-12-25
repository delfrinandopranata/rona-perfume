// Messages to this phone or tablet while it sleeps. Asked for by one person on one device, and gone when they sign out or somebody else signs in.
import { useSyncExternalStore } from 'react'
import { staff } from '../lib/api.ts'
import { lang, langs, t } from '../lib/lang.ts'
import type { Me } from './me.ts'
import { freshen } from './work.ts'

const flag = 'rona.push', subs = new Set<() => void>()
const able = 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window
let on = false, trouble = ''
const set = (v: boolean, why = '') => { on = v; trouble = why; subs.forEach(f => f()) }
const mine = () => { try { return localStorage.getItem(flag) } catch { return null } }
const remember = (who: string | null) => { try { if (who) localStorage.setItem(flag, who); else localStorage.removeItem(flag) } catch { /* Lasts until the page closes. */ } }
const bytes = (k: string) => Uint8Array.from(atob(k.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0))
const idOf = async (address: string) => [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(address)))].map(x => x.toString(16).padStart(2, '0')).join('')
const current = async () => (await (await navigator.serviceWorker.getRegistration())?.pushManager.getSubscription()) ?? null

/** The message arrives without any text, so the device keeps the words in the person's language. */
export const keepWords = async () => { if (on) await (await caches.open('rona-words')).put('/words', new Response(JSON.stringify({ title: t('al.new'), body: t('pu.body'), lang: langs[lang()].code }))) }
async function join(me: Me) {
  const reg = await navigator.serviceWorker.getRegistration(), key = me.push!.key; if (!reg?.active) throw new Error('no worker')
  let s = await reg.pushManager.getSubscription()
  // Made for an earlier key, so nothing sent now would arrive.
  if (s && s.options.applicationServerKey && String(new Uint8Array(s.options.applicationServerKey)) !== String(bytes(key))) { await s.unsubscribe(); s = null }
  s ??= await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: bytes(key) })
  if (!me.push!.devices.includes(await idOf(s.endpoint))) await staff.do('push.join', { address: s.endpoint })
  remember(me.staff); set(true); await keepWords()
}
const forget = async () => { const s = await current(); await s?.unsubscribe(); remember(null); if (await caches.has('rona-words')) await caches.delete('rona-words'); set(false); return s }
/** On each sign-in: the same person keeps what they chose here, anyone else starts without it. */
export async function settlePush(me: Me) {
  if (!able || !mine()) return
  try { if (me.push && mine() === me.staff && Notification.permission === 'granted') await join(me); else await forget() } catch { /* Tried again when the page opens next. */ }
}
export async function setPush(me: Me, v: boolean) {
  try {
    if (!v) { const s = await forget(); if (s) await staff.do('push.leave', { address: s.endpoint }); return }
    // Asked straight from the tap, or the browser refuses to ask.
    if (await Notification.requestPermission() !== 'granted') return set(false, 'pu.denied')
    await join(me)
  } catch { set(on, 'pu.failed') }
}
/** Before signing out, while the server still knows this person. */
export const quitPush = async () => { if (able && mine()) await forget().catch(() => {}) }
export const canPush = (me: Me) => able && !!me.push
export const usePush = () => { const f = (g: () => void) => { subs.add(g); return () => subs.delete(g) }; return [useSyncExternalStore(f, () => on), useSyncExternalStore(f, () => trouble)] as const }
// A page that is open hears of the order at the same moment, instead of at its next look.
if (able) navigator.serviceWorker.addEventListener('message', e => { if (e.data === 'order') freshen() })
