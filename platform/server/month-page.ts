// One month on one page: the result from the books, where and what was sold, beside the month before and the same month a year ago.
import type { Row } from './core.ts'
import type { Ctx } from './bus.ts'
import { isMonth, marketDay } from './commands/finance.ts'
import { groupOf } from './profit.ts'

const BEST = 10, FELL = 5, YEARS = 24
export const shift = (ym: string, by: number) => { const d = new Date(ym + '-01'); d.setUTCMonth(d.getUTCMonth() + by); return d.toISOString().slice(0, 7) }
/** What stood in the balance accounts, as amounts that a reader expects above zero. Nothing else in the books is a thing to have or to owe here. */
export function standing(rows: { account: string; n: number }[]) {
  const sum = (is: (a: string) => boolean) => rows.filter(r => is(r.account)).reduce((a, r) => a + r.n, 0), starts = (...of: string[]) => (a: string) => of.some(x => a.startsWith(x))
  return { money: sum(a => ['bank', 'safe', 'cash'].includes(a)), stock: sum(a => a === 'inventory'), ours: sum(starts('receivable:', 'clearing:', 'marketplace_reserve')), theirs: 0 - sum(starts('payable:')) }
}
export async function monthPage(c: Ctx, p: Record<string, string>, sales: string) {
  const now = marketDay(c).slice(0, 7), first = shift(now, -YEARS), known = (await c.db.all("SELECT DISTINCT period ym FROM running WHERE entity=? AND kind='ledger' AND period>=? AND period<=? ORDER BY period DESC", c.entity, first, now)).map(r => r.ym as string)
  const months = known.length ? Array.from({ length: YEARS + 1 }, (_, i) => shift(now, -i)).filter(ym => ym >= known.at(-1)!) : [now], ym = isMonth(p.ym ?? '') && months.includes(p.ym!) ? p.ym! : months[1] ?? now
  // A month that still runs is not set beside a whole one.
  const runs = ym === now, was = !runs && months.includes(shift(ym, -1)) ? shift(ym, -1) : null, year = !runs && months.includes(shift(ym, -12)) ? shift(ym, -12) : null, all = [ym, was, year].filter(x => x !== null), list = JSON.stringify(all), when = "o.entity=?1 AND o.day BETWEEN m.value||'-01' AND m.value||'-31'"
  const [ledger, closed, sold, counts, back, stood, seller, ...trade] = await Promise.all([
    c.db.all("SELECT period ym,key account,sum(amount) n FROM running WHERE entity=?1 AND kind='ledger' AND period IN (SELECT value FROM json_each(?2)) GROUP BY 1,2", c.entity, list),
    c.db.one("SELECT 1 FROM period WHERE entity=? AND ym=? AND state='closed'", c.entity, ym),
    c.db.all(`SELECT m.value ym,o.origin,o.location,l.sku,sum(l.fulfilled) units,sum((l.net-l.tax)*l.fulfilled/l.qty) sales FROM json_each(?2) m CROSS JOIN orders o INDEXED BY orders_day CROSS JOIN order_line l ON l.order_id=o.id WHERE ${when} AND l.fulfilled>0 GROUP BY 1,2,3,4`, c.entity, list),
    c.db.all(`SELECT m.value ym,count(*) n FROM json_each(?2) m CROSS JOIN orders o INDEXED BY orders_day WHERE ${when} AND EXISTS(SELECT 1 FROM order_line l WHERE l.order_id=o.id AND l.fulfilled>0) GROUP BY 1`, c.entity, list),
    c.db.all("SELECT substr(day,1,7) ym,sum(amount) n FROM refund WHERE entity=?1 AND state='confirmed' AND substr(day,1,7) IN (SELECT value FROM json_each(?2)) GROUP BY 1", c.entity, list),
    c.db.all("SELECT key account,sum(amount) n FROM running WHERE entity=? AND kind='ledger' AND period<=? GROUP BY key", c.entity, ym),
    c.db.one('SELECT name FROM entity WHERE id=?', c.entity),
    // The sales come first in the text, because their three values have no numbers.
    ...all.map(m => c.db.all(`SELECT 'trade' origin,NULL location,sku,sum(qty) units,sum(sales-tax) sales FROM (${sales}?4=1 GROUP BY p.ref) GROUP BY sku`, c.entity, m + '-01', m + '-31', 1))])
  const lines = [...sold, ...trade.flatMap((r, i) => (r as Row[]).map(x => ({ ...x, ym: all[i] })))] as Row[], add = (rows: Row[], k: string) => rows.reduce((a, r) => a + r[k], 0), inMonth = (rows: Row[], m: string | null) => rows.filter(r => r.ym === m)
  const book = (m: string) => { const of = (g: string) => 0 - add(inMonth(ledger, m).filter(r => groupOf(r.account) === g), 'n'), s = of('sales'), goods = of('goods'), fees = of('fees'), running = of('running'); return { sales: s, goods, gross: s + goods, fees, running, result: s + goods + fees + running, orders: inMonth(counts, m)[0]?.n ?? 0, units: add(inMonth(lines, m), 'units'), back: inMonth(back, m)[0]?.n ?? 0 } }
  const by = (k: string) => [...new Set([ym, was].flatMap(m => inMonth(lines, m)).map(r => r[k]).filter(x => x !== null))].map((id): Row => { const mine = lines.filter(r => r[k] === id); return { id, units: add(inMonth(mine, ym), 'units'), sales: add(inMonth(mine, ym), 'sales'), was: was ? add(inMonth(mine, was), 'sales') : null } }).sort((a, b) => b.sales - a.sales || (a.id < b.id ? -1 : 1))
  const skus = by('sku'), best = skus.filter(x => x.sales > 0).slice(0, BEST), fell = was ? skus.filter(x => x.sales < x.was).sort((a, b) => a.sales - a.was - (b.sales - b.was) || (a.id < b.id ? -1 : 1)).slice(0, FELL) : []
  const [names, places] = await Promise.all([c.db.all('SELECT k.id,k.code,k.kind,k.volume_ul,s.name FROM json_each(?2) v CROSS JOIN sku k ON k.id=v.value JOIN scent s ON s.id=k.scent WHERE k.entity=?1', c.entity, JSON.stringify([...new Set([...best, ...fell].map(x => x.id))])), c.db.all('SELECT id,name FROM location WHERE entity=?', c.entity)])
  const named = (x: Row): Row => ({ ...names.find(k => k.id === x.id), ...x })
  return { currency: c.actor.currency, seller: seller!.name, ym, months, none: !inMonth([...ledger, ...lines], ym).length, state: closed ? 'closed' : runs ? 'now' : 'open', was, year, books: all.map(m => ({ ym: m, ...book(m) })), end: standing(stood as never), suspense: stood.find(r => r.account === 'suspense')?.n ?? 0, sold: add(inMonth(lines, ym), 'sales'), channels: by('origin'), places: by('location').map(x => ({ ...x, name: places.find(l => l.id === x.id)?.name ?? '' })), best: best.map(named), fell: fell.map(named) }
}
