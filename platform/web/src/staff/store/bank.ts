// Bank lines pasted as "day; reference; amount". A line that is unclear is named, never guessed or skipped.
import { parseMoney } from '../../lib/format.ts'

export interface BankRow { day: string; reference: string; amount: number }
export function readBank(text: string, currency: string): { rows: BankRow[]; bad: number[] } {
  const rows: BankRow[] = [], bad: number[] = []
  text.split(/\r?\n/).forEach((line, i) => {
    if (!line.trim()) return
    const [day, reference, amount, ...more] = line.split(/[;\t]/).map(x => x.trim()), at = Date.parse(day + 'T00:00:00Z'), n = parseMoney(amount ?? '', currency)
    if (more.length || !/^\d{4}-\d\d-\d\d$/.test(day) || Number.isNaN(at) || new Date(at).toISOString().slice(0, 10) !== day || !reference || n === null || n === 0) bad.push(i + 1); else rows.push({ day, reference, amount: n })
  })
  return { rows, bad }
}
