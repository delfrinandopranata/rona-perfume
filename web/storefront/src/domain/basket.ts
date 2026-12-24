import type { Line, Market, Offer, Quote, Scent } from '../types.ts'
import { buyable } from './search.ts'

export type Baskets = Record<Market, Line[]>
export const emptyBaskets = (): Baskets => ({ ID: [], MY: [] })
export const maxQty = 9

/** Two composed sets are the same line only when they hold the same vials. */
export const lineKey = (l: Pick<Line, 'sku' | 'parts'>): string => [l.sku, ...[...(l.parts ?? [])].sort()].join('+')

export function setQty(b: Baskets, market: Market, item: string | Pick<Line, 'sku' | 'parts'>, qty: number): Baskets {
  const want = typeof item === 'string' ? { sku: item } : item, k = lineKey(want)
  if (!Number.isInteger(qty) || qty < 0) throw new RangeError('QTY')
  const n = Math.min(qty, maxQty), lines = b[market]
  const next = n === 0 ? lines.filter(l => lineKey(l) !== k)
    : lines.some(l => lineKey(l) === k) ? lines.map(l => (lineKey(l) === k ? { ...l, qty: n } : l))
    : [...lines, { ...want, qty: n }]
  return { ...b, [market]: next }
}
export const count = (lines: Line[]): number => lines.reduce((n, l) => n + l.qty, 0)

export function findOffer(all: Scent[], sku: string): { scent: Scent; offer: Offer } | null {
  for (const scent of all) for (const offer of scent.offers) if (offer.sku === sku) return { scent, offer }
  return null
}
/** Lines that can no longer be bought. They stay in the basket until the customer decides. */
export const stale = (all: Scent[], lines: Line[]): string[] => lines.filter(l => {
  const hit = findOffer(all, l.sku)
  if (!hit || hit.scent.status !== 'active' || !buyable(hit.offer) || l.qty > hit.offer.limit) return true
  return hit.scent.compose ? !partsOk(all, l.parts ?? [], hit.scent.compose, l.qty) : Boolean(l.parts?.length)
}).map(lineKey)

/** A set needs every vial in stock, counting repeats and the number of sets. */
export function partsOk(all: Scent[], parts: string[], size: number, sets = 1): boolean {
  return parts.length === size && [...new Set(parts)].every(sku => {
    const hit = findOffer(all, sku)
    return Boolean(hit && hit.scent.status === 'active' && hit.offer.kind === 'sample' && buyable(hit.offer)
      && parts.filter(p => p === sku).length * sets <= hit.offer.limit)
  })
}

/** What differs between the quote the customer read and a new one. Any entry needs their review. */
export function quoteChanges(was: Quote, now: Quote): { sku: string; from: number; to: number }[] {
  const skus = new Set([...was.lines, ...now.lines].map(lineKey))
  const out = [...skus].map(sku => ({
    sku,
    from: was.lines.find(l => lineKey(l) === sku)?.total ?? 0,
    to: now.lines.find(l => lineKey(l) === sku)?.total ?? 0,
  })).filter(d => d.from !== d.to)
  if (!out.length && was.total !== now.total) out.push({ sku: '', from: was.total, to: now.total })
  return out
}
const key = 'rona.basket.v1'
type Store = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>
/** Only SKU codes and quantities are kept on the device. */
export function loadBaskets(store: Store): Baskets {
  try {
    const raw = JSON.parse(store.getItem(key) ?? 'null')
    const clean = (v: unknown): Line[] => {
      const seen = new Set<string>()
      return Array.isArray(v) ? v.filter((l): l is Line => {
        const ok = l && typeof l.sku === 'string' && l.sku.length < 40 && Number.isInteger(l.qty) && l.qty > 0 && l.qty <= maxQty
          && (l.parts === undefined || (Array.isArray(l.parts) && l.parts.length <= 6 && l.parts.every((p: unknown) => typeof p === 'string' && p.length < 40)))
          && !seen.has(lineKey(l))
        if (ok) seen.add(lineKey(l))
        return Boolean(ok)
      }).map(({ sku, qty, parts }) => (parts ? { sku, qty, parts } : { sku, qty })) : []
    }
    return { ID: clean(raw?.ID), MY: clean(raw?.MY) }
  } catch { return emptyBaskets() }
}
export function saveBaskets(store: Store, b: Baskets): void {
  try { b.ID.length + b.MY.length ? store.setItem(key, JSON.stringify(b)) : store.removeItem(key) } catch { /* private mode: keep it in memory */ }
}
