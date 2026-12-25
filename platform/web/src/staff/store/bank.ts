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

export interface Paid { id: string; kind: string; amount: number; reference: string }
/** The payment behind each bank line. `sure` needs the same amount and the payment's own reference in the line, and nothing else that fits. `likely` is the only payment of that amount, which a person has to look at. */
export function pair<P extends Paid>(lines: { id: string; reference: string; amount: number }[], paid: P[]): Map<string, { sure: boolean; to: P }> {
  const named = (line: string, ref: string) => { const parts = ref.toUpperCase().match(/[A-Z0-9]+/g) ?? []; return parts.join('').length >= 5 && new RegExp(`(?<![A-Z0-9])${parts.join('[^A-Z0-9]*')}(?![A-Z0-9])`).test(line.toUpperCase()) }
  const out = new Map<string, { sure: boolean; to: P }>(), fits = (l: { amount: number }) => paid.filter(p => p.amount === l.amount), claims = new Map<string, number>()
  for (const l of lines) { const hit = fits(l).filter(p => named(l.reference, p.reference)); if (hit.length === 1) { out.set(l.id, { sure: true, to: hit[0] }); claims.set(hit[0].id, (claims.get(hit[0].id) ?? 0) + 1) } }
  for (const x of out.values()) if (claims.get(x.to.id)! > 1) x.sure = false
  const taken = new Set([...out.values()].map(x => x.to.id))
  for (const l of lines) if (!out.has(l.id)) { const free = fits(l).filter(p => !taken.has(p.id)); if (free.length === 1 && lines.filter(o => !out.has(o.id) && o.amount === l.amount).length === 1) out.set(l.id, { sure: false, to: free[0] }) }
  return out
}
