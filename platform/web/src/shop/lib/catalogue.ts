import type { Item, Level, Scent } from './types.ts'

/** Groups the server's SKU list into fragrances. Anything outside the four sellable kinds is dropped again here. */
export function group(items: Item[]): Scent[] {
  const out = new Map<string, Scent>()
  for (const item of items) {
    if (!['bottle', 'partner', 'vial', 'kit'].includes(item.kind) || !(item.price > 0)) continue
    const { id: _i, code: _c, kind: _k, ml: _m, edition: _e, price: _p, stock: _s, ...scent } = item
    const at = out.get(item.slug)
    if (at) at.items.push(item); else out.set(item.slug, { ...scent, items: [item] })
  }
  for (const s of out.values()) s.items.sort((a, b) => b.ml - a.ml)
  return [...out.values()]
}
export const level = (item: Item, store: string): Level => item.stock.find(s => s.store === store)?.level ?? 'none'
export const findItem = (all: Scent[], sku: string): Item | null => all.flatMap(s => s.items).find(i => i.id === sku) ?? null
export const isSet = (s: Pick<Scent, 'family' | 'items'>): boolean => s.items.some(i => i.kind === 'kit')
export const mainItem = (s: Scent): Item => s.items[0]!
