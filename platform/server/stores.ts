// The stores of one company side by side. The figures add up as in the report: handed-over units, before returns, trade left out.
import type { Row } from './core.ts'
import type { Ctx } from './bus.ts'
import { DAY } from './core.ts'
import { costOf } from './channel-views.ts'

const day = (at: number) => new Date(at).toISOString().slice(0, 10)
/** An order belongs to the store that hands it over, so orders of the web shop and of marketplaces count there too. */
export async function stores(c: Ctx, { from, to }: { from: string; to: string }, w: { sql: string; args: unknown[] }, rich: boolean) {
  const n = Math.round((Date.parse(to) - Date.parse(from)) / DAY) + 1, before = n <= 366 ? { from: day(Date.parse(from) - n * DAY), to: day(Date.parse(from) - DAY) } : null, when = `o.entity=?1 AND o.day BETWEEN ?2 AND ?3 AND l.fulfilled>0 AND ${w.sql.replace('?', '?4').replace('(?)', '(?5)')}`, of = 'FROM orders o INDEXED BY orders_day CROSS JOIN order_line l ON l.order_id=o.id'
  const [now, was, names] = await Promise.all([
    c.db.all(`WITH r AS MATERIALIZED (SELECT r.line,sum(r.qty) back ${of} CROSS JOIN rma r ON r.line=l.id WHERE ${when} AND l.returned>0 AND r.state IN ('received','closed') AND COALESCE(r.disposition,'')<>'lost' AND r.parcel IS NULL GROUP BY r.line)
      SELECT o.location id,count(DISTINCT o.id) orders,sum(l.fulfilled) units,sum(l.net*l.fulfilled/l.qty) sales,sum(CASE WHEN o.origin='pos' THEN l.net*l.fulfilled/l.qty ELSE 0 END) till,sum(l.tax*l.fulfilled/l.qty) tax,COALESCE(sum(r.back),0) back${rich ? `,sum(${costOf}) cost` : ''} ${of} LEFT JOIN r ON r.line=l.id WHERE ${when} GROUP BY 1`, c.entity, from, to, ...w.args),
    before ? c.db.all(`SELECT o.location id,sum(l.net*l.fulfilled/l.qty) sales ${of} WHERE ${when} GROUP BY 1`, c.entity, before.from, before.to, ...w.args) : [],
    c.db.all('SELECT id,name,kind,state FROM location WHERE entity=?', c.entity)])
  // An open store that sold nothing stays in the list: that is a finding too.
  const mine = w.args[0] === null ? null : JSON.parse(w.args[1] as string) as string[], sold = new Set([...now, ...was].map(r => r.id as string))
  const items = names.filter(l => (l.kind === 'store' && l.state === 'active' || sold.has(l.id)) && (!mine || mine.includes(l.id))).map((l): Row => {
    const { tax, cost, id: _id, ...r } = (now.find(x => x.id === l.id) ?? { orders: 0, units: 0, sales: 0, till: 0, tax: 0, back: 0, cost: 0 }) as Row
    return { id: l.id, name: l.name, ...r, before: before ? was.find(x => x.id === l.id)?.sales ?? 0 : null, ...(rich ? { left: r.sales - tax - cost, net: r.sales - tax } : {}) }
  }).sort((a, b) => b.sales - a.sales || (a.name < b.name ? -1 : 1))
  return { currency: c.actor.currency, from, to, before, sales: items.reduce((a, x) => a + x.sales, 0), items }
}
