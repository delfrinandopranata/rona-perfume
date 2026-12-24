import { langs, lang } from './lang.ts'

const locale = () => ({ id: 'id-ID', ms: 'ms-MY', en: 'en-GB' })[langs[lang()].code]
/** Server amounts are whole rupiah or whole sen. */
export const scale = (currency: string) => currency === 'MYR' ? 100 : 1
export const money = (n: number | null | undefined, currency: string) => n == null ? '–' : new Intl.NumberFormat(currency === 'IDR' ? 'id-ID' : 'ms-MY', { style: 'currency', currency, minimumFractionDigits: currency === 'IDR' ? 0 : 2, maximumFractionDigits: currency === 'IDR' ? 0 : 2 }).format(n / scale(currency))
/** Reads "12.500" as rupiah and "12,50" or "12.50" as ringgit. Returns null when unclear. */
export function parseMoney(text: string, currency: string): number | null {
  const v = text.replace(/[^\d.,-]/g, ''); if (!/^-?\d/.test(v)) return null
  if (currency === 'IDR') { return /^-?\d+$|^-?\d{1,3}([.,]\d{3})+$/.test(v) ? Number(v.replace(/[.,]/g, '')) : null }
  const m = /^(-?)(\d+|\d{1,3}(?:[.,]\d{3})+)(?:[.,](\d{1,2}))?$/.exec(v); return m ? Number(m[1] + '1') * (Number(m[2].replace(/[.,]/g, '')) * 100 + Number((m[3] ?? '0').padEnd(2, '0'))) : null
}
export const date = (at: number | string | null | undefined, tz?: string) => at == null || at === '' ? '–' : new Intl.DateTimeFormat(locale(), { dateStyle: 'medium', timeZone: typeof at === 'string' ? 'UTC' : tz }).format(new Date(at))
export const dateTime = (at: number | null | undefined, tz?: string) => at == null ? '–' : new Intl.DateTimeFormat(locale(), { dateStyle: 'medium', timeStyle: 'short', timeZone: tz }).format(at)
export const num = (n: number | null | undefined) => n == null ? '–' : new Intl.NumberFormat(locale()).format(n)
export const volume = (ul: number) => num(ul / 1000) + ' ml'
