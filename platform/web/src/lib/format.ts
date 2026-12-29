import { langs, lang } from './lang.ts'

const locale = () => ({ id: 'id-ID', ms: 'ms-MY', en: 'en-GB' })[langs[lang()].code]
/** Server amounts are whole rupiah or whole sen. */
export const scale = (currency: string) => currency === 'MYR' ? 100 : 1
export const money = (n: number | null | undefined, currency: string) => n == null ? '–' : new Intl.NumberFormat(currency === 'IDR' ? 'id-ID' : 'ms-MY', { style: 'currency', currency, minimumFractionDigits: currency === 'IDR' ? 0 : 2, maximumFractionDigits: currency === 'IDR' ? 0 : 2 }).format(n / scale(currency))
/** Reads "12.500" as rupiah and "12,50" or "12.50" as ringgit. A currency name in front is fine; any other letter makes it unclear, and unclear is null. */
export function parseMoney(text: string, currency: string): number | null {
  const v = text.replace(/\s/g, '').replace(/^\+/, '').replace(/^(-?)(?:rp\.?|rm|idr|myr)/i, '$1'); if (!/^-?\d/.test(v)) return null
  if (currency === 'IDR') { return /^-?\d+$|^-?\d{1,3}([.,]\d{3})+$/.test(v) ? Number(v.replace(/[.,]/g, '')) : null }
  const m = /^(-?)(\d+|\d{1,3}(?:[.,]\d{3})+)(?:[.,](\d{1,2}))?$/.exec(v); return m ? Number(m[1] + '1') * (Number(m[2].replace(/[.,]/g, '')) * 100 + Number((m[3] ?? '0').padEnd(2, '0'))) : null
}
let home: string | undefined
/** The clock of the business. Staff in another time zone still read and enter times as the store has them. The shop leaves it unset. */
export const setHome = (tz: string | undefined) => { home = tz }
export const homeZone = () => home ?? Intl.DateTimeFormat().resolvedOptions().timeZone
/** Today at the business, or some days before or after it, as "2026-12-28". */
export const dayAt = (days = 0) => new Date(Date.parse(wall(Date.now(), homeZone()).slice(0, 10)) + days * 86400000).toISOString().slice(0, 10)
export const date = (at: number | string | null | undefined, tz?: string) => at == null || at === '' ? '–' : new Intl.DateTimeFormat(locale(), { dateStyle: 'medium', timeZone: typeof at === 'string' ? 'UTC' : tz ?? home }).format(new Date(at))
export const dateTime = (at: number | null | undefined, tz?: string) => at == null ? '–' : new Intl.DateTimeFormat(locale(), { dateStyle: 'medium', timeStyle: 'short', timeZone: tz ?? home }).format(at)
/** The name of a day of the week. Monday is 0. */
export const weekday = (n: number, whole = false) => new Intl.DateTimeFormat(locale(), { weekday: whole ? 'long' : 'short', timeZone: 'UTC' }).format(Date.UTC(2024, 0, 1 + n))
export const num = (n: number | null | undefined) => n == null ? '–' : new Intl.NumberFormat(locale()).format(n)
/** Rates are kept in hundredths of a percent: 1100 is 11%. */
export const percent = (bp: number) => num(bp / 100) + '%'
/** Reads "11", "11,5" or "11.25 %" as a rate, or null while the text is unclear. */
export const parsePercent = (text: string): number | null => { const m = /^(\d{1,3})(?:[.,](\d{1,2}))?%?$/.exec(text.replace(/\s/g, '')); return m ? Number(m[1]) * 100 + Number((m[2] ?? '').padEnd(2, '0')) : null }
export const volume = (ul: number) => num(ul / 1000) + ' ml'

/** What the clock on the wall shows somewhere, as "2026-12-28T09:00", which is what a time field holds. */
export const wall = (at: number, tz: string) => { const p = Object.fromEntries(new Intl.DateTimeFormat('en-GB', { timeZone: tz, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' }).formatToParts(at).map(x => [x.type, x.value])); return `${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}` }
/** The moment at which that clock shows this time. */
export const fromWall = (text: string, tz: string) => { const as = Date.parse(text.slice(0, 16) + 'Z'), off = (at: number) => Date.parse(wall(at, tz) + 'Z') - at; return as - off(as - off(as)) }
export const zoneName = (tz: string) => new Intl.DateTimeFormat(locale(), { timeZone: tz, timeZoneName: 'short' }).formatToParts(0).find(x => x.type === 'timeZoneName')?.value ?? tz
