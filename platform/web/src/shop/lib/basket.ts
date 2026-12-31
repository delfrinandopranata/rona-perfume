import type { Line, Market, Quote, Scent } from './types.ts'
import { findItem, level } from './catalogue.ts'

export type Baskets = Record<Market, Line[]>
export const emptyBaskets = (): Baskets => ({ ID: [], MY: [] })
export const maxQty = 9, maxLines = 20

export function setQty(b: Baskets, market: Market, sku: string, qty: number): Baskets {
  if (!Number.isInteger(qty) || qty < 0) throw new RangeError('QTY')
  const n = Math.min(qty, maxQty), lines = b[market]
  const next = n === 0 ? lines.filter(l => l.sku !== sku) : lines.some(l => l.sku === sku) ? lines.map(l => (l.sku === sku ? { sku, qty: n } : l))
    : lines.length >= maxLines ? lines : [...lines, { sku, qty: n }]
  return { ...b, [market]: next }
}
/** Moves a line between the bag and what is kept for later. Null when there is no room on the other side. The numbers add up, to the most one line may hold. */
export function shift(from: Line[], to: Line[], sku: string): { from: number; to: number } | null {
  const n = from.find(l => l.sku === sku)?.qty ?? 0, there = to.find(l => l.sku === sku)?.qty
  return !n || (there === undefined && to.length >= maxLines) ? null : { from: 0, to: Math.min(maxQty, n + (there ?? 0)) }
}
/** Products kept for later that cost less than on the day they were kept, and less than the customer has already read. */
export const cheaper = (all: Scent[], later: Line[], was: Record<string, number>, read: Record<string, number> = {}) => later.flatMap(l => { const item = findItem(all, l.sku), old = was[l.sku]; return item && old && item.price < old && item.price < (read[l.sku] ?? Infinity) ? [{ item, by: old - item.price }] : [] })
/** Three vials the customer chose as one set. A set lasts only while the bag still holds its vials. */
export type Sets = Record<Market, string[][]>
export const noSets = (): Sets => ({ ID: [], MY: [] })
export function fit(lines: Line[], sets: string[][]): string[][] {
  const left = new Map(lines.map(l => [l.sku, l.qty]))
  return sets.filter(x => { const need = new Map<string, number>(); for (const k of x) need.set(k, (need.get(k) ?? 0) + 1); if ([...need].some(([k, n]) => (left.get(k) ?? 0) < n)) return false; for (const [k, n] of need) left.set(k, left.get(k)! - n); return true })
}
export const count = (lines: Line[]): number => lines.reduce((n, l) => n + l.qty, 0)
/** A bag in an address, as in ?b=sk_x.2,sk_y.1. It holds products and numbers only, nothing about who sent it. A message can put a full stop behind it. */
export const packed = (lines: Line[]): string => 'b=' + lines.slice(0, maxLines).map(l => `${l.sku}.${l.qty}`).join(',')
export function unpacked(query: string): Line[] {
  const out = new Map<string, number>()
  for (const x of (new URLSearchParams(query).get('b') ?? '').split(',')) { const m = /^([\w-]{1,40})\.([1-9])(?!\d)/.exec(x.trim()); if (m && !out.has(m[1]!)) out.set(m[1]!, +m[2]!) }
  return [...out].slice(0, maxLines).map(([sku, qty]) => ({ sku, qty }))
}
/** Puts a bag that somebody sent into the visitor's own. What is there already only grows to the number that was sent, so doing it twice changes nothing. `left` found no room. */
export function join(mine: Line[], theirs: Line[]): { lines: Line[]; left: number } {
  const have = new Set(mine.map(l => l.sku)), fresh = theirs.filter(l => !have.has(l.sku)), room = Math.max(0, maxLines - mine.length)
  return { lines: [...mine.map(l => ({ sku: l.sku, qty: Math.max(l.qty, theirs.find(x => x.sku === l.sku)?.qty ?? 0) })), ...fresh.slice(0, room)], left: Math.max(0, fresh.length - room) }
}
/** Lines that cannot be bought at this store now. They stay in the bag until the customer decides. */
export const stale = (all: Scent[], lines: Line[], store: string): string[] =>
  lines.filter(l => { const i = findItem(all, l.sku); return !i || level(i, store) === 'none' }).map(l => l.sku)
/** What differs between the quote the customer read and a new one. Any entry needs their review. */
export function quoteChanges(was: Quote, now: Quote): { sku: string; name: string; from: number; to: number }[] {
  const out = now.lines.map(l => ({ sku: l.sku, name: l.name, from: was.lines.find(x => x.sku === l.sku)?.net ?? 0, to: l.net })).filter(d => d.from !== d.to)
  if (!out.length && was.total !== now.total) out.push({ sku: '', name: '', from: was.total, to: now.total })
  return out
}
