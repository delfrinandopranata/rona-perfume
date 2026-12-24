// Words in Indonesian, Malay and English. Language is chosen by the person and never changes the market.
import { useSyncExternalStore } from 'react'

export type Lang = 0 | 1 | 2
export type Pack = Record<string, [string, string, string]>
export const langs = [{ lang: 0, code: 'id', name: 'Indonesia' }, { lang: 1, code: 'ms', name: 'Melayu' }, { lang: 2, code: 'en', name: 'English' }] as const
const words: Pack = {}, watchers = new Set<() => void>()
/** Later packs may add keys. A key with two meanings is a mistake, so it is reported in development. */
export function addPack(p: Pack) { for (const [k, v] of Object.entries(p)) { if (import.meta.env.DEV && words[k] && words[k].join() !== v.join()) console.warn('Word defined twice:', k); words[k] = v } }
const stored = () => { try { return localStorage.getItem('rona.lang') } catch { return null } }
let current: Lang = ((): Lang => { const s = stored(); if (s && /^[012]$/.test(s)) return +s as Lang; const l = navigator.language.slice(0, 2); return l === 'ms' ? 1 : l === 'en' ? 2 : 0 })()
document.documentElement.lang = langs[current].code
export const lang = () => current
export function setLang(l: Lang) { current = l; try { localStorage.setItem('rona.lang', String(l)) } catch { /* private window */ } document.documentElement.lang = langs[l].code; watchers.forEach(f => f()) }
export const useLang = () => useSyncExternalStore(f => { watchers.add(f); return () => watchers.delete(f) }, lang)
export const has = (key: string) => key in words
/** t('cart.count', { n: 2 }) fills {n}. An unknown key shows itself, so gaps are visible in review. */
export function t(key: string, vars?: Record<string, string | number>) { const w = words[key]?.[current] ?? key; return vars ? w.replace(/\{(\w+)\}/g, (m, k) => String(vars[k] ?? m)) : w }
/** Pick from a server value that carries all three languages. */
export const pick = (v: string[] | undefined) => v?.[current] ?? ''
