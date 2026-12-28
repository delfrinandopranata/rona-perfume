// Reads a report as a bank or marketplace gives it: CSV in any layout, or Excel. A person says which column is what; nothing here assumes a vendor's layout.
import { parseMoney } from '../../lib/format.ts'
import { sheet } from '../admin/sheet.ts'

/** Excel keeps numbers as numbers. They stay so, because "389.123" as text could be read as thousands. */
export type Cell = string | number
export interface Sheet { name: string; rows: Cell[][] }
export class Unreadable extends Error {}
const BIG = 60_000_000

/** The separator that the first lines use most. Lines above the table often hold none at all. */
const separator = (text: string) => { const top = text.split(/\r?\n/, 25).join('\n'); return ['\t', ';', ',', '|'].sort((a, b) => top.split(b).length - top.split(a).length)[0] }
const words = (b: Uint8Array) => {
  if (b[0] === 0xff && b[1] === 0xfe) return new TextDecoder('utf-16le').decode(b)
  const t = new TextDecoder().decode(b); return t.includes('\uFFFD') ? new TextDecoder('windows-1252').decode(b) : t
}
async function unzip(b: Uint8Array): Promise<(name: string) => Promise<string | null>> {
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength); let end = b.length - 22; while (end >= 0 && v.getUint32(end, true) !== 0x06054b50) end--
  if (end < 0) throw new Unreadable(); const files = new Map<string, { at: number; size: number; how: number }>(); let p = v.getUint32(end + 16, true), room = BIG
  for (let n = v.getUint16(end + 10, true); n > 0; n--) {
    if (v.getUint32(p, true) !== 0x02014b50) throw new Unreadable(); const len = v.getUint16(p + 28, true)
    files.set(new TextDecoder().decode(b.subarray(p + 46, p + 46 + len)), { how: v.getUint16(p + 10, true), size: v.getUint32(p + 20, true), at: v.getUint32(p + 42, true) }); p += 46 + len + v.getUint16(p + 30, true) + v.getUint16(p + 32, true)
  }
  return async name => {
    const f = files.get(name); if (!f) return null; const from = f.at + 30 + v.getUint16(f.at + 26, true) + v.getUint16(f.at + 28, true), raw = b.slice(from, from + f.size); if (f.how === 0) return new TextDecoder().decode(raw); if (f.how !== 8) throw new Unreadable()
    // A small file can unpack to an endless one, so reading stops at a fixed size.
    const parts: Uint8Array[] = []; let size = 0; for (const r = new Blob([raw]).stream().pipeThrough(new DecompressionStream('deflate-raw')).getReader(); ;) { const x = await r.read(); if (x.done) break; size += x.value.length; if ((room -= x.value.length) < 0) { r.cancel().catch(() => {}); throw new Unreadable() } parts.push(x.value) }
    const all = new Uint8Array(size); let at = 0; for (const x of parts) { all.set(x, at); at += x.length } return new TextDecoder().decode(all)
  }
}
const plain = (x: string) => x.replace(/&(?:#x([\da-f]+)|#(\d+)|(lt|gt|amp|quot|apos));/gi, (_, h, d, n) => n ? ({ lt: '<', gt: '>', amp: '&', quot: '"', apos: "'" } as Record<string, string>)[n.toLowerCase()] : String.fromCodePoint(Math.min(parseInt(h ?? d, h ? 16 : 10), 0x10ffff)))
const attr = (tag: string, name: string) => { const m = new RegExp(`(?:^|\\s)${name}="([^"]*)"`).exec(tag); return m && plain(m[1]) }
/** The words of a cell. Phonetic help above Asian text is not part of them. */
const texts = (x: string) => [...x.replace(/<(?:\w+:)?rPh\b[^]*?<\/(?:\w+:)?rPh>/g, '').matchAll(/<(?:\w+:)?t(?:\s[^>]*)?>([^<]*)</g)].map(m => plain(m[1])).join('')
const column = (ref: string) => [...ref.replace(/\d+$/, '')].reduce((a, c) => a * 26 + c.charCodeAt(0) - 64, 0) - 1
const day0 = (n: number, old: boolean) => { const at = new Date(Date.UTC(1899, 11, 30 + (old ? 1462 : 0)) + Math.round(n * 86400) * 1000); return at.toISOString().slice(0, 19).replace('T', ' ').replace(' 00:00:00', '') }
async function excel(b: Uint8Array): Promise<Sheet[]> {
  const get = await unzip(b), book = await get('xl/workbook.xml'); if (!book) throw new Unreadable()
  const links = new Map([...(await get('xl/_rels/workbook.xml.rels') ?? '').matchAll(/<(?:\w+:)?Relationship\s([^>]*)>/g)].map(m => [attr(m[1], 'Id'), attr(m[1], 'Target') ?? '']))
  const shared = [...(await get('xl/sharedStrings.xml') ?? '').matchAll(/<(?:\w+:)?si>([^]*?)<\/(?:\w+:)?si>/g)].map(m => texts(m[1])), style = await get('xl/styles.xml') ?? '', old = /date1904="(1|true)"/.test(book)
  const own = new Map([...style.matchAll(/<(?:\w+:)?numFmt\s([^>]*)>/g)].map(m => [attr(m[1], 'numFmtId'), attr(m[1], 'formatCode') ?? '']))
  const dated = [...(/<(?:\w+:)?cellXfs[^>]*>([^]*?)<\/(?:\w+:)?cellXfs>/.exec(style)?.[1] ?? '').matchAll(/<(?:\w+:)?xf\s([^>]*)>/g)].map(m => { const n = attr(m[1], 'numFmtId') ?? '0', f = own.get(n); return f ? /[dy]/i.test(f.replace(/"[^"]*"|\[[^\]]*\]|\\./g, '')) : +n >= 14 && +n <= 22 })
  const out: Sheet[] = []
  for (const m of book.matchAll(/<(?:\w+:)?sheet\s([^>]*)>/g)) {
    const to = links.get(attr(m[1], '(?:\\w+:)id') ?? '') ?? '', xml = await get(to.startsWith('/') ? to.slice(1) : 'xl/' + to); if (!xml) continue; const rows: Cell[][] = []
    for (const r of xml.matchAll(/<(?:\w+:)?row\b[^>]*?(?:\/>|>([^]*?)<\/(?:\w+:)?row>)/g)) {
      const row: Cell[] = []
      for (const c of (r[1] ?? '').matchAll(/<(?:\w+:)?c\b([^>]*?)(?:\/>|>([^]*?)<\/(?:\w+:)?c>)/g)) {
        const ref = attr(c[1], 'r'), i = ref ? column(ref) : row.length, type = attr(c[1], 't') ?? 'n', body = c[2] ?? '', v = plain(/<(?:\w+:)?v(?:\s[^>]*)?>([^<]*)</.exec(body)?.[1] ?? ''); if (i > 400) continue; while (row.length < i) row.push('')
        row[i] = type === 's' ? (shared[+v] ?? '').trim() : type === 'inlineStr' ? texts(body).trim() : type !== 'n' ? v.trim() : v === '' ? '' : dated[+(attr(c[1], 's') ?? -1)] ? day0(+v, old) : Number.isFinite(+v) ? +v : v
      }
      if (row.some(x => x !== '')) rows.push(row)
    }
    if (rows.length) out.push({ name: attr(m[1], 'name') ?? '', rows })
  }
  if (!out.length) throw new Unreadable(); return out
}
export const readText = (text: string): Sheet[] => { const rows = sheet(text, separator(text)); if (!rows.length) throw new Unreadable(); return [{ name: '', rows }] }
export async function readReport(data: ArrayBuffer): Promise<Sheet[]> {
  const b = new Uint8Array(data); if (b.length > 8_000_000) throw new Unreadable()
  try { if (b[0] === 0x50 && b[1] === 0x4b) return await excel(b) } catch { throw new Unreadable() }
  // The old Excel format, a PDF and a page saved as .xls all open as nonsense.
  const text = words(b); if (b[0] === 0xd0 && b[1] === 0xcf || /^%PDF|^\s*<(!doctype|html|table|\?xml)/i.test(text) || text.includes('\u0000')) throw new Unreadable()
  return readText(text)
}

const wordy = (c: Cell) => typeof c === 'string' && /\p{L}{2}/u.test(c)
/** The row with the column names: the first one with the most different words. */
export function headerOf(rows: Cell[][]): number { let best = 0, most = 0; rows.slice(0, 40).forEach((r, i) => { const n = new Set(r.filter(wordy)).size; if (n > most) { most = n; best = i } }); return best }
/** A sum as reports write it: "100,000.00 CR", "(1.250,00)", "500-", "RM 12.50". Null when it can't be read in this currency. */
export function amountOf(c: Cell, currency: string): number | null {
  if (typeof c === 'number') { const n = c * (currency === 'IDR' ? 1 : 100), r = Math.round(n); return Math.abs(n - r) < 1e-4 ? r + 0 : null }
  let v = c.trim().replace(/[\u2212\u2013]/g, '-'), sign = 1; const mark = /\s*(CR|DB|DR|K|D)\.?$/i.exec(v); if (mark) { v = v.slice(0, mark.index); if (/^D/i.test(mark[1])) sign = -1 }
  if (/^\(.*\)$/.test(v)) { v = v.slice(1, -1); sign = -sign } else if (/\d\s*-$/.test(v)) { v = v.replace(/\s*-$/, ''); sign = -sign }
  if (currency === 'IDR') v = v.replace(/^(\D*(?:\d+|\d{1,3}(?:,\d{3})+))\.00?$|^(\D*(?:\d+|\d{1,3}(?:\.\d{3})+)),00?$/, '$1$2')
  const n = parseMoney(v.replace(/^(rp\.?|rm|idr|myr)\s*-/i, '-'), currency); return n === null || mark && n < 0 ? null : n * sign + 0
}
const months = ['jan', 'feb', 'mar|mac', 'apr', 'may|mei', 'jun', 'jul', 'aug|agu|ogo|ags', 'sep', 'oct|okt', 'nov', 'dec|des|dis'].map(m => new RegExp(`^(${m})`, 'i'))
export type Order = 'dmy' | 'mdy'
const numeric = /^(\d{1,2})[-/. ](\d{1,2})[-/. ](\d{4}|\d{2})(?!\d)/
/** Whether 03/04 is a day and month or a month and day. '' means that the column itself does not tell. */
export function orderOf(cells: Cell[]): Order | '' { let d = false, m = false; for (const c of cells) { const x = numeric.exec(String(c).trim()); if (x) { d ||= +x[1] > 12; m ||= +x[2] > 12 } } return d === m ? '' : d ? 'dmy' : 'mdy' }
export function dayOf(c: Cell, order: Order): string | null {
  const v = String(c).trim(); let y = 0, m = 0, d = 0, x
  if ((x = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})(?!\d)/.exec(v)) || (x = /^(20\d\d)(\d\d)(\d\d)$/.exec(v))) [y, m, d] = [+x[1], +x[2], +x[3]]
  else if ((x = numeric.exec(v))) { y = +x[3] < 100 ? 2000 + +x[3] : +x[3]; [d, m] = order === 'dmy' ? [+x[1], +x[2]] : [+x[2], +x[1]] }
  else if ((x = /^(\d{1,2})[-/. ]*(\p{L}{3,})[-/., ]*(\d{4}|\d{2})(?!\d)/u.exec(v))) { d = +x[1]; m = months.findIndex(r => r.test(x![2])) + 1; y = +x[3] < 100 ? 2000 + +x[3] : +x[3] }
  else if ((x = /^(\p{L}{3,})[. ]+(\d{1,2}),? +(\d{4})/u.exec(v))) { m = months.findIndex(r => r.test(x![1])) + 1; d = +x[2]; y = +x[3] }
  if (y < 2000 || y > 2100 || !m || !d) return null; const at = new Date(Date.UTC(y, m - 1, d)); return at.getUTCMonth() === m - 1 && at.getUTCDate() === d ? at.toISOString().slice(0, 10) : null
}

export interface Left { row: number; text: string }
const said = (r: Cell[]) => r.filter(c => c !== '').join(' · ').slice(0, 90), filled = (r: Cell[], i: number) => i >= 0 && (r[i] ?? '') !== '' && r[i] !== '-'
export interface BankMap { day: number; ref: number; amount: number; mark: number; into: number; out: number }
export const bankMap: BankMap = { day: -1, ref: -1, amount: -1, mark: -1, into: -1, out: -1 }
/** Bank lines from the rows under the header. A row that is not a line, or can't be read, comes back in `left` for a person to see. */
export function bankLines(rows: Cell[][], from: number, map: BankMap, order: Order, currency: string): { rows: { day: string; reference: string; amount: number }[]; left: Left[] } {
  const out: { day: string; reference: string; amount: number }[] = [], left: Left[] = []
  rows.slice(from).forEach((r, i) => {
    const day = filled(r, map.day) ? dayOf(r[map.day], order) : null, reference = String(r[map.ref] ?? '').replace(/\s+/g, ' ').trim().slice(0, 160); let n: number | null = null
    if (map.amount >= 0) { n = filled(r, map.amount) ? amountOf(r[map.amount], currency) : null; if (n !== null && map.mark >= 0) { const k = String(r[map.mark] ?? '').trim(); n = /^(cr?|k|kredit|credit|in|masuk|\+)\.?$/i.test(k) ? Math.abs(n) : /^(d|db|dr|debi?t|debet|out|keluar|-)\.?$/i.test(k) ? -Math.abs(n) : null } }
    else { const a = filled(r, map.into) ? amountOf(r[map.into], currency) : 0, b = filled(r, map.out) ? amountOf(r[map.out], currency) : 0; n = a === null || b === null || a && b ? null : a ? Math.abs(a) : -Math.abs(b) + 0 }
    if (day && reference && n) out.push({ day, reference, amount: n }); else left.push({ row: from + i + 1, text: said(r) })
  })
  return { rows: out, left }
}
/** Lines in parts that one request can carry. Equal lines stay together, because the server counts them within one request. */
export function parts<T extends { day: string; reference: string; amount: number }>(rows: T[], most = 200): T[][] {
  const same = new Map<string, T[]>(); for (const r of rows) { const k = JSON.stringify([r.day, r.reference, r.amount]); same.set(k, [...same.get(k) ?? [], r]) }
  const out: T[][] = [[]]; for (const g of same.values()) { if (out.at(-1)!.length && out.at(-1)!.length + g.length > most) out.push([]); out.at(-1)!.push(...g) } return out.filter(x => x.length)
}

export interface PayMap { order: number; kinds: Record<string, string>; type: number; amount: number; types: Record<string, string>; minus: boolean }
export const payMap: PayMap = { order: -1, kinds: {}, type: -1, amount: -1, types: {}, minus: false }
export const costs = new Set(['seller_discount', 'carrier_fee', 'commission', 'service_fee', 'affiliate_fee', 'tax', 'refund', 'reserve'])
/** Payout lines, from a report with one row an order and a column for each kind, or one row for each amount with its type. A type without a kind keeps its own words, and the server holds it for a person. */
export function payLines(rows: Cell[][], from: number, map: PayMap, wide: boolean, currency: string): { lines: { order: string; kind: string; amount: number }[]; left: Left[] } {
  const lines: { order: string; kind: string; amount: number }[] = [], left: Left[] = [], sign = (kind: string, n: number) => map.minus && costs.has(kind) ? -Math.abs(n) : n
  rows.slice(from).forEach((r, i) => {
    const got = r[map.order], id = (typeof got === 'number' && !Number.isSafeInteger(got) ? '?' : String(got ?? '')).trim().replace(/^['#]/, ''), order = id === '' || id === '-' ? 'none' : id, mine: typeof lines = [], miss = () => left.push({ row: from + i + 1, text: said(r) }); if (!/^[A-Za-z0-9][A-Za-z0-9_.:-]{0,79}$/.test(order)) return void miss()
    if (wide) {
      for (const [at, kind] of Object.entries(map.kinds)) { if (!kind || !filled(r, +at)) continue; const n = amountOf(r[+at], currency); if (n === null) return void miss(); if (n) mine.push({ order, kind, amount: sign(kind, n) }) }
      if (order === 'none' && mine.length) return void miss()
    } else {
      const type = String(r[map.type] ?? '').trim(), n = filled(r, map.amount) ? amountOf(r[map.amount], currency) : null; if (!type || n === null) return void miss(); const kind = map.types[type] || type.slice(0, 40); if (n) mine.push({ order, kind, amount: sign(kind, n) })
    }
    lines.push(...mine)
  })
  return { lines, left }
}
export interface SaleMap { order: number; item: number; variation: number; units: number; amount: number; whole: boolean; line: number; pickup: number; status: number; statuses: Record<string, string>; due: number }
export const saleMap: SaleMap = { order: -1, item: -1, variation: -1, units: -1, amount: -1, whole: false, line: -1, pickup: -1, status: -1, statuses: {}, due: -1 }
export interface Sale { order: string; line: string; item: string; units: number; amount: number; variation: string; pickup: string; status: string; due: string }
const code = /^[A-Za-z0-9][A-Za-z0-9_.:-]{0,63}$/, exact = (c: Cell | undefined) => (typeof c === 'number' && !Number.isSafeInteger(c) ? '?' : String(c ?? '')).trim().replace(/^['#]/, '')
/** A last moment to ship as "2026-12-30T23:59". A day without a time lasts until its end. */
export function timeOf(c: Cell, order: Order): string | null {
  const day = dayOf(c, order), x = /(\d{1,2}):(\d\d)(?::\d\d)?\s*([ap]m)?/i.exec(String(c)); if (!day) return null; if (!x) return day + 'T23:59'
  const h = x[3] ? +x[1] % 12 + (/p/i.test(x[3]) ? 12 : 0) : +x[1]; return h > 23 || +x[2] > 59 ? null : `${day}T${String(h).padStart(2, '0')}:${x[2]}`
}
/** Order lines from an export. An order with one row that can't be read stays out whole, because half an order would reserve the wrong stock. Buyer details are never picked up: only the chosen columns leave this device. */
export function saleLines(rows: Cell[][], from: number, map: SaleMap, order: Order, currency: string, pickup: boolean, moment: (wall: string) => string): { lines: Sale[]; left: Left[]; skipped: number } {
  const all = new Map<string, { row: number; text: string; sale: Sale | null }[]>(), left: Left[] = []; let skipped = 0
  rows.slice(from).forEach((r, i) => {
    const at = { row: from + i + 1, text: said(r) }, id = exact(r[map.order]); if (!code.test(id)) return void left.push(at)
    const status = map.statuses[String(r[map.status] ?? '').trim()]; if (status === 'skip') return void skipped++
    const item = exact(r[map.item]), variation = filled(r, map.variation) ? exact(r[map.variation]) : '', line = map.line >= 0 ? exact(r[map.line]) : `row.${item}.${variation || '0'}`, place = pickup ? exact(r[map.pickup]) : '', units = Number(r[map.units] || NaN), paid = filled(r, map.amount) ? amountOf(r[map.amount], currency) : null
    const amount = paid !== null && map.whole ? paid / units : paid, wall = filled(r, map.due) ? timeOf(r[map.due], order) : '', fine = !!status && [item, line].every(x => code.test(x)) && [variation, place].every(x => !x || code.test(x)) && (!pickup || !!place) && Number.isInteger(units) && units > 0 && units <= 500 && amount !== null && Number.isInteger(amount) && amount > 0 && wall !== null
    all.set(id, [...all.get(id) ?? [], { ...at, sale: fine ? { order: id, line, item, units, amount, variation, pickup: place, status, due: wall && moment(wall) } : null }])
  })
  const lines: Sale[] = []
  for (const group of all.values()) {
    if (group.some(x => !x.sale)) { left.push(...group.map(({ row, text }) => ({ row, text }))); continue }
    // Two rows of one product get a number, by size and price, so another order of the rows gives the same names.
    const seen = new Map<string, number>(); for (const s of group.map(x => x.sale!).sort((a, b) => a.units - b.units || a.amount - b.amount)) { const n = (seen.get(s.line) ?? 0) + 1; seen.set(s.line, n); lines.push(n > 1 && map.line < 0 ? { ...s, line: s.line + '.' + n } : s) }
  }
  return { lines, left: left.sort((a, b) => a.row - b.row), skipped }
}
export const saleColumns = 'route,shop,order,line,listing,units,unit_amount,currency,variation,pickup_point,attribution,revision,status,deadline'
export const saleFile = (route: string, shop: string, currency: string, lines: Sale[]) => [saleColumns, ...lines.map(l => [route, shop, l.order, l.line, l.item, l.units, l.amount, currency, l.variation, l.pickup, '', '', l.status, l.due].join(','))].join('\n') + '\n'
export interface GoodsMap { item: number; variation: number; title: number; option: number; code: number; price: number; pickup: number }
export const goodsMap: GoodsMap = { item: -1, variation: -1, title: -1, option: -1, code: -1, price: -1, pickup: -1 }
export interface Goods { item: string; variation?: string; title?: string; code?: string; volume_ul?: number; price?: number; pickup_point?: string }
/** The size named in the words, when they name exactly one. "2 x 30 ml" and "30 ml + 5 ml" name none that can be compared. */
export function sizeOf(words: string): number | undefined { const all = [...words.matchAll(/(\d+(?:[.,]\d+)?)\s*ml\b/gi)].map(m => Math.round(+m[1].replace(',', '.') * 1000)); return new Set(all).size === 1 && !/\d\s*[x×]\s*\d|\d\s*(pcs|buah|botol|bottles)\b|\b(set|paket|pakej|bundle)\b/i.test(words) ? all[0] : undefined }
export function goodsLines(rows: Cell[][], from: number, map: GoodsMap, currency: string): { lines: Goods[]; left: Left[] } {
  const lines = new Map<string, Goods>(), left: Left[] = [], word = (r: Cell[], i: number) => filled(r, i) ? String(r[i]).trim() : ''
  rows.slice(from).forEach((r, i) => {
    const item = exact(r[map.item]), variation = filled(r, map.variation) ? exact(r[map.variation]) : '', pickup = filled(r, map.pickup) ? exact(r[map.pickup]) : '', price = filled(r, map.price) ? amountOf(r[map.price], currency) : 0, words = [word(r, map.title), word(r, map.option)].filter(Boolean).join(' · '), own = word(r, map.code), size = sizeOf(words), key = item + '/' + variation
    if (!code.test(item) || variation && !code.test(variation) || pickup && !code.test(pickup) || price === null || price < 0 || own.length > 64 || lines.has(key)) return void left.push({ row: from + i + 1, text: said(r) })
    lines.set(key, { item, ...(variation && { variation }), ...(words && { title: words.slice(0, 120) }), ...(own && { code: own }), ...(size && { volume_ul: size }), ...(price && { price }), ...(pickup && { pickup_point: pickup }) })
  })
  return { lines: [...lines.values()], left }
}
/** Rows of any sheet under our own column names, as text the setup page reads. A sum or a day that can't be read stays as it is, so the check names it. */
export function renamed(rows: Cell[][], from: number, map: Record<string, number>, forms: Record<string, 'cash' | 'day'>, order: Order, currency: string): string {
  const used = Object.entries(map).filter(([, i]) => i >= 0), quote = (v: string) => /[",\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v
  const say = (name: string, c: Cell) => { if (c === '') return ''; const n = forms[name] === 'cash' ? amountOf(c, currency) : null; return forms[name] === 'day' ? dayOf(c, order) ?? String(c) : n === null ? String(c) : currency === 'IDR' ? String(n) : (n / 100).toFixed(2) }
  return used.length ? [used.map(([k]) => k), ...rows.slice(from).map(r => used.map(([k, i]) => quote(say(k, r[i] ?? ''))))].map(r => r.join(',')).join('\n') : ''
}
/** The payments that a provider's report names. One whose amount differs is told apart and not taken. */
export function named(rows: Cell[][], from: number, map: { ref: number; amount: number }, paid: { id: string; reference: string; amount: number }[], currency: string): { ids: string[]; unknown: string[]; differ: string[] } {
  const plain = (x: string) => x.toUpperCase().replace(/[^A-Z0-9]/g, ''), of = new Map<string, typeof paid>(), ids = new Set<string>(), unknown = new Set<string>(), differ = new Set<string>(); for (const p of paid) { const k = plain(p.reference); if (k) of.set(k, [...of.get(k) ?? [], p]) }
  for (const r of rows.slice(from)) {
    const ref = exact(r[map.ref]); if (!plain(ref)) continue; const hits = of.get(plain(ref)) ?? [], n = map.amount >= 0 ? amountOf(r[map.amount] ?? '', currency) : null, fit = map.amount >= 0 ? hits.filter(p => p.amount === n) : hits
    if (fit.length === 1) ids.add(fit[0].id); else (hits.length ? differ : unknown).add(ref)
  }
  return { ids: [...ids], unknown: [...unknown], differ: [...differ] }
}
export interface Priced { id: string; code: string; now: number | null }
/** A price list against the prices that count now. Only changes are taken; a code that is not ours, comes twice or has no price that can be read is told. */
export function priceLines(rows: Cell[][], from: number, map: { code: number; price: number }, items: Priced[], currency: string): { changes: (Priced & { amount: number })[]; same: number; left: Left[] } {
  const of = new Map(items.map(k => [k.code.toUpperCase(), k])), changes: (Priced & { amount: number })[] = [], left: Left[] = [], seen = new Set<string>(); let same = 0
  rows.slice(from).forEach((r, i) => {
    const k = of.get(exact(r[map.code]).toUpperCase()), n = filled(r, map.price) ? amountOf(r[map.price], currency) : null
    if (!k || !n || n < 0 || seen.has(k.id)) return void left.push({ row: from + i + 1, text: said(r) })
    seen.add(k.id); if (n === k.now) same++; else changes.push({ ...k, amount: n })
  })
  return { changes, same, left }
}
export interface Wish { sku: string; ordered: number; unit_cost?: number }
/** An order sheet. A supplier often lists every product, so a row without a quantity is passed over. A cost that is not in the sheet stays open. */
export function orderLines(rows: Cell[][], from: number, map: { code: number; units: number; cost: number }, items: { id: string; code: string }[], currency: string): { lines: Wish[]; left: Left[]; skipped: number } {
  const of = new Map(items.map(k => [k.code.toUpperCase(), k.id])), lines: Wish[] = [], left: Left[] = [], seen = new Set<string>(); let skipped = 0
  rows.slice(from).forEach((r, i) => {
    const units = filled(r, map.units) ? Number(r[map.units]) : 0; if (units === 0) return void skipped++
    const sku = of.get(exact(r[map.code]).toUpperCase()), cost = filled(r, map.cost) ? amountOf(r[map.cost], currency) : undefined
    if (!sku || seen.has(sku) || !Number.isInteger(units) || units < 0 || units > 1_000_000 || cost === null || cost! < 0) return void left.push({ row: from + i + 1, text: said(r) })
    seen.add(sku); lines.push({ sku, ordered: units, ...(cost === undefined ? {} : { unit_cost: cost }) })
  })
  return { lines, left, skipped }
}
export interface PackMap { code: number; lot: number; good: number; damaged: number; expiry: number }
export interface Pack { sku: string; code: string; good: number; damaged: number; expiry?: string }
/** A packing list against what one order still waits for. Two cartons of one lot count together. A lot with two dates, or a product that the order does not wait for, is told. */
export function packLines(rows: Cell[][], from: number, map: PackMap, order: Order, items: { sku: string; code: string; due: number }[]): { lots: Pack[]; left: Left[]; over: string[]; units: number; waits: number } {
  const of = new Map(items.map(k => [k.code.toUpperCase(), k])), lots = new Map<string, Pack>(), left: Left[] = [], sum = new Map<string, number>()
  rows.slice(from).forEach((r, i) => {
    const k = of.get(exact(r[map.code]).toUpperCase()), code = exact(r[map.lot]), good = filled(r, map.good) ? Number(r[map.good]) : 0, damaged = filled(r, map.damaged) ? Number(r[map.damaged]) : 0, expiry = filled(r, map.expiry) ? dayOf(r[map.expiry], order) : undefined
    const was = lots.get(k?.sku + ' ' + code); if (!k || !code || code.length > 64 || ![good, damaged].every(n => Number.isInteger(n) && n >= 0) || !(good + damaged) || expiry === null || was && was.expiry !== expiry) return void left.push({ row: from + i + 1, text: said(r) })
    lots.set(k.sku + ' ' + code, { sku: k.sku, code, good: good + (was?.good ?? 0), damaged: damaged + (was?.damaged ?? 0), ...(expiry ? { expiry } : {}) }); sum.set(k.sku, (sum.get(k.sku) ?? 0) + good + damaged)
  })
  const units = [...sum.values()].reduce((a, n) => a + n, 0)
  return { lots: [...lots.values()], left, over: items.filter(k => (sum.get(k.sku) ?? 0) > k.due).map(k => k.code), units, waits: items.reduce((a, k) => a + k.due, 0) - units }
}
/** Tracking numbers from a courier or a shop, by our order number or the shop's. An order with two open parcels, or a number that comes twice, is left to a person. */
export function trackLines(rows: Cell[][], from: number, map: { order: number; tracking: number }, parcels: { id: string; number: string; ext?: string | null }[]): { lines: { id: string; number: string; tracking: string }[]; left: Left[] } {
  const of = new Map<string, typeof parcels>(), used = new Map<string, number>(), lines: { id: string; number: string; tracking: string }[] = [], left: Left[] = [], seen = new Set<string>()
  for (const p of parcels) for (const n of [p.number, ...(p.ext ?? '').split(',')]) if (n) of.set(n.toUpperCase(), [...of.get(n.toUpperCase()) ?? [], p])
  for (const r of rows.slice(from)) { const n = exact(r[map.tracking]).toUpperCase(); used.set(n, (used.get(n) ?? 0) + 1) }
  rows.slice(from).forEach((r, i) => {
    const hit = of.get(exact(r[map.order]).toUpperCase()) ?? [], tracking = exact(r[map.tracking])
    if (hit.length !== 1 || !/^[A-Za-z0-9][A-Za-z0-9 ./_-]{3,79}$/.test(tracking) || used.get(tracking.toUpperCase())! > 1 || seen.has(hit[0].id)) return void left.push({ row: from + i + 1, text: said(r) })
    seen.add(hit[0].id); lines.push({ id: hit[0].id, number: hit[0].number, tracking })
  })
  return { lines, left }
}
/** What a status most likely means. A person confirms each one. */
export const statusOf = (s: string) => /cancel|batal/i.test(s) ? 'cancelled' : /unpaid|belum (di)?bayar|menunggu (pem)?bayar/i.test(s) ? 'skip' : /to ship|ready.to.ship|awaiting shipment|(perlu|siap|untuk) di(kirim|hantar)|packed|di(kemas|bungkus)/i.test(s) ? 'new' : /shipped|delivered|completed|selesai|dikirim|dihantar/i.test(s) ? 'skip' : ''
/** Suggestions from the column names. The person sees and changes them before anything is sent. */
export function suggest(head: string[], what: RegExp): number { return head.findIndex(h => what.test(h)) }
/** The columns a person chose for a report with these column names. They stay on this device, and never hold anything from the rows. */
const place = (use: string, head: string[]) => `rona.columns.${use}:${head.join('|').toLowerCase().slice(0, 600)}`
export function recall<T>(use: string, head: string[]): T | null { try { return JSON.parse(localStorage.getItem(place(use, head)) ?? 'null') } catch { return null } }
export function remember(use: string, head: string[], map: unknown) { try { localStorage.setItem(place(use, head), JSON.stringify(map)) } catch { /* storage is off or full: the columns are chosen again next time */ } }
