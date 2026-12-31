// What a trade quote leaves after tax and the goods, line by line, so that whoever approves it sees a line under cost.
import type { Row } from './core.ts'
import type { Ctx } from './bus.ts'
import { need } from './core.ts'
import { quoteLines, unitAt } from './commands/trade.ts'
import { priced, remains, shareOf, smallest } from './leaves.ts'

/** Worked out at the price of all quoted units. A price step is never dearer than the one before it, so a buyer who takes fewer units pays as much for each or more. */
export async function quoteLeaves(c: Ctx, p: Record<string, string>) {
  const doc = await c.db.must('DOC', "SELECT state,data FROM doc WHERE id=? AND entity=? AND kind='trade_quote'", p.id, c.entity), d = JSON.parse(doc.data) as Row; need(['draft', 'review', 'approved'].includes(doc.state), 'TRANSITION')
  const lines = quoteLines(d), { skus } = await priced(c), names = new Map((await c.db.all('SELECT k.id,k.code,k.kind,k.volume_ul,s.name FROM json_each(?2) v CROSS JOIN sku k ON k.id=v.value JOIN scent s ON s.id=k.scent WHERE k.entity=?1', c.entity, JSON.stringify(lines.map(l => l.sku)))).map(k => [k.id as string, k]))
  const items = lines.map((l): Row => {
    // Quoted prices include tax in both countries, also where the shop adds it at the end.
    const k = skus.find(x => x.what.id === l.sku), unit = unitAt(d, l.sku, l.qty), x = remains(unit * l.qty, k?.lot, k?.rule && { rate: k.rule.rate, inclusive: true }, l.qty), usual = k?.prices.find(q => q.location === '*' && q.channel === 'pos') ?? k?.prices.find(q => q.location === '*' && q.channel === '*'), shop = usual ? remains(usual.amount, null, k!.rule).pays : null
    return { ...names.get(l.sku), id: l.sku, qty: l.qty, unit, shop, off: shop ? Math.round((shop - unit) * 10000 / shop) : null, ...x, each: x.left === null ? null : Math.round(x.left / l.qty), ...shareOf(x, k?.lot) }
  }).sort(smallest)
  const known = items.filter(x => x.left !== null), sum = (k: string) => known.reduce((a, x) => a + x[k], 0), net = sum('pays') - sum('tax')
  return { currency: c.actor.currency, loses: known.filter(x => x.left <= 0).length, open: items.length - known.length, left: sum('left'), net, share: net > 0 ? Math.round(sum('left') * 10000 / net) : null, samples: d.sample_allowance ?? 0, items }
}
