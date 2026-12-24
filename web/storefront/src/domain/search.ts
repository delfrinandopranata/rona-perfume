import type { Family, Market, Offer, Scent } from '../types.ts'
import { noteWords } from './notes.ts'

export interface Filters {
  q: string
  family: Family | ''
  house: string
  format: 'bottle' | 'sample' | 'set' | ''
  max: number | null
  intensity: 'soft' | 'medium' | 'strong' | ''
  available: boolean
}
export const noFilters: Filters = { q: '', family: '', house: '', format: '', max: null, intensity: '', available: false }

/** What a customer may see: active, priced in this market, and never a tester. */
export const sellable = (s: Scent): Offer[] =>
  s.status !== 'active' ? [] : s.offers.filter(o => o.kind !== 'tester' && o.price !== null)
export const visible = (all: Scent[]): Scent[] => all.filter(s => sellable(s).length > 0)
export const buyable = (o: Offer): boolean => o.kind !== 'tester' && o.price !== null && (o.availability === 'in' || o.availability === 'low')

const words: Record<Family, string[]> = {
  fresh: ['segar', 'fresh', 'citrus', 'ringan', 'light'],
  floral: ['bunga', 'floral', 'flower', 'bungaan'],
  woody: ['kayu', 'woody', 'wood', 'kayuan', 'hangat', 'warm'],
  mixed: ['sampel', 'sample', 'set', 'trio', 'discovery'],
}
export const fold = (s: string): string =>
  s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, ' ').trim()

/** Edit distance that counts a swapped pair as one slip, stopping once past the limit. */
export function slips(a: string, b: string, limit: number): number {
  if (Math.abs(a.length - b.length) > limit) return limit + 1
  let before: number[] = [], last = Array.from({ length: b.length + 1 }, (_, i) => i)
  for (let i = 1; i <= a.length; i++) {
    const row = [i]
    for (let j = 1; j <= b.length; j++) {
      const same = a[i - 1] === b[j - 1] ? 0 : 1
      let n = Math.min(last[j]! + 1, row[j - 1]! + 1, last[j - 1]! + same)
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) n = Math.min(n, before[j - 2]! + 1)
      row.push(n)
    }
    if (Math.min(...row) > limit) return limit + 1
    before = last; last = row
  }
  return last[b.length]!
}
function near(term: string, word: string): number {
  if (word === term) return 3
  if (term.length >= 2 && word.startsWith(term)) return 2
  const limit = term.length >= 8 ? 2 : term.length >= 4 ? 1 : 0
  return limit && slips(term, word, limit) <= limit ? 1 : 0
}
const index = (s: Scent): string[] => fold([
  s.name, s.house, ...words[s.family], ...(s.contains ?? []),
  ...[...s.notes.opening, ...s.notes.heart, ...s.notes.base].flatMap(noteWords),
].join(' ')).split(' ')

/** Every word typed must match something. Zero means no match. */
export function relevance(s: Scent, q: string): number {
  const terms = fold(q).split(' ').filter(Boolean)
  if (!terms.length) return 1
  const own = index(s), name = fold(s.name).split(' ')
  let score = 0
  for (const t of terms) {
    const best = Math.max(...own.map(w => near(t, w)))
    if (!best) return 0
    score += best + Math.max(...name.map(w => near(t, w)))
  }
  return score
}
const band = (n: number) => (n <= 2 ? 'soft' : n === 3 ? 'medium' : 'strong')

export function search(all: Scent[], f: Filters): Scent[] {
  return visible(all)
    .map((s, i) => ({ s, i, r: relevance(s, f.q) }))
    .filter(({ s, r }) => r > 0
      && (!f.family || s.family === f.family)
      && (!f.house || s.house === f.house)
      && (!f.intensity || band(s.intensity) === f.intensity)
      // One offer has to satisfy format, budget and stock together.
      && sellable(s).some(o => (!f.format || o.kind === f.format) && (f.max === null || o.price! <= f.max) && (!f.available || buyable(o))))
    .sort((a, b) => b.r - a.r || a.i - b.i)
    .map(x => x.s)
}
/** Filter choices come only from visible scents, so hidden houses never leak. */
export function facets(all: Scent[]) {
  const seen = visible(all)
  return {
    houses: [...new Set(seen.map(s => s.house))],
    families: [...new Set(seen.map(s => s.family))],
    formats: [...new Set(seen.flatMap(s => sellable(s).map(o => o.kind)))] as ('bottle' | 'sample' | 'set')[],
  }
}
export const budgets: Record<Market, number[]> = { ID: [150000, 400000, 700000], MY: [5000, 12000, 21000] }

export function toQuery(f: Filters): string {
  const p = new URLSearchParams()
  if (f.q.trim()) p.set('q', f.q.trim())
  for (const k of ['family', 'house', 'format', 'intensity'] as const) if (f[k]) p.set(k, f[k])
  if (f.max !== null) p.set('max', String(f.max))
  if (f.available) p.set('available', '1')
  return p.toString()
}
export function fromQuery(query: string): Filters {
  const p = new URLSearchParams(query)
  const pick = <T extends string>(k: string, ok: readonly T[]) => (ok.includes(p.get(k) as T) ? p.get(k) as T : '' as const)
  const max = p.get('max')
  return {
    q: (p.get('q') ?? '').slice(0, 80),
    family: pick('family', ['fresh', 'floral', 'woody', 'mixed'] as const),
    house: (p.get('house') ?? '').slice(0, 80),
    format: pick('format', ['bottle', 'sample', 'set'] as const),
    intensity: pick('intensity', ['soft', 'medium', 'strong'] as const),
    max: max && /^\d{1,9}$/.test(max) ? Number(max) : null,
    available: p.get('available') === '1',
  }
}
