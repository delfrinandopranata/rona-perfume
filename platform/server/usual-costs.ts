// Before a month closes: which running costs came in every one of the three months before and are not booked in it, and which look booked twice.
// It only points at them. A cost that really did not come is no mistake, so nothing here stops a close.
import { need } from './core.ts'
import type { Row } from './core.ts'
import type { Ctx } from './bus.ts'
import { isMonth, marketDay } from './commands/finance.ts'
import { holds } from './budget.ts'
import { budgeted } from './profit.ts'

const BEFORE = 3, TWICE = 180
/** `none`: usual or planned, and nothing is booked. `much`: at least 1.8 times what it usually is, as when a line was booked twice. */
export function unusual(costs: Row[], budgets: Row[], ym: string, before: string[]) {
  const of = (account: string, m: string) => costs.filter(r => r.account === account && r.ym === m).reduce((a, r) => a + r.n, 0)
  return [...new Set([...costs, ...budgets].map(r => r.account as string))].filter(budgeted).flatMap((id): Row[] => {
    const past = before.map(m => of(id, m)), steady = past.every(n => n > 0), usual = steady ? Math.round(past.reduce((a, n) => a + n, 0) / BEFORE) : 0, now = of(id, ym), plan = holds(budgets, id, ym)
    if (now <= 0 && (steady || plan)) return [{ id, why: 'none', booked: now, usual, plan: steady ? 0 : plan }]
    return steady && now * 100 >= usual * TWICE ? [{ id, why: 'much', booked: now, usual, plan: 0 }] : []
  }).sort((a, b) => (a.why === b.why ? 0 : a.why === 'none' ? -1 : 1) || (b.usual || b.plan) - (a.usual || a.plan) || (a.id < b.id ? -1 : 1))
}
export async function usualCosts(c: Ctx, p: Record<string, string>) {
  need(isMonth(p.ym), 'INPUT', 400, { field: 'ym' }); const ym = p.ym!, back = (n: number) => new Date(Date.UTC(+ym.slice(0, 4), +ym.slice(5) - 1 - n, 1)).toISOString().slice(0, 7), before = Array.from({ length: BEFORE }, (_, i) => back(i + 1)), none = { currency: c.actor.currency, ym, items: [] as Row[] }
  // A month that still runs has costs to come, and a closed one is settled.
  if (ym >= marketDay(c).slice(0, 7) || await c.db.one("SELECT 1 FROM period WHERE entity=? AND ym=? AND state='closed'", c.entity, ym)) return none
  const [costs, budgets] = await Promise.all([c.db.all("SELECT period ym,key account,sum(amount) n FROM running WHERE entity=? AND kind='ledger' AND period>=? AND period<=? GROUP BY 1,2", c.entity, before.at(-1)!, ym), c.db.all('SELECT account,since,amount FROM cost_budget WHERE entity=? AND since<=?', c.entity, ym)])
  return { ...none, items: unusual(costs, budgets, ym, before) }
}
