import type { Line, Market } from './types.ts'
import { emptyBaskets, maxLines, maxQty, noSets } from './basket.ts'
import type { Baskets, Sets } from './basket.ts'

// What stays on the device: product codes, saved product names and, only if the customer agrees, order keys.
export type Store = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>
const names = { bag: 'rona.bag.v1', list: 'rona.shortlist.v1', keys: 'rona.keys.v1', pending: 'rona.pending.v1', visits: 'rona.visits.v1', sets: 'rona.sets.v1', market: 'rona.market.v1', store: 'rona.store.v1', seen: 'rona.seen.v1', wait: 'rona.wait.v1', told: 'rona.told.v1', asks: 'rona.asks.v1', later: 'rona.later.v1', was: 'rona.was.v1', low: 'rona.low.v1' }
const read = (s: Store, k: string): unknown => { try { return JSON.parse(s.getItem(k) ?? 'null') } catch { return null } }
const write = (s: Store, k: string, v: unknown) => { try { v === null ? s.removeItem(k) : s.setItem(k, JSON.stringify(v)) } catch { /* private mode: this visit only */ } }

const loadLines = (s: Store, name: string): Baskets => {
  const raw = read(s, name) as Record<string, unknown> | null
  const clean = (v: unknown): Line[] => {
    const seen = new Set<string>(), out: Line[] = []
    for (const l of Array.isArray(v) ? v : []) if (typeof l?.sku === 'string' && l.sku.length < 80 && Number.isInteger(l.qty) && l.qty > 0 && l.qty <= maxQty && !seen.has(l.sku)) { seen.add(l.sku); out.push({ sku: l.sku, qty: l.qty }) }
    return out.slice(0, maxLines)
  }
  return raw ? { ID: clean(raw.ID), MY: clean(raw.MY) } : emptyBaskets()
}
export const loadBaskets = (s: Store) => loadLines(s, names.bag)
/** Products the customer took out of the bag to buy another time. */
export const loadLater = (s: Store) => loadLines(s, names.later)
export const saveLater = (s: Store, b: Baskets) => write(s, names.later, b.ID.length + b.MY.length ? b : null)
/** The price of each product on the day it was kept for later, so a change can be told. Only of products that are still kept. */
export type Was = Record<string, number>
const loadPrices = (s: Store, name: string): Was => { const v = read(s, name); return Object.fromEntries((v && typeof v === 'object' && !Array.isArray(v) ? Object.entries(v) : []).filter((e): e is [string, number] => e[0].length < 80 && Number.isSafeInteger(e[1]) && (e[1] as number) > 0).slice(0, 2 * maxLines)) }
export const loadWas = (s: Store) => loadPrices(s, names.was)
/** The lower prices that the customer has already read in the bag, so the front page names each one once. */
export const loadLow = (s: Store) => loadPrices(s, names.low)
export const addLow = (s: Store, seen: Was) => { const has = loadLow(s), all = { ...has, ...seen }; if (Object.entries(seen).some(([k, n]) => has[k] !== n)) write(s, names.low, Object.fromEntries(Object.entries(all).slice(-2 * maxLines))) }
export const saveWas = (s: Store, w: Was, b: Baskets) => { const l = [...b.ID, ...b.MY].filter(x => w[x.sku]).map(x => [x.sku, w[x.sku]]); write(s, names.was, l.length ? Object.fromEntries(l) : null) }
export const saveBaskets = (s: Store, b: Baskets) => write(s, names.bag, b.ID.length + b.MY.length ? b : null)
export function loadSets(s: Store): Sets { const raw = read(s, names.sets) as Record<string, unknown> | null, clean = (v: unknown) => (Array.isArray(v) ? v : []).filter((x): x is string[] => Array.isArray(x) && x.length === 3 && x.every(k => typeof k === 'string' && k.length < 80)).slice(0, 20); return raw ? { ID: clean(raw.ID), MY: clean(raw.MY) } : noSets() }
export const saveSets = (s: Store, v: Sets) => write(s, names.sets, v.ID.length + v.MY.length ? v : null)
export const loadList = (s: Store): string[] => { const v = read(s, names.list); return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string' && /^[a-z0-9-]{1,60}$/.test(x)).slice(0, 30) : [] }
export const saveList = (s: Store, l: string[]) => write(s, names.list, l.length ? l : null)

/** Sold-out sizes that the customer wants to hear about, by product code. Nobody but this device knows them. */
export const loadWait = (s: Store): string[] => { const v = read(s, names.wait); return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string' && x.length > 0 && x.length < 80).slice(0, 30) : [] }
export const saveWait = (s: Store, l: string[]) => write(s, names.wait, l.length ? l.slice(0, 30) : null)

/** The scents opened in this tab, newest first. It goes when the tab closes, because a phone or a store tablet can have more than one user. */
export const loadSeen = (s: Store): string[] => { const v = read(s, names.seen); return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string' && /^[a-z0-9-]{1,60}$/.test(x)).slice(0, 6) : [] }
export const addSeen = (s: Store, slug: string) => write(s, names.seen, [slug, ...loadSeen(s).filter(x => x !== slug)].slice(0, 6))

/** The answers of the store that were already on the screen, by their time. */
export const loadTold = (s: Store): number[] => { const v = read(s, names.told); return Array.isArray(v) ? v.filter((x): x is number => Number.isSafeInteger(x)).slice(0, 30) : [] }
export const addTold = (s: Store, at: number | null) => { const all = loadTold(s); if (at && !all.includes(at)) write(s, names.told, [at, ...all].slice(0, 30)) }

/** Questions about a perfume from this device, newest first. Each key opens one question and its answer, and nothing else. */
export interface Asked { key: string; market: Market; slug: string }
export const loadAsks = (s: Store): Asked[] => { const v = read(s, names.asks); return (Array.isArray(v) ? v : []).filter(a => typeof a?.key === 'string' && readKey(a.key) && (a.market === 'ID' || a.market === 'MY') && typeof a.slug === 'string' && /^[a-z0-9-]{1,60}$/.test(a.slug)).slice(0, 10) }
export const saveAsks = (s: Store, l: Asked[]) => write(s, names.asks, l.length ? l.slice(0, 10) : null)

// Order keys. The server stores only a digest, so the key is the one way back to an order without an account.
const alphabet = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ'
export const newKey = (): string => Array.from(crypto.getRandomValues(new Uint8Array(40)), b => alphabet[b & 31]).join('')
export const showKey = (k: string): string => k.match(/.{1,5}/g)!.join('-')
/** Accepts pasted or retyped keys. Returns null when it cannot be one. */
export const readKey = (typed: string): string | null => { const k = typed.toUpperCase().replace(/[^A-Z0-9]/g, ''); return k.length === 40 && [...k].every(c => alphabet.includes(c)) ? k : null }
export interface Held { key: string; market: Market; at: number }
const held = (v: unknown): Held[] => (Array.isArray(v) ? v : []).filter(h => typeof h?.key === 'string' && readKey(h.key) && (h.market === 'ID' || h.market === 'MY') && Number.isSafeInteger(h.at)).slice(0, 30)
/** Orders and store visits each have their own keys. */
export type Ring = 'keys' | 'visits'
export const loadKeys = (visit: Store, kept: Store, ring: Ring = 'keys'): Held[] => {
  const all = [...held(read(visit, names[ring])), ...held(read(kept, names[ring]))]
  return all.filter((h, i) => all.findIndex(x => x.key === h.key) === i).sort((a, b) => b.at - a.at)
}
export function addKey(visit: Store, kept: Store, h: Held, keep: boolean, ring: Ring = 'keys') {
  const to = keep ? kept : visit
  write(to, names[ring], [h, ...held(read(to, names[ring])).filter(x => x.key !== h.key)])
}
/** Names the order that a link means by its place on this device. Its key never stands in an address. */
export const nthOf = (nth: number) => nth ? `n=${nth + 1}` : ''
export const fromNth = (query: string, mine: Held[]): string => mine[Number(/^n=([1-9]\d?)$/.exec(query)?.[1] ?? 1) - 1]?.key ?? ''
/** An order that was sent but not yet answered. Only its key is kept, never the form. */
export interface Pending { key: string; market: Market; /** The customer asked to keep the key on this device. */ keep?: boolean; /** When it was sent. */ at?: number }
/** How long an order may still arrive after the page that sent it has gone. Until then "no such order" is not yet an answer. */
export const landing = 15000
/** Stays with the tab. Only when the customer asked to keep the key does it also outlive the tab, as the key itself would. */
export const loadPending = (visit: Store, kept: Store): Pending | null => { for (const s of [visit, kept]) { const p = read(s, names.pending) as Pending | null; if (p && typeof p.key === 'string' && readKey(p.key)) return p } return null }
export const savePending = (visit: Store, kept: Store, p: Pending | null) => { write(visit, names.pending, p); write(kept, names.pending, p?.keep ? p : null) }
/** The country last visited, so opening the app again lands in the same shop. */
export const loadMarket = (s: Store): Market => (read(s, names.market) === 'MY' ? 'MY' : 'ID')
export const saveMarket = (s: Store, m: Market) => write(s, names.market, m === 'MY' ? m : null)
/** The store the customer chose in each country, so a reload never moves the pickup to another one. */
export const loadStores = (s: Store): Partial<Record<Market, string>> => { const raw = read(s, names.store) as Record<string, unknown> | null, one = (v: unknown) => (typeof v === 'string' && v.length < 80 ? v : undefined); return { ID: one(raw?.ID), MY: one(raw?.MY) } }
export const saveStores = (s: Store, v: Partial<Record<Market, string>>) => write(s, names.store, v.ID || v.MY ? v : null)
/** Whether a key belongs to the shop. No key at all means that everything was cleared. */
export const ours = (k: string | null): boolean => k === null || Object.values(names).includes(k)
export const forget = (...stores: Store[]) => { for (const s of stores) for (const k of Object.values(names)) write(s, k, null) }
