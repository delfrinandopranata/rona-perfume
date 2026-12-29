import type { Catalogue, Item, Level, Scent, Season } from './types.ts'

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
/** A product that the server just refused for want of stock, in one store. */
export interface Refused { sku: string; store: string; level: Level }
/** How old the server's list of products may be, in milliseconds. */
export const LIST_AGE = 600000
export const corrected = (items: Item[], refused: Refused[]): Item[] => !refused.length ? items : items.map(i => { const mine = refused.filter(x => x.sku === i.id); return mine.length ? { ...i, stock: i.stock.map(x => ({ ...x, level: mine.find(y => y.store === x.store)?.level ?? x.level })) } : i })
export const level = (item: Item, store: string): Level => item.stock.find(s => s.store === store)?.level ?? 'none'
/** Whether any store of the country has it, the chosen one first. */
export const placeOf = (item: Item, store: string): string | null => [store, ...item.stock.map(x => x.store)].find(x => level(item, x) !== 'none') ?? null
export const findItem = (all: Scent[], sku: string): Item | null => all.flatMap(s => s.items).find(i => i.id === sku) ?? null
/** The gift seasons that matter for these products, or all of them. Orders are open up to and including the last order day. */
export const seasonsFor = (all: Season[] | undefined, today: string, skus?: string[]) => (all ?? []).filter(x => x.promise >= today && (!skus || !x.sku || skus.includes(x.sku))).map(x => ({ ...x, open: x.cutoff >= today }))
export const isSet = (s: Pick<Scent, 'family' | 'items'>): boolean => s.items.some(i => i.kind === 'kit')
export const mainItem = (s: Scent): Item => s.items[0]!
/** The store that can sell the most of the range now, so a first visit does not open on an empty shelf. */
export const bestStore = (c: Pick<Catalogue, 'stores' | 'items'>): string =>
  c.stores.map(x => ({ id: x.id, n: c.items.filter(i => level(i, x.id) !== 'none').length })).sort((a, b) => b.n - a.n)[0]?.id ?? ''
