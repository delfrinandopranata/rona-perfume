import type { Lang, Market } from './types.ts'

/** /my/en/scent/pagi. Country and language are independent parts of the address. */
export interface Route { market: Market; lang: Lang; page: Page; slug: string; query: string }
export const pages = ['', 'collection', 'scent', 'finder', 'compare', 'sets', 'bag', 'checkout', 'order', 'member', 'journal', 'gift', 'visit', 'help'] as const
export type Page = (typeof pages)[number]
export const codes = ['id', 'ms', 'en'] as const

export function parse(path: string, query = '', fallback: { market: Market; lang: Lang } = { market: 'ID', lang: 0 }): Route | null {
  const [m = '', l = '', page = '', slug = '', ...rest] = path.split('/').filter(Boolean)
  if (!m) return { ...fallback, page: '', slug: '', query }
  const lang = (codes as readonly string[]).indexOf(l), found = pages.find(p => p === page)
  if (!['id', 'my'].includes(m) || lang < 0 || found === undefined || rest.length || (slug && !/^[a-z0-9-]{1,60}$/.test(slug))) return null
  return { market: m.toUpperCase() as Market, lang: lang as Lang, page: found, slug, query }
}
/** An address as people type it or find it in a message: in capitals, with a full stop behind it, or without its country or language. Null when it leads nowhere. */
export function mend(path: string, fallback: { market: Market; lang: Lang }): string | null {
  const parts = path.toLowerCase().replace(/[^a-z0-9]+$/, '').split('/').filter(Boolean)
  if (!['id', 'my'].includes(parts[0] ?? '')) parts.unshift(fallback.market.toLowerCase())
  if (!(codes as readonly string[]).includes(parts[1] ?? '')) parts.splice(1, 0, codes[fallback.lang])
  const r = parse('/' + parts.join('/')); return r && href(r, r.page, r.slug)
}
export const href = (r: { market: Market; lang: Lang }, page: Page = '', slug = '', query = ''): string =>
  '/' + [r.market.toLowerCase(), codes[r.lang], page, slug].filter(Boolean).join('/') + (query ? '?' + query : '')
/** The scents named in a shared address, as in ?s=pagi,sela. A message can put a full stop behind it. It holds product names only, nothing about who sent it. */
export const shared = (query: string): string[] => [...new Set((new URLSearchParams(query).get('s') ?? '').toLowerCase().split(/[^a-z0-9-]+/).filter(x => /^[a-z0-9-]{1,60}$/.test(x)))].slice(0, 30)
export const sharing = (slugs: string[]): string => 's=' + slugs.slice(0, 30).join(',')
/** Other languages for the same country. Another country is a different offer, not a translation. */
export const alternates = (r: Route) => ([0, 1, 2] as Lang[]).map(lang => ({ hreflang: `${codes[lang]}-${r.market}`, href: href({ market: r.market, lang }, r.page, r.slug) }))
/** Pages with personal or passing content stay out of search engines. */
export const indexable = (r: Route): boolean => ['', 'collection', 'scent', 'journal', 'sets', 'help'].includes(r.page) && !r.query
