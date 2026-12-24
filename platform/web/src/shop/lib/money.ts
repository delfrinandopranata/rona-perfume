import type { Lang, Market } from './types.ts'

const locale = ['id-ID', 'ms-MY', 'en-GB'] as const
export const zone: Record<Market, string> = { ID: 'Asia/Jakarta', MY: 'Asia/Kuala_Lumpur' }

/** Formats minor units. Language changes the wording, never the currency. */
export function money(amount: number, market: Market, lang: Lang): string {
  if (!Number.isSafeInteger(amount)) throw new RangeError('MONEY')
  const digits = market === 'ID' ? 0 : 2
  return new Intl.NumberFormat(locale[lang], {
    style: 'currency', currency: market === 'ID' ? 'IDR' : 'MYR', currencyDisplay: 'narrowSymbol',
    minimumFractionDigits: digits, maximumFractionDigits: digits,
  }).format(market === 'ID' ? amount : amount / 100)
}
/** Price per ml in minor units, rounded half up. For comparison only, never for charging. */
export function perMl(price: number, ml: number): number {
  if (!(ml > 0) || !Number.isSafeInteger(price) || price < 0) throw new RangeError('VOLUME')
  return Math.floor(price / ml + 0.5)
}
export const date = (at: number, market: Market, lang: Lang): string =>
  new Intl.DateTimeFormat(locale[lang], { timeZone: zone[market], day: 'numeric', month: 'long', year: 'numeric' }).format(at)
export const clock = (at: number, market: Market, lang: Lang): string =>
  new Intl.DateTimeFormat(locale[lang], { timeZone: zone[market], hour: '2-digit', minute: '2-digit', timeZoneName: 'short' }).format(at)
/** A calendar day the server already fixed for the shop. It must not shift with the reader's clock. */
export const plainDay = (day: string, lang: Lang): string =>
  new Intl.DateTimeFormat(locale[lang], { timeZone: 'UTC', weekday: 'long', day: 'numeric', month: 'long' }).format(Date.parse(day + 'T00:00:00Z'))
