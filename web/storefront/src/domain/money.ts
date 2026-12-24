import type { Lang, Market } from '../types.ts'

const locale: Record<Lang, string> = { id: 'id-ID', ms: 'ms-MY', en: 'en-GB' }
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
export function perMl(price: number, ml: number, count = 1): number {
  const volume = ml * count
  if (!(volume > 0) || !Number.isSafeInteger(price) || price < 0) throw new RangeError('VOLUME')
  return Math.floor(price / volume + 0.5)
}

export function when(at: number, market: Market, lang: Lang, time = false): string {
  return new Intl.DateTimeFormat(locale[lang], {
    timeZone: zone[market], day: 'numeric', month: 'long', year: 'numeric',
    ...(time ? { hour: '2-digit', minute: '2-digit', timeZoneName: 'short' } : {}),
  }).format(at)
}
