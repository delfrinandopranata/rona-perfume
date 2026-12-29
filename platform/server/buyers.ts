// What each trade customer bought: twelve months, and the last 90 days against the 90 before, so a customer who goes quiet is seen in time.
// Goods count on the day they left, and returned goods are taken off on the day they came back. All sums are without tax.
import { DAY, dayIn } from './core.ts'
import type { Row } from './core.ts'
import type { Ctx } from './bus.ts'
import { marketDay } from './commands/finance.ts'

export async function buyers(c: Ctx, sales: string) {
  const today = marketDay(c), back = (n: number) => dayIn(c.actor.market, c.now - n * DAY), from = back(364), recent = back(89), earlier = back(179)
  // The sales come first in the text, because their three values have no numbers.
  const [rows, accounts] = await Promise.all([
    c.db.all(`WITH x AS (${sales}?4=1 GROUP BY p.ref) SELECT json_extract(q.data,'$.account') account,x.sku,x.name,max(k.kind) kind,max(k.volume_ul) volume_ul,sum(x.qty) units,sum(x.sales-x.tax) net,sum(x.cost) cost,sum(CASE WHEN x.day>=?5 THEN x.sales-x.tax ELSE 0 END) now,sum(CASE WHEN x.day>=?6 AND x.day<?5 THEN x.sales-x.tax ELSE 0 END) was,max(CASE WHEN x.qty>0 THEN x.day END) last
      FROM x JOIN doc q ON q.id=x.quote JOIN sku k ON k.id=x.sku GROUP BY 1,2`, c.entity, from, today, 1, recent, earlier),
    c.db.all("SELECT id,json_extract(data,'$.legal_name') name,state='approved' AND (expires IS NULL OR expires>?2) buys FROM doc WHERE entity=?1 AND kind='trade_account'", c.entity, c.now)])
  const items = accounts.map((a): Row => {
    const mine = rows.filter(r => r.account === a.id), add = (k: string) => mine.reduce((n, r) => n + r[k], 0), top = mine.filter(r => r.units > 0).sort((x, y) => y.units - x.units || (x.name < y.name ? -1 : 1))[0]
    return { id: a.id, name: a.name, buys: !!a.buys, net: add('net'), margin: add('net') - add('cost'), units: add('units'), now: add('now'), was: add('was'), last: mine.map(r => r.last).filter(Boolean).sort().at(-1) ?? null, top: top ? { name: top.name, kind: top.kind, volume_ul: top.volume_ul, units: top.units } : null }
  }).filter(x => x.last || x.net || x.buys).sort((a, b) => b.net - a.net || (a.name < b.name ? -1 : 1))
  const sum = (k: string) => items.reduce((n, x) => n + x[k], 0)
  return { currency: c.actor.currency, from, recent, net: sum('net'), margin: sum('margin'), now: sum('now'), was: sum('was'), quiet: items.filter(x => x.buys && x.was > 0 && x.now <= 0).length, items }
}
