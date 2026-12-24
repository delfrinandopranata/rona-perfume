import type { Lang, Market } from './types.ts'

/** /my/en/scent/pagi. Country and language are independent parts of the address. */
export interface Route { market: Market; lang: Lang; page: Page; slug: string; query: string }
export const pages = ['', 'collection', 'scent', 'finder', 'compare', 'sets', 'bag', 'checkout', 'order', 'member', 'journal', 'gift', 'visit'] as const
export type Page = (typeof pages)[number]
export const codes = ['id', 'ms', 'en'] as const

export function parse(path: string, query = '', fallback: { market: Market; lang: Lang } = { market: 'ID', lang: 0 }): Route | null {
  const [m = '', l = '', page = '', slug = '', ...rest] = path.split('/').filter(Boolean)
  if (!m) return { ...fallback, page: '', slug: '', query }
  const lang = (codes as readonly string[]).indexOf(l), found = pages.find(p => p === page)
  if (!['id', 'my'].includes(m) || lang < 0 || found === undefined || rest.length || (slug && !/^[a-z0-9-]{1,60}$/.test(slug))) return null
  return { market: m.toUpperCase() as Market, lang: lang as Lang, page: found, slug, query }
}
export const href = (r: { market: Market; lang: Lang }, page: Page = '', slug = '', query = ''): string =>
  '/' + [r.market.toLowerCase(), codes[r.lang], page, slug].filter(Boolean).join('/') + (query ? '?' + query : '')
/** Other languages for the same country. Another country is a different offer, not a translation. */
export const alternates = (r: Route) => ([0, 1, 2] as Lang[]).map(lang => ({ hreflang: `${codes[lang]}-${r.market}`, href: href({ market: r.market, lang }, r.page, r.slug) }))
/** Pages with personal or passing content stay out of search engines. */
export const indexable = (r: Route): boolean => ['', 'collection', 'scent', 'journal', 'sets'].includes(r.page) && !r.query
