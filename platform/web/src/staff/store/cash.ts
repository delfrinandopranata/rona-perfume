export type Currency = 'IDR' | 'MYR'

// Face values in minor units, largest first. Rp1.000 circulates as a note and a coin.
export type Denomination = {id: string; minor: number; form: 'note' | 'coin'}
const list = (notes: number[], coins: number[]): readonly Denomination[] => [
  ...notes.map(minor => ({id: `note-${minor}`, minor, form: 'note' as const})),
  ...coins.map(minor => ({id: `coin-${minor}`, minor, form: 'coin' as const})),
]
export const denominations: Readonly<Record<Currency, readonly Denomination[]>> = {
  IDR: list([100000, 50000, 20000, 10000, 5000, 2000, 1000], [1000, 500, 200, 100]),
  MYR: list([10000, 5000, 2000, 1000, 500, 100], [50, 20, 10, 5]),
}

export function countCash(currency: Currency, counts: Readonly<Record<string, number>>): number {
  const known = new Map(denominations[currency].map(d => [d.id, d.minor]))
  let total = 0
  for (const [id, pieces] of Object.entries(counts)) {
    const minor = known.get(id)
    if (minor === undefined) throw new RangeError('DENOMINATION')
    if (!Number.isSafeInteger(pieces) || pieces < 0) throw new RangeError('PIECES')
    total += minor * pieces
  }
  if (!Number.isSafeInteger(total)) throw new RangeError('TOTAL')
  return total
}

/** What a customer is likely to hand over: the exact amount, the next round sum, and the two after it that take the fewest notes. */
export function handed(currency: Currency, total: number): number[] {
  if (total <= 0) return []
  const notes = denominations[currency].filter(d => d.form === 'note' && d.minor >= (currency === 'IDR' ? 10000 : 500)).map(d => d.minor)
  const pieces = (sum: number) => notes.reduce((x, note) => ({ n: x.n + Math.floor(x.left / note), left: x.left % note }), { n: 0, left: sum }).n
  const [next, ...more] = [...new Set(notes.map(note => Math.ceil(total / note) * note))].filter(n => n > total).sort((a, b) => a - b)
  return next === undefined ? [total] : [total, next, ...more.sort((a, b) => pieces(a) - pieces(b) || b - a).slice(0, 2).sort((a, b) => a - b)]
}
