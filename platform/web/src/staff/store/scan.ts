// Scanner input. A code is always a string: leading zeroes are part of its identity.
export type ScanResult =
  | {ok: true; code: string; kind: 'gtin' | 'internal'}
  | {ok: false; reason: 'EMPTY' | 'CHARACTERS' | 'LENGTH' | 'CHECK_DIGIT'}

const GTIN_LENGTHS = new Set([8, 12, 13, 14])

export function gtinCheckDigit(body: string): number {
  let sum = 0
  for (let i = 0; i < body.length; i++) sum += Number(body[body.length - 1 - i]) * (i % 2 === 0 ? 3 : 1)
  return (10 - (sum % 10)) % 10
}

export function readScan(raw: string): ScanResult {
  const code = raw.trim()
  if (!code) return {ok: false, reason: 'EMPTY'}
  if (code.length > 64) return {ok: false, reason: 'LENGTH'}
  if (!/^[A-Za-z0-9._:/-]+$/.test(code)) return {ok: false, reason: 'CHARACTERS'}
  if (!/^\d+$/.test(code) || !GTIN_LENGTHS.has(code.length)) return {ok: true, code, kind: 'internal'}
  if (gtinCheckDigit(code.slice(0, -1)) !== Number(code.at(-1))) return {ok: false, reason: 'CHECK_DIGIT'}
  return {ok: true, code, kind: 'gtin'}
}

// A keyboard-wedge scanner types faster than a person and ends with Enter.
// Feed it every keydown. It returns the code only when a scan has completed.
export class WedgeReader {
  #buffer = ''
  #last = -Infinity
  readonly maxGapMs: number
  readonly minLength: number
  constructor(maxGapMs = 50, minLength = 4) {
    this.maxGapMs = maxGapMs
    this.minLength = minLength
  }
  key(key: string, at: number): string | null {
    if (at - this.#last > this.maxGapMs) this.#buffer = ''
    this.#last = at
    if (key === 'Enter' || key === 'Tab') {
      const code = this.#buffer
      this.#buffer = ''
      return code.length >= this.minLength ? code : null
    }
    // Shift, arrows and other named keys do not break a scan.
    if (key.length === 1) this.#buffer += key
    return null
  }
}
