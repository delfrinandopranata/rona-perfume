import type { Family, Item, Market, Scent } from './types.ts'
import { isSet, level } from './catalogue.ts'

export type Format = 'bottle' | 'vial' | 'kit'
export type Strength = 'soft' | 'medium' | 'strong'
export type Occasion = 'day' | 'evening'
export interface Filters { q: string; occasion: Occasion | ''; family: Family | ''; house: string; format: Format | ''; max: number | null; intensity: Strength | ''; available: boolean; sort: 'low' | 'high' | 'rated' | '' }
export const noFilters: Filters = { q: '', occasion: '', family: '', house: '', format: '', max: null, intensity: '', available: false, sort: '' }
export const formatOf = (i: Item): Format => (i.kind === 'partner' ? 'bottle' : i.kind)
export const strength = (n: number): Strength => (n <= 2 ? 'soft' : n === 3 ? 'medium' : 'strong')

const words: Record<Family, string> = {
  fresh: 'segar fresh ringan light', floral: 'bunga floral flower', woody: 'kayu woody wood', amber: 'amber damar resin hangat warm', mixed: 'sampel sample set discovery',
}
// How people say when they wear it and how strong it is. No word here promises how long it lasts.
const moments: Record<string, string> = { day: 'siang harian kantor kerja pejabat day daytime daily everyday office work', evening: 'malam evening night kencan date dinner', discovery: 'coba cuba try' }
const power: Record<Strength, string> = { soft: 'lembut halus soft subtle gentle', medium: 'sedang sederhana medium moderate', strong: 'kuat strong bold intense' }
/** Words of a whole sentence that say nothing about a scent. They never empty the list. */
const filler = new Set('parfum perfume perfumes fragrance scent scents minyak wangi aroma bau yang untuk buat ke di dan atau dengan pada for a an the and or with to in of my i saya aku mau nak cari want something wangi wangian haruman pewangi botol bottle pria wanita lelaki perempuan cowok cewek laki unisex men man mens women woman womens male female him her ibu mama mak emak ayah bapak bapa papa suami istri isteri pacar kekasih teman kawan anak kakak adik mum mom mother dad father husband wife boyfriend girlfriend friend sister brother'.split(' '))
/** Asking for a low price is no smell either. It puts the lowest price first. */
const thrifty = new Set('murah termurah terjangkau hemat cheap cheapest affordable budget'.split(' '))
// Names shoppers use for the same smell on either side of the strait.
const same = [['melati', 'melur', 'jasmine', 'sambac'], ['cendana', 'sandalwood', 'santal'], ['vetiver', 'vetivert', 'akar wangi'], ['musk', 'kesturi', 'kasturi'], ['jeruk', 'limau', 'citrus', 'sitrus', 'oren', 'orange'], ['teh', 'tea'], ['pir', 'pear'], ['vial', 'sampel', 'sample', 'tester']]

export const fold = (s: string): string =>
  s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, ' ').trim()

/** The words of a search. A size is one word, however it is written. */
const terms = (q: string): string[] => fold(q).replace(/\b(\d+) ml\b/g, '$1ml').split(' ').filter(t => t && !filler.has(t) && !thrifty.has(t))
/** Edit distance that counts a swapped pair as one slip, stopping once past the limit. */
export function slips(a: string, b: string, limit: number): number {
  if (Math.abs(a.length - b.length) > limit) return limit + 1
  let before: number[] = [], last = Array.from({ length: b.length + 1 }, (_, i) => i)
  for (let i = 1; i <= a.length; i++) {
    const row = [i]
    for (let j = 1; j <= b.length; j++) {
      let n = Math.min(last[j]! + 1, row[j - 1]! + 1, last[j - 1]! + (a[i - 1] === b[j - 1] ? 0 : 1))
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
  // Another number is another size or another scent, never a slip.
  if (/\d/.test(term)) return 0
  const limit = term.length >= 8 ? 2 : term.length >= 4 ? 1 : 0
  return limit && slips(term, word, limit) <= limit ? 1 : 0
}
const cache = new WeakMap<Scent, string[]>()
function index(s: Scent): string[] {
  let own = cache.get(s)
  if (!own) {
    const text = ' ' + fold([s.name, s.house, words[s.family], moments[s.occasion] ?? '', ...s.items.map(i => `${i.ml}ml`), isSet(s) ? 'hadiah kado gift present' : power[strength(s.intensity)], ...s.copy.flatMap(c => [c.opening, c.heart, c.drydown, c.synonyms])].join(' ')) + ' '
    own = [...new Set((text + same.filter(g => g.some(w => text.includes(` ${w} `))).flat().join(' ')).split(' ').filter(Boolean))]
    cache.set(s, own)
  }
  return own
}
/** Every word typed must match something. Zero means no match. */
export function relevance(s: Scent, q: string): number {
  const asked = terms(q)
  if (!asked.length) return 1
  const own = index(s), name = fold(s.name).split(' ')
  let score = 0
  for (const t of asked) {
    // One letter left out of a short name, as in "pgi".
    const short = t.length === 3 && name.some(w => w.length === 4 && w[0] === t[0] && slips(t, w, 1) === 1), best = Math.max(short ? 1 : 0, ...own.map(w => near(t, w)))
    if (!best) return 0
    score += best + Math.max(...name.map(w => near(t, w)))
  }
  return score
}
/** A price in a search, as in "di bawah 100 ribu" or "under RM50", taken out of its words and given in the smallest unit. */
export function priced(q: string, market: Market): { q: string; max: number | null } {
  const m = [...q.matchAll(/(?:^|\s)((?:di ?)?bawah|kurang (?:dari|daripada)|maks(?:imal|imum)?|hingga|sampai|under|below|less than|up to|max)?\s*(rp|idr|rm|myr)?\.?\s*(\d[\d.,]*)\s*(ribu|rb|k|juta|jt|ringgit|rupiah)?(?=\s|$)/gi)].find(x => x[1] || x[2] || x[4])
  if (!m) return { q, max: null }
  const unit = m[4]?.toLowerCase() ?? '', thousands = /^(ribu|rb|k)$/.test(unit) ? 1000 : /^(juta|jt)$/.test(unit) ? 1e6 : 1
  // Three digits behind a mark are thousands. Fewer are a fraction.
  const n = Number(m[3]!.replace(/[.,](?=\d{3}(?!\d))/g, '').replace(',', '.').replace(/\.$/, '')) * thousands
  // Nobody means one hundred rupiah.
  const max = market === 'MY' ? Math.round(n * 100) : Math.round(n < 1000 ? n * 1000 : n)
  return max > 0 && Number.isSafeInteger(max) ? { q: q.replace(m[0], ' ').trim(), max } : { q, max: null }
}
const refusal = /(?:^|\s)(?:tanpa|without|no|not|bukan|selain|except|tidak|tak|nggak|gak)(?:\s+(?:too|very|so|any|the|a|smell|scent|of|terlalu|sangat|ada|aroma|bau|wangi|haruman))*(?:\s+(\p{L}[\p{L}-]*(?:\s+(?:and|or|dan|atau)\s+\p{L}[\p{L}-]*)*)|\s*$)/giu
/** What somebody does not want, as in "bunga tanpa melati" or "no musk", taken out of the words of a search. */
export function refused(q: string): { q: string; out: string[] } {
  const out: string[] = []
  const rest = q.replace(refusal, (_, said?: string) => { let add = ' '; for (const w of (said ?? '').toLowerCase().split(/\s+(?:and|or|dan|atau)\s+/)) if (/^(mahal|expensive|pricey)$/.test(w)) add = ' murah '; else if (w && !out.includes(w)) out.push(w); return add })
  return out.length || rest !== q ? { q: rest.replace(/\s+/g, ' ').trim(), out } : { q, out }
}
/** Whether the description of a scent names this. It says nothing about what is in the bottle. */
const described = (s: Scent, word: string): boolean => { const w = fold(word); return !!w && index(s).some(x => x === w || (w.length >= 4 && x.startsWith(w)) || (w.length >= 5 && !/\d/.test(x) && slips(w, x, 1) <= 1)) }
/** A set also counts for the scents it holds, which its description names. */
const names = (all: Scent[], s: Scent, word: string): boolean => described(s, word) || (isSet(s) && all.some(x => !isSet(x) && index(s).includes(fold(x.name)) && described(x, word)))
/** The unwanted words that leave a scent out, and those that no description names. */
export function leftOut(all: Scent[], q: string, market: Market): { out: string[]; unknown: string[] } {
  const said = refused(priced(q, market).q).out; return { out: said.filter(w => all.some(s => names(all, s, w))), unknown: said.filter(w => !all.some(s => names(all, s, w))) }
}
/** What comes nearest to a search that found nothing: scents with some of its words, or else all that the other filters leave. */
export function closest(all: Scent[], f: Filters, store: string, market: Market = 'ID'): { some: boolean; scents: Scent[] } {
  const said = refused(priced(f.q, market).q), asked = terms(said.q), kept = all.filter(s => !said.out.some(w => names(all, s, w))), found = asked.map(q => search(kept, { ...f, q }, store, market)), hits = new Map<Scent, number>()
  if (asked.length > 1) for (const s of found.flat()) hits.set(s, (hits.get(s) ?? 0) + 1)
  return hits.size ? { some: true, scents: [...hits].sort((a, b) => b[1] - a[1]).map(([s]) => s) } : { some: false, scents: f.q.trim() ? search(kept, { ...f, q: '' }, store, market) : [] }
}
/** The filters with a price from the search among them. */
const read = (f: Filters, market: Market): Filters & { out: string[] } => { const said = priced(f.q, market); return { ...f, ...refused(said.q), max: said.max === null ? f.max : Math.min(said.max, f.max ?? Infinity) } }
/** The first size that satisfies format, budget and stock together. */
const fit = (s: Scent, f: Filters, store: string): Item | undefined => s.items.find(i => (!f.format || formatOf(i) === f.format) && (f.max === null || i.price <= f.max) && (!f.available || level(i, store) !== 'none'))
/** The size a tile names, prices and sells. Whoever asks for a vial or a low price is not handed the large bottle. */
export const shown = (s: Scent, f: Filters, store: string, market: Market): Item => fit(s, read(f, market), store) ?? s.items[0]!
export function search(all: Scent[], filters: Filters, store: string, market: Market = 'ID'): Scent[] {
  const f = read(filters, market), sort = f.sort || (fold(f.q).split(' ').some(t => thrifty.has(t)) ? 'low' : '')
  return all.flatMap((s, i) => { const r = relevance(s, f.q), item = fit(s, f, store); return r > 0 && item && !f.out.some(w => names(all, s, w)) && (!f.family || s.family === f.family) && (!f.house || s.house === f.house) && (!f.occasion || s.occasion === f.occasion) && (!f.intensity || strength(s.intensity) === f.intensity) ? [{ s, i, r, price: item.price }] : [] })
    // The price is the one its tile shows. By rating, the one that more people rated goes first among equals, and those without a review come last.
    .sort((a, b) => (sort === 'rated' ? (b.s.rated?.average ?? 0) - (a.s.rated?.average ?? 0) || (b.s.rated?.n ?? 0) - (a.s.rated?.n ?? 0) : sort ? (a.price - b.price) * (sort === 'low' ? 1 : -1) : 0) || b.r - a.r || a.i - b.i).map(x => x.s)
}
/** Choices come only from what the server released for this country, so hidden houses never leak. */
export const facets = (all: Scent[]) => ({
  houses: [...new Set(all.map(s => s.house))], families: [...new Set(all.map(s => s.family))], formats: [...new Set(all.flatMap(s => s.items.map(formatOf)))],
  // The field is free text in the office, so only the moments the shop has a word for are offered.
  occasions: lists.occasion.filter(x => all.some(s => s.occasion === x)),
})
export const budgets: Record<Market, number[]> = { ID: [150000, 400000, 700000], MY: [5000, 12000, 21000] }

const lists = { occasion: ['day', 'evening'], family: ['fresh', 'floral', 'woody', 'amber', 'mixed'], format: ['bottle', 'vial', 'kit'], intensity: ['soft', 'medium', 'strong'], sort: ['low', 'high', 'rated'] } as const
export function toQuery(f: Filters): string {
  const p = new URLSearchParams()
  if (f.q.trim()) p.set('q', f.q.trim())
  for (const k of ['family', 'house', 'format', 'intensity', 'occasion', 'sort'] as const) if (f[k]) p.set(k, f[k])
  if (f.max !== null) p.set('max', String(f.max))
  if (f.available) p.set('available', '1')
  return p.toString()
}
export function fromQuery(query: string): Filters {
  const p = new URLSearchParams(query), max = p.get('max')
  const pick = <T extends string>(k: string, ok: readonly T[]): T | '' => ok.find(x => x === p.get(k)) ?? ''
  return {
    q: (p.get('q') ?? '').slice(0, 80), house: (p.get('house') ?? '').slice(0, 80), available: p.get('available') === '1',
    family: pick('family', lists.family), format: pick('format', lists.format), intensity: pick('intensity', lists.intensity), occasion: pick('occasion', lists.occasion), sort: pick('sort', lists.sort),
    max: max && /^\d{1,9}$/.test(max) ? Number(max) : null,
  }
}
