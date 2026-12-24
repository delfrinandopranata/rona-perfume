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
/** Three vials the customer chose as one set. A set lasts only while the bag still holds its vials. */
export type Sets = Record<Market, string[][]>
export const noSets = (): Sets => ({ ID: [], MY: [] })
export function fit(lines: Line[], sets: string[][]): string[][] {
  const left = new Map(lines.map(l => [l.sku, l.qty]))
  return sets.filter(x => { const need = new Map<string, number>(); for (const k of x) need.set(k, (need.get(k) ?? 0) + 1); if ([...need].some(([k, n]) => (left.get(k) ?? 0) < n)) return false; for (const [k, n] of need) left.set(k, left.get(k)! - n); return true })
}
export const count = (lines: Line[]): number => lines.reduce((n, l) => n + l.qty, 0)
/** Lines that cannot be bought at this store now. They stay in the bag until the customer decides. */
export const stale = (all: Scent[], lines: Line[], store: string): string[] =>
  lines.filter(l => { const i = findItem(all, l.sku); return !i || level(i, store) === 'none' }).map(l => l.sku)
/** What differs between the quote the customer read and a new one. Any entry needs their review. */
export function quoteChanges(was: Quote, now: Quote): { sku: string; name: string; from: number; to: number }[] {
  const out = now.lines.map(l => ({ sku: l.sku, name: l.name, from: was.lines.find(x => x.sku === l.sku)?.net ?? 0, to: l.net })).filter(d => d.from !== d.to)
  if (!out.length && was.total !== now.total) out.push({ sku: '', name: '', from: was.total, to: now.total })
  return out
}
