// What each kind of running cost may come to in a month, next to what the books say was spent.
import { need } from './core.ts'
import type { Row } from './core.ts'
import type { Ctx } from './bus.ts'
import { accountsOf, marketDay } from './commands/finance.ts'
import { budgeted } from './profit.ts'

/** The budget that holds in a month: the newest one that began in it or before. */
export const holds = (rows: Row[], account: string, ym: string) => rows.filter(r => r.account === account && r.since <= ym).reduce<Row | null>((a, r) => !a || r.since > a.since ? r : a, null)?.amount as number ?? 0
const month = (ym: string, back: number) => new Date(Date.UTC(+ym.slice(0, 4), +ym.slice(5) - 1 - back, 1)).toISOString().slice(0, 7)

export async function budget(c: Ctx, p: Record<string, string>) {
  const today = marketDay(c), now = today.slice(0, 7), ym = p.ym || now; need(/^20\d\d-(0[1-9]|1[0-2])$/.test(ym) && ym <= now, 'INPUT', 400, { field: 'ym' })
  const first = ym.slice(0, 4) + '-01', year = Array.from({ length: +ym.slice(5) }, (_, i) => month(ym, i))
  const [rows, spent, chart] = await Promise.all([
    c.db.all('SELECT account,since,amount FROM cost_budget WHERE entity=? ORDER BY account,since', c.entity),
    c.db.all("SELECT period ym,key account,sum(amount) n FROM running WHERE entity=? AND kind='ledger' AND period>=? AND period<=? GROUP BY 1,2", c.entity, first, ym), accountsOf(c.db, c.entity)])
  const costs = spent.filter(r => budgeted(r.account)), add = (x: Row[]) => x.reduce((a, r) => a + r.n, 0)
  const items = [...new Set([...chart.filter(budgeted), ...rows.map(r => r.account as string)])].map((id): Row => {
    const mine = costs.filter(r => r.account === id), next = rows.find(r => r.account === id && r.since > ym), had = year.filter(m => holds(rows, id, m) > 0)
    // The year compares like with like: only months that had a budget count on both sides.
    return { id, budget: holds(rows, id, ym), spent: add(mine.filter(r => r.ym === ym)), ytd: { budget: had.reduce((a, m) => a + holds(rows, id, m), 0), spent: add(mine.filter(r => had.includes(r.ym))) }, ...(next ? { next: { since: next.since, amount: next.amount } } : {}) }
  }).sort((a, b) => b.budget - a.budget || b.spent - a.spent || (a.id < b.id ? -1 : 1))
  const planned = items.filter(i => i.budget), sum = (x: Row[], f: (r: Row) => number) => x.reduce((a, r) => a + f(r), 0), days = new Date(Date.UTC(+ym.slice(0, 4), +ym.slice(5), 0)).getUTCDate()
  return { currency: c.actor.currency, ym, now, day: ym === now ? +today.slice(8) : days, days, months: Array.from({ length: 12 }, (_, i) => month(now, i)), starts: [0, 1, 2, 3].map(i => month(now, -i)), items, total: { budget: sum(planned, i => i.budget), spent: sum(planned, i => i.spent), unplanned: sum(items.filter(i => !i.budget), i => i.spent) } }
}
