// What each month left over: sales, what the goods cost, fees and running costs, straight from the books.
// Only booked entries count, so a rent that nobody booked is missing here too. Balance accounts, such as the bank or stock, are not profit.
import type { Row } from './core.ts'
import type { Ctx } from './bus.ts'
import { marketDay } from './commands/finance.ts'

export type Group = 'sales' | 'goods' | 'fees' | 'running'
const GROUPS: Record<string, Group> = { revenue: 'sales', 'revenue:trade': 'sales', shipping_income: 'sales', discounts: 'sales', sales_returns: 'sales', 'income:other': 'sales', cogs: 'goods', sampling: 'goods', write_off: 'goods', cash_variance: 'running' }
const BALANCE = /^(cash|safe|bank|inventory|tax_payable|tax_withheld|deposits|unallocated|suspense|owner_funds|marketplace_reserve|benefit_liability|gift_liability|opening_balance|payable|receivable|clearing)(:|$)/
/** Where an account counts. An account that nobody sorted is a running cost, so it can't slip out of the result unseen. */
export const groupOf = (account: string): Group | null => GROUPS[account] ?? (account.startsWith('fees:') ? 'fees' : BALANCE.test(account) ? null : 'running')
/** A budget is for costs that somebody decides on. Marketplace fees follow the sales, and a till that does not add up is no plan. */
export const budgeted = (account: string) => groupOf(account) === 'running' && account !== 'cash_variance'
const MONTHS = 12, FULL = 3
/** The sales that a month needs before anything is left, at the running costs and the margin of the last full months. Costs here stand below zero, as in the result. */
export function evenOf(months: Row[]) {
  const full = months.filter(m => m.state !== 'now').slice(0, FULL), sum = (k: string) => full.reduce((a, m) => a + m[k], 0), n = full.length, sales = sum('sales'), left = sales + sum('goods') + sum('fees'), costs = -sum('running')
  const why = !n ? 'early' : costs <= 0 ? 'costs' : left <= 0 ? 'margin' : null
  return { months: full.map(m => m.ym as string), why, costs: n ? Math.round(costs / n) : 0, usual: n ? Math.round(sales / n) : 0, share: sales > 0 ? Math.round(left * 10000 / sales) : null, need: why ? null : Math.ceil(costs / left * sales / n), sofar: (months.find(m => m.state === 'now')?.sales ?? 0) as number }
}
export async function profit(c: Ctx) {
  const now = marketDay(c).slice(0, 7), at = (back: number) => { const d = new Date(now + '-01'); d.setUTCMonth(d.getUTCMonth() - back); return d.toISOString().slice(0, 7) }, first = at(MONTHS - 1)
  const [rows, closed] = await Promise.all([
    c.db.all("SELECT period ym,key account,sum(amount) n FROM running WHERE entity=? AND kind='ledger' AND period>=? AND period<=? GROUP BY 1,2", c.entity, first, now),
    c.db.all("SELECT ym FROM period WHERE entity=? AND state='closed' AND ym>=?", c.entity, first)])
  // Debits stand above zero in the books. Here income does.
  const lines = rows.map((r): Row => ({ ym: r.ym, account: r.account, group: groupOf(r.account), n: 0 - r.n })).filter(r => r.group && r.n), add = (x: Row[]) => x.reduce((a, r) => a + r.n, 0)
  const sums = (x: Row[]) => { const of = (g: Group) => add(x.filter(r => r.group === g)); return { sales: of('sales'), goods: of('goods'), gross: of('sales') + of('goods'), fees: of('fees'), running: of('running'), result: add(x) } }
  const used = [...new Set(rows.map(r => r.ym as string))].sort()[0] ?? now, months = Array.from({ length: MONTHS }, (_, i) => at(i)).filter(ym => ym >= used).map((ym): Row => ({ ym, state: closed.some(p => p.ym === ym) ? 'closed' : ym === now ? 'now' : 'open', ...sums(lines.filter(r => r.ym === ym)) }))
  const accounts = [...new Set(lines.map(r => r.account as string))].map((account): Row => { const mine = lines.filter(r => r.account === account), in_ = (ym: string) => add(mine.filter(r => r.ym === ym)); return { id: account, group: mine[0]!.group, total: add(mine), now: in_(now), last: in_(at(1)) } }), order: Group[] = ['sales', 'goods', 'fees', 'running']
  accounts.sort((a, b) => order.indexOf(a.group) - order.indexOf(b.group) || Math.abs(b.total) - Math.abs(a.total) || (a.id < b.id ? -1 : 1))
  return { currency: c.actor.currency, now, last: at(1), months, total: sums(lines), even: evenOf(months), accounts, suspense: rows.filter(r => r.account === 'suspense').reduce((a, r) => a - r.n, 0), rent: lines.some(r => r.account === 'expense:rent' || r.account === 'expense:salary') }
}
