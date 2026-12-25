// Two soft notes when an order comes in, for a store where nobody is looking at the screen. Off until someone turns it on, on this device only.
import { useSyncExternalStore } from 'react'

const key = 'rona.chime', subs = new Set<() => void>()
let on = false, ctx: AudioContext | null = null
try { on = localStorage.getItem(key) === '1' } catch { /* Private windows may refuse storage. */ }
// A browser stays silent until the page has been touched once, also when the sound was turned on earlier.
const wake = () => { ctx ??= new AudioContext(); if (ctx.state === 'suspended') ctx.resume().catch(() => {}) }
addEventListener('pointerdown', () => { if (on) wake() })
export const loud = () => on
export const useLoud = () => useSyncExternalStore(f => { subs.add(f); return () => subs.delete(f) }, loud)
export function setLoud(v: boolean) { on = v; try { localStorage.setItem(key, v ? '1' : '0') } catch { /* Lasts until the page closes. */ } if (v) { wake(); chime() } subs.forEach(f => f()) }
export function chime() {
  if (!on || !ctx) return
  for (const [i, hz] of [659, 880].entries()) { const o = ctx.createOscillator(), g = ctx.createGain(), t = ctx.currentTime + i * 0.22; o.frequency.value = hz; g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.25, t + 0.02); g.gain.exponentialRampToValueAtTime(0.001, t + 0.9); o.connect(g).connect(ctx.destination); o.start(t); o.stop(t + 1) }
}
