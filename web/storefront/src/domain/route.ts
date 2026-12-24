import type { Lang, Market } from '../types.ts'

/** /my/en/scent/pagi. Country and language are independent path parts. */
export interface Route { market: Market; lang: Lang; page: string; slug: string; query: string }
const pages = ['', 'collection', 'scent', 'finder', 'compare', 'bag', 'checkout', 'order', 'member', 'journal', 'sets', 'gift']

export function parse(path: string, query = '', fallback: { market: Market; lang: Lang } = { market: 'ID', lang: 'id' }): Route | null {
  const [m = '', l = '', page = '', slug = '', ...rest] = path.split('/').filter(Boolean)
  if (!m) return { ...fallback, page: '', slug: '', query }
  if (!['id', 'my'].includes(m) || !['id', 'ms', 'en'].includes(l) || !pages.includes(page) || rest.length) return null
  if (slug && !/^[a-z0-9-]{1,60}$/.test(slug)) return null
  return { market: m.toUpperCase() as Market, lang: l as Lang, page, slug, query }
}
export function href(r: { market: Market; lang: Lang }, page = '', slug = '', query = ''): string {
  return '/' + [r.market.toLowerCase(), r.lang, page, slug].filter(Boolean).join('/') + (query ? '?' + query : '')
}
/** Alternate-language links for one country. Other countries are different offers, not translations. */
export const alternates = (r: Route) => (['id', 'ms', 'en'] as Lang[]).map(lang => ({
  hreflang: `${lang}-${r.market}`, href: href({ market: r.market, lang }, r.page, r.slug),
}))
/** Pages with personal or passing content stay out of search engines. */
export const indexable = (r: Route): boolean => ['', 'collection', 'scent', 'journal', 'sets'].includes(r.page) && !r.query
