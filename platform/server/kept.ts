// What each marketplace keeps of the sales, by kind of fee, from its own payout statements of the last six months.
import type { Row } from './core.ts'
import type { Ctx } from './bus.ts'
import { marketDay } from './commands/finance.ts'

const MONTHS = 6, HALF = 3
const SALES = ['item_gross', 'seller_discount', 'platform_reimbursement', 'refund'], FEES = ['commission', 'service_fee', 'affiliate_fee'], SHIPPING = ['carrier_fee', 'buyer_shipping']
/** Tax held back and a reserve are not the marketplace's money, so they stand apart. So does a line that nobody can name. */
export function keptOf(rows: Row[]) {
  const of = (...kinds: string[]) => rows.filter(r => kinds.includes(r.kind)).reduce((a, r) => a + r.n, 0), less = (n: number) => n ? -n : 0
  const sales = of(...SALES), [commission, service, affiliate] = FEES.map(k => less(of(k))) as [number, number, number], shipping = less(of(...SHIPPING)), kept = commission + service + affiliate + shipping, known = [...SALES, ...FEES, ...SHIPPING, 'tax', 'reserve', 'reserve_release']
  return { sales, commission, service, affiliate, shipping, kept, share: sales > 0 ? Math.round(kept * 10000 / sales) : null, tax: less(of('tax')), held: less(of('reserve', 'reserve_release')), other: less(rows.filter(r => !known.includes(r.kind)).reduce((a, r) => a + r.n, 0)) }
}

export async function kept(c: Ctx) {
  const now = marketDay(c).slice(0, 7), at = (back: number) => { const d = new Date(now + '-01'); d.setUTCMonth(d.getUTCMonth() - back); return d.toISOString().slice(0, 7) }, months = Array.from({ length: MONTHS }, (_, i) => at(i)), half = at(HALF - 1)
  // A corrected statement replaces the earlier one, so only the current one counts.
  const rows = await c.db.all("SELECT s.connection,substr(s.day,1,7) ym,x.kind,sum(x.amount) n FROM statement s INDEXED BY statement_day CROSS JOIN statement_line x ON x.statement=s.id WHERE s.entity=? AND s.day>=? AND s.day<? AND s.state='current' GROUP BY 1,2,3", c.entity, months.at(-1) + '-01', at(-1) + '-01')
  const shops = await c.db.all('SELECT id,route,shop FROM connection WHERE entity=? AND id IN (SELECT value FROM json_each(?))', c.entity, JSON.stringify([...new Set(rows.map(r => r.connection))]))
  const items = shops.map((s): Row => { const mine = rows.filter(r => r.connection === s.id); return { ...s, ...keptOf(mine), now: keptOf(mine.filter(r => r.ym >= half)).share, was: keptOf(mine.filter(r => r.ym < half)).share } }).sort((a, b) => b.kept - a.kept || (a.id < b.id ? -1 : 1))
  return { currency: c.actor.currency, from: months.at(-1), half, to: now, total: rows.length ? keptOf(rows) : null, items, months: months.map((ym): Row => ({ ym, ...keptOf(rows.filter(r => r.ym === ym)) })).filter(m => rows.some(r => r.ym === m.ym)), lines: shops.flatMap(s => months.filter(ym => rows.some(r => r.connection === s.id && r.ym === ym)).map((ym): Row => ({ route: s.route, shop: s.shop, ym, ...keptOf(rows.filter(r => r.connection === s.id && r.ym === ym)) }))) }
}
