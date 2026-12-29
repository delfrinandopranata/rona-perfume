// The name and summary of every shop page, shared by the browser and by the server, which writes them into the page for link previews and search engines.
import { copy } from '../copy.ts'
import type { Page, Route } from './route.ts'
import type { Family, Text } from './types.ts'

type Key = keyof typeof copy
const heads: Record<Exclude<Page, 'scent'>, [Key, Key?]> = { '': ['home_t', 'home_b'], collection: ['col_t', 'col_b'], sets: ['sets_t', 'sets_b'], finder: ['quiz_t'], compare: ['cmp_t'], bag: ['bag_t'], checkout: ['co_t'], order: ['or_t'], member: ['me_t'], journal: ['jr_t'], gift: ['gf_t'], visit: ['vi_t'], help: ['help_t', 'help_b'] }
export interface Named { name: string; house: string; family: Family; own: boolean; copy: { story: string }[] }
export interface Piece { title: Text; body: Text }
export const missing = (l: number) => ({ title: `${copy.missing_t[l]} | Rona`, text: copy.missing_b[l]! })
/** Title and summary of a page. Null when the scent or the journal piece it names is not there. */
export function headOf(route: Route, scent?: Named | null, piece?: Piece | null): { title: string; text: string } | null {
  const l = route.lang, plain = copy.home_b[l]!
  if (route.page === 'scent') return scent ? { title: `${scent.own ? scent.name : `${scent.name}, ${scent.house}`} | Rona`, text: scent.copy[l]!.story } : null
  if (route.page === 'journal' && route.slug) return piece ? { title: `${piece.title[l]} | Rona`, text: short(piece.body[l]!) } : null
  const [t, b] = heads[route.page]; return { title: `${copy[t][l]} | Rona`, text: b ? copy[b][l]! : plain }
}
/** The first sentences that fit a preview. */
export function short(text: string, most = 200) { const one = text.replace(/\s+/g, ' ').trim(); if (one.length <= most) return one; const cut = one.slice(0, most), stop = cut.lastIndexOf('. '); return stop > 60 ? cut.slice(0, stop + 1) : cut.slice(0, cut.lastIndexOf(' ')) + '…' }
