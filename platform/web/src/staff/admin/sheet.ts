import { parseMoney } from '../../lib/format.ts'
import type { Row } from '../../lib/api.ts'

export const columns: Record<string, string[]> = { product: ['key', 'house', 'name', 'kind', 'ml', 'price'], supplier: ['key', 'legal_name', 'rights'], opening: ['key', 'sku', 'lot', 'qty', 'unit_cost'], order: ['key', 'total', 'paid', 'promised'] }
/** Columns a sheet may have. Without them the row is still read, and the screen says what is missing before it is used. */
export const extra: Record<string, string[]> = { product: ['barcode', 'family', 'concentration', 'intensity', 'tax_class'], supplier: ['house', 'contact', 'channels', 'expires'], opening: ['expiry'] }
export const allOf = (kind: string) => [...columns[kind], ...extra[kind] ?? []]
const cash = new Set(['price', 'unit_cost', 'total', 'paid']), whole = new Set(['ml', 'qty', 'intensity'])
/** Reads comma, semicolon or tab separated text with a header row. Quoted cells may hold separators and line breaks. */
export function sheet(text: string, by = ''): string[][] {
  const first = text.replace(/^\uFEFF/, '').split(/\r?\n/, 1)[0], sep = by || ['\t', ';', ','].sort((a, b) => first.split(b).length - first.split(a).length)[0], rows: string[][] = [[]]; let cell = '', quoted = false; const src = text.replace(/^\uFEFF/, '')
  for (let i = 0; i < src.length; i++) { const ch = src[i]; if (quoted) { if (ch === '"') { if (src[i + 1] === '"') { cell += '"'; i++ } else quoted = false } else cell += ch } else if (ch === '"' && !cell) quoted = true; else if (ch === sep) { rows.at(-1)!.push(cell); cell = '' } else if (ch === '\n') { rows.at(-1)!.push(cell.replace(/\r$/, '')); cell = ''; rows.push([]) } else cell += ch }
  rows.at(-1)!.push(cell.replace(/\r$/, '')); return rows.map(r => r.map(c => c.trim())).filter(r => r.some(Boolean))
}
/** Codes stay text, so leading zeroes survive. A number that cannot be read stays as typed and the server sets the row aside. */
export function rowsOf(kind: string, text: string, currency: string): { rows: Row[]; missing: string[] } {
  const [head = [], ...body] = sheet(text), names = head.map(h => h.toLowerCase().replace(/\s+/g, '_')), missing = columns[kind].filter(c => !names.includes(c))
  return { missing, rows: body.map(cells => Object.fromEntries(allOf(kind).flatMap(c => { const v = cells[names.indexOf(c)] ?? ''; if (v === '') return []; return [[c, cash.has(c) ? parseMoney(v, currency) ?? v : whole.has(c) && /^\d+$/.test(v) ? +v : v]] }))) }
}
