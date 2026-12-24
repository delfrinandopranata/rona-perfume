// Amounts are integer minor units: whole rupiah for IDR, sen for MYR.
export type Currency = 'IDR' | 'MYR'
export type AmountResult = {ok: true; minor: number} | {ok: false; reason: 'EMPTY' | 'FORMAT' | 'RANGE'}

const MAX_MINOR = 1_000_000_000_000

// Indonesia groups with a full stop, Malaysia with a comma. The currency decides, never the
// display language. Input that could mean two different amounts is refused, not guessed.
export function parseAmount(raw: string, currency: Currency): AmountResult {
  const symbol = currency === 'IDR' ? /^(?:rp|idr)\.?\s*/i : /^(?:rm|myr)\s*/i
  const text = raw.trim().replace(symbol, '')
  if (!text) return {ok: false, reason: 'EMPTY'}
  let minor: number
  if (currency === 'IDR') {
    if (!/^(?:\d+|\d{1,3}(?:\.\d{3})+)$/.test(text)) return {ok: false, reason: 'FORMAT'}
    minor = Number(text.replaceAll('.', ''))
  } else {
    const match = /^(\d+|\d{1,3}(?:,\d{3})+)(?:\.(\d{2}))?$/.exec(text)
    if (!match) return {ok: false, reason: 'FORMAT'}
    minor = Number(match[1]!.replaceAll(',', '')) * 100 + Number(match[2] ?? 0)
  }
  return Number.isSafeInteger(minor) && minor <= MAX_MINOR ? {ok: true, minor} : {ok: false, reason: 'RANGE'}
}

// Value for an editable field. parseAmount always reads it back to the same amount.
export function editAmount(minor: number, currency: Currency): string {
  if (!Number.isSafeInteger(minor) || minor < 0) throw new RangeError('AMOUNT')
  const group = (value: number, mark: string) => String(value).replace(/\B(?=(\d{3})+$)/g, mark)
  if (currency === 'IDR') return group(minor, '.')
  return group(Math.floor(minor / 100), ',') + '.' + String(minor % 100).padStart(2, '0')
}
