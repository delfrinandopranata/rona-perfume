// What became of the orders of the web shop: paid and how soon, or never paid.
import type { Row } from './core.ts'
import type { Ctx } from './bus.ts'

/** Paid is paid, also when the order was cancelled and refunded later. An order without its full payment either still waits, ran out by itself or was cancelled. Whole hours, so half of the paid orders can be found without reading each one. An order that cost nothing has no time to pay. */
export async function unpaid(c: Ctx, from: string, to: string, at: { sql: string; args: any[] }) {
  const rows = await c.db.all(`SELECT location,fulfil,fate,hour,count(*) n,sum(total) total FROM (SELECT o.location,o.fulfil,o.total,CASE WHEN o.pay='paid' THEN 'paid' WHEN o.state='expired' THEN 'late' WHEN o.state='cancelled' THEN 'cancelled' ELSE 'waiting' END fate,
    CASE WHEN o.pay='paid' THEN (SELECT min(720,max(0,max(x.at)-o.at)/3600000) FROM tender x INDEXED BY tender_order WHERE x.order_id=o.id AND x.state='confirmed') END hour
    FROM orders o INDEXED BY orders_day WHERE o.entity=? AND o.day BETWEEN ? AND ? AND o.origin='web' AND ${at.sql}) GROUP BY 1,2,3,4`, c.entity, from, to, ...at.args)
  const names = new Map((await c.db.all('SELECT id,name FROM location WHERE entity=?', c.entity)).map(l => [l.id, l.name]))
  const figures = (of: Row[]) => {
    const add = (k: 'n' | 'total', ...fates: string[]) => of.filter(r => fates.includes(r.fate)).reduce((a, r) => a + r[k], 0), timed = of.filter(r => r.hour !== null).sort((a, b) => a.hour - b.hour), known = timed.reduce((a, r) => a + r.n, 0); let seen = 0
    return { orders: of.reduce((a, r) => a + r.n, 0), paid: add('n', 'paid'), half: timed.find(r => (seen += r.n) * 2 >= known)?.hour ?? null, late: add('n', 'late'), cancelled: add('n', 'cancelled'), waiting: add('n', 'waiting'), lost: add('total', 'late', 'cancelled') }
  }
  const key = (r: Row) => r.location + ':' + r.fulfil, items = [...new Set(rows.map(key))].map((id): Row => { const of = rows.filter(r => key(r) === id); return { id, name: names.get(of[0].location), fulfil: of[0].fulfil, ...figures(of) } }).sort((a, b) => b.lost - a.lost || (a.name + a.fulfil < b.name + b.fulfil ? -1 : 1))
  return { currency: c.actor.currency, from, to, total: rows.length ? figures(rows) : null, items }
}
