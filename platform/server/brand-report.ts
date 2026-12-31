// What became of one brand's goods, for its owner: units sold, brought back and on hand. It is made to be sent out, so it holds no cost, no margin, no price and no customer.
import type { Row } from './core.ts'
import type { Ctx } from './bus.ts'
import { need } from './core.ts'
import { marketDay } from './commands/finance.ts'

const SPANS = [3, 6]
export async function brandReport(c: Ctx, p: Record<string, string>) {
  const house = await c.db.must('NOT_FOUND', 'SELECT id,name,kind FROM house WHERE id=? AND entity=?', p.house, c.entity); need(house.kind === 'partner', 'NOT_FOUND', 404)
  const today = marketDay(c), n = SPANS.includes(+(p.months ?? 3)) ? +(p.months ?? 3) : 3, at = (back: number) => { const d = new Date(today.slice(0, 7) + '-01'); d.setUTCMonth(d.getUTCMonth() - back); return d.toISOString().slice(0, 7) }
  // The months before this one in full, and this one up to today.
  const months = Array.from({ length: n + 1 }, (_, i) => at(n - i)), from = months[0] + '-01', mine = "FROM scent z JOIN sku k ON k.scent=z.id AND k.kind IN ('bottle','partner','vial','kit')"
  const [seller, skus, sold, stock] = await Promise.all([
    c.db.one('SELECT name FROM entity WHERE id=?', c.entity),
    c.db.all(`SELECT k.id,k.code,k.kind,k.volume_ul,z.name ${mine} WHERE z.entity=? AND z.house=?`, c.entity, house.id),
    c.db.all(`SELECT k.id,substr(o.day,1,7) ym,o.location,sum(l.fulfilled) units,sum(l.returned) back ${mine} CROSS JOIN order_line l INDEXED BY line_sku ON l.entity=k.entity AND l.sku=k.id CROSS JOIN orders o ON o.id=l.order_id WHERE z.entity=? AND z.house=? AND l.fulfilled>0 AND o.day>=? GROUP BY 1,2,3`, c.entity, house.id, from),
    // Everything that is still here or between two places, also what waits for its check or lies packed for a customer.
    c.db.all(`SELECT k.id,sum(s.qty) units ${mine} JOIN lot t ON t.entity=k.entity AND t.sku=k.id JOIN stock s ON s.entity=t.entity AND s.lot=t.id WHERE z.entity=? AND z.house=? AND s.qty>0 AND s.bucket IN ('available','quarantine','reserved','picked','transit') GROUP BY 1`, c.entity, house.id)])
  const names = await c.db.all('SELECT id,name FROM location WHERE entity=?', c.entity), add = (rows: Row[], k: string) => rows.reduce((a, r) => a + r[k], 0)
  const items = skus.map((k): Row => { const rows = sold.filter(r => r.id === k.id); return { ...k, by: months.map(ym => add(rows.filter(r => r.ym === ym), 'units')), sold: add(rows, 'units'), back: add(rows, 'back'), stock: stock.find(s => s.id === k.id)?.units ?? 0 } }).filter(r => r.sold || r.stock).sort((a, b) => b.sold - a.sold || (a.name < b.name ? -1 : a.name > b.name ? 1 : a.id < b.id ? -1 : 1))
  const places = [...new Set(sold.map(r => r.location as string))].map((id): Row => { const rows = sold.filter(r => r.location === id); return { id, name: names.find(l => l.id === id)?.name ?? '', sold: add(rows, 'units'), back: add(rows, 'back') } }).sort((a, b) => b.sold - a.sold || (a.name < b.name ? -1 : 1))
  return { house: house.name, seller: seller!.name, from, to: today, span: n, months, by: months.map((_, i) => items.reduce((a, r) => a + r.by[i], 0)), sold: add(items, 'sold'), back: add(items, 'back'), stock: add(items, 'stock'), items, places }
}
