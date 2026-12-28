import type { Item, Scent } from './types.ts'
import { findItem, isSet, level } from './catalogue.ts'

export type Step = 'softer' | 'stronger' | 'brighter' | 'deeper' | 'warmer' | 'cooler'
const sides = [['intensity', 'softer', 'stronger'], ['brightness', 'deeper', 'brighter'], ['warmth', 'cooler', 'warmer']] as const
/** How a scent differs from another, the largest step first. */
export const steps = (from: Scent, to: Scent): Step[] => sides.map(([k, less, more]) => ({ d: to[k] - from[k], less, more })).filter(x => x.d).sort((a, b) => Math.abs(b.d) - Math.abs(a.d)).map(x => (x.d < 0 ? x.less : x.more))
/** The scents nearest to this one. A shared family counts like two steps. A set leads to the scents it names as its vials, in that order. */
export function near(all: Scent[], of: Scent, n = 3): Scent[] {
  const rest = all.filter(x => x.slug !== of.slug && !isSet(x))
  if (isSet(of)) return [...new Set(of.copy.flatMap(c => [c.opening, c.heart, c.drydown]))].flatMap(name => rest.filter(x => x.own === of.own && x.name === name))
  const far = (x: Scent) => sides.reduce((a, [k]) => a + Math.abs(x[k] - of[k]), 0) - (x.family === of.family ? 2 : 0)
  return rest.map((x, i) => ({ x, i, d: far(x) })).sort((a, b) => a.d - b.d || a.i - b.i).slice(0, n).map(y => y.x)
}
/** The ready-made set that holds exactly these vials for no more money. It also earns a credit, which loose vials do not. */
export function sameSet(all: Scent[], vials: string[], store: string): { kit: Item; sum: number } | null {
  const items = vials.map(k => findItem(all, k)), slugs = items.map(i => i?.slug); if (items.some(i => i?.kind !== 'vial') || new Set(slugs).size !== slugs.length) return null
  const sum = items.reduce((a, i) => a + i!.price, 0), set = all.find(x => { const inside = isSet(x) ? near(all, x) : []; return inside.length > 0 && inside.length === slugs.length && inside.every(y => slugs.includes(y.slug)) })
  const kit = set?.items.find(i => i.kind === 'kit' && level(i, store) !== 'none' && i.price <= sum); return kit ? { kit, sum } : null
}
