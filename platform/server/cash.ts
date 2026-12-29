// What still has to be paid in the next eight weeks, against the money in the bank.
// Only what is already known counts in the weeks: supplier bills by the day they are due and ordered goods by the day they were promised. No future sale is guessed.
// Rent, salaries and the like have no due day in the books. They stand beside the weeks, at the pace of the last full months.
import { DAY } from './core.ts'
import type { Row } from './core.ts'
import type { Ctx } from './bus.ts'
import { marketDay } from './commands/finance.ts'
import { CAME, WENT, awaited, worth } from './store-views.ts'

const WEEKS = 8, SHOWN = 300, plus = (day: string, n: number) => new Date(Date.parse(day) + n * DAY).toISOString().slice(0, 10)
/** Goods still to come, by promised day. A bill that came before the goods already asks for the earliest of them, so that part is left out. */
export function toBill(lines: Row[], ahead: number): { day: string | null; amount: number }[] {
  const parts: { day: string | null; amount: number }[] = []
  for (const l of lines) { let left = l.ordered - l.received; for (const x of awaited(l)) { const n = Math.min(left, x.left); left -= n; if (n > 0) parts.push({ day: x.day, amount: n * l.unit_cost }) } if (left > 0) parts.push({ day: null, amount: left * l.unit_cost }) }
  parts.sort((a, b) => (a.day ?? '9') < (b.day ?? '9') ? -1 : (a.day ?? '9') > (b.day ?? '9') ? 1 : 0)
  const days = new Map<string | null, number>(); for (const x of parts) { const n = Math.min(ahead, x.amount); ahead -= n; if (x.amount > n) days.set(x.day, (days.get(x.day) ?? 0) + x.amount - n) }
  return [...days].map(([day, amount]) => ({ day, amount }))
}

const FULL = 3
/** What the running costs came to in the last full months, and about how much that is for the weeks ahead. Petty cash is left out: it leaves the till, not the bank. A month before the first entry in the books is no month without costs. */
export function usualOf(rows: Row[], first: string | null, today: string) {
  const at = (back: number) => { const d = new Date(today.slice(0, 7) + '-01'); d.setUTCMonth(d.getUTCMonth() - back); return d.toISOString().slice(0, 7) }
  const months = Array.from({ length: FULL }, (_, i) => at(FULL - i)).filter(ym => first !== null && ym >= first), mine = rows.filter(r => months.includes(r.ym) && r.account !== 'expense:petty')
  const costs = [...new Set(mine.map(r => r.account as string))].map((id): Row => { const by = months.map(ym => mine.filter(r => r.account === id && r.ym === ym).reduce((a, r) => a + r.n, 0)); return { id, by, month: Math.round(by.reduce((a, n) => a + n, 0) / months.length) } }).filter(r => r.by.some((n: number) => n)).sort((a, b) => b.month - a.month || (a.id < b.id ? -1 : 1))
  const month = costs.reduce((a, r) => a + r.month, 0); return { months, costs, month, ahead: Math.max(0, Math.round(month * 12 * WEEKS * 7 / 365)) }
}

export async function cash(c: Ctx) {
  const today = marketDay(c)
  const [books, bills, orders, lines, bank, spent, begun] = await Promise.all([
    c.db.all("SELECT key account,sum(amount) n FROM running WHERE entity=? AND kind='ledger' AND (key IN ('bank','safe','cash','tax_payable','payable:supplier','payable:consignment') OR (key>='clearing:' AND key<'clearing;')) GROUP BY key", c.entity),
    c.db.all("SELECT b.id,b.number,b.amount,b.due,(SELECT json_extract(d.data,'$.legal_name') FROM doc d WHERE d.id=b.supplier) supplier FROM supplier_invoice b WHERE b.entity=? AND b.paid IS NULL AND b.amount<>0", c.entity),
    // Goods on consignment are paid for when they sell, so an order that brings only those asks for nothing on arrival.
    c.db.all(`SELECT p.id,p.number,(SELECT json_extract(d.data,'$.legal_name') FROM doc d WHERE d.id=p.supplier) supplier,COALESCE((SELECT sum(i.amount) FROM supplier_invoice i WHERE i.entity=p.entity AND i.supplier=p.supplier AND i.po=p.id),0) billed,${worth('p.id', CAME)}-${worth('p.id', WENT)} here,
      EXISTS(SELECT 1 FROM lot l WHERE l.entity=p.entity AND l.po=p.id AND l.ownership='consignment') AND NOT EXISTS(SELECT 1 FROM lot l WHERE l.entity=p.entity AND l.po=p.id AND l.ownership<>'consignment') lent FROM po p WHERE p.entity=? AND p.state='open'`, c.entity),
    c.db.all("SELECT l.po,l.ordered,l.received,l.unit_cost,l.schedule FROM po p JOIN po_line l ON l.po=p.id WHERE p.entity=? AND p.state='open' AND l.received<l.ordered", c.entity),
    c.db.one("SELECT count(*) n,COALESCE(sum(amount),0) amount FROM bank_entry WHERE entity=? AND state='open'", c.entity),
    c.db.all("SELECT period ym,key account,sum(amount) n FROM running WHERE entity=? AND kind='ledger' AND key>='expense:' AND key<'expense;' AND period<? GROUP BY 1,2", c.entity, today.slice(0, 7)),
    c.db.one("SELECT min(period) ym FROM running WHERE entity=? AND kind='journal' AND key=''", c.entity)])
  const of = (account: string) => books.find(b => b.account === account)?.n ?? 0, sum = (rows: Row[]) => rows.reduce((a, r) => a + r.amount, 0)
  const items: Row[] = bills.map(b => ({ id: b.id, of: b.amount < 0 ? 'credit' : 'bill', number: b.number, supplier: b.supplier, day: b.amount < 0 ? null : b.due, amount: b.amount }))
  let early = 0
  for (const o of orders) { const over = Math.max(0, o.billed - o.here); early += over; if (!o.lent) for (const x of toBill(lines.filter(l => l.po === o.id), over)) items.push({ id: o.id + (x.day ?? ''), of: 'goods', number: o.number, supplier: o.supplier, ...x }) }
  // The books owe suppliers for all goods that came. What no bill asks for yet has no day.
  const open: Row[] = [{ of: 'unbilled', amount: Math.max(0, early - of('payable:supplier') - sum(bills)) }, { of: 'consigned', amount: Math.max(0, -of('payable:consignment')) }, { of: 'tax', amount: Math.max(0, -of('tax_payable')) }, { of: 'bill', amount: sum(items.filter(i => i.of === 'bill' && !i.day)) }, { of: 'goods', amount: sum(items.filter(i => i.of === 'goods' && !i.day)) }, { of: 'credit', amount: sum(items.filter(i => i.of === 'credit')) }].filter(x => x.amount)
  const start = of('bank'), end = plus(today, WEEKS * 7), dated = items.filter(i => i.day).map((i): Row => ({ ...i, late: i.day < today })), rows: Row[] = []; let left = start
  const row = (part: string, from: string | null, to: string | null, inside: Row[]) => { const b = sum(inside.filter(i => i.of === 'bill')), g = sum(inside.filter(i => i.of === 'goods')); left -= b + g; rows.push({ id: from ?? part, part, from, to, bills: b, goods: g, left }) }
  const late = dated.filter(i => i.late && i.of === 'bill'); if (late.length) row('late', null, null, late)
  // Goods that should have come already can come any day.
  for (let w = 0; w < WEEKS; w++) { const from = plus(today, w * 7), to = plus(from, 6); row('week', from, to, dated.filter(i => !late.includes(i) && (i.day >= from || w === 0) && i.day <= to)) }
  const short = rows.find(r => r.left < 0), later = dated.filter(i => i.day >= end), soon = dated.filter(i => i.day < end).sort((a, b) => a.day < b.day ? -1 : a.day > b.day ? 1 : b.amount - a.amount)
  const usual = usualOf(spent, begun?.ym ?? null, today)
  return {
    currency: c.actor.currency, today, until: plus(end, -1), bank: start, hand: of('safe') + of('cash'), way: books.filter(b => b.account.startsWith('clearing:')).reduce((a, b) => a + b.n, 0), unplaced: { n: bank!.n, amount: bank!.amount },
    out: start - left, left, short: short ? { part: short.part, from: short.from, gap: -Math.min(...rows.map(r => r.left)) } : null, rows, later: sum(later), usual: { ...usual, left: left - usual.ahead }, open, items: soon.slice(0, SHOWN), ...(soon.length > SHOWN ? { more: true } : {})
  }
}
