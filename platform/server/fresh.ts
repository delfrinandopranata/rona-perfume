// How the scents that came in during the last twelve months started: bottles sold in their first weeks, after returns.
// A scent starts on the day its first bottle was sold, so one that lay in quarantine for a month is not measured as slow.
import { DAY, dayIn } from './core.ts'
import type { Row } from './core.ts'
import type { Ctx } from './bus.ts'
import { marketDay } from './commands/finance.ts'

export const WEEKS = [4, 8, 12]
/** Trade parcels belong to a quote and are left out, as in the rest of the report. */
export async function fresh(c: Ctx, within: (col: string) => { sql: string; args: unknown[] }) {
  const today = marketDay(c), full = "k.kind IN ('bottle','partner')", w = within('o.location'), wf = within('f.location')
  const born = await c.db.all(`SELECT k.scent id,min(l.received_at) came FROM sku k CROSS JOIN lot l INDEXED BY lot_sku ON l.entity=k.entity AND l.sku=k.id WHERE k.entity=? AND ${full} GROUP BY 1 HAVING min(l.received_at)>?`, c.entity, c.now - 365 * DAY), ids = JSON.stringify(born.map(b => b.id)), mine = 'k.scent IN (SELECT value FROM json_each(?))'
  const [sold, free, names] = await Promise.all([
    c.db.all(`WITH s AS (SELECT k.scent id,o.day,o.location,l.fulfilled-l.returned units,l.net*(l.fulfilled-l.returned)/l.qty sales FROM sku k CROSS JOIN order_line l INDEXED BY line_sku ON l.entity=k.entity AND l.sku=k.id CROSS JOIN orders o ON o.id=l.order_id WHERE k.entity=? AND ${full} AND ${mine} AND l.fulfilled>0 AND ${w.sql}),
      a AS (SELECT s.*,CAST(julianday(day)-julianday(min(day) OVER (PARTITION BY id)) AS INTEGER) age FROM s)
      SELECT id,min(day) start,sum(units) units,sum(sales) sales,count(DISTINCT CASE WHEN units>0 THEN location END) stores,${WEEKS.map(n => `sum(CASE WHEN age<${n * 7} THEN units ELSE 0 END) w${n}`).join(',')} FROM a GROUP BY 1`, c.entity, ids, ...w.args),
    c.db.all(`SELECT k.scent id,sum(f.qty) stock FROM free_stock f JOIN sku k ON k.id=f.sku WHERE f.entity=? AND f.qty>0 AND ${full} AND ${mine} AND ${wf.sql} GROUP BY 1`, c.entity, ids, ...wf.args),
    c.db.all('SELECT s.id,s.name,h.name house FROM scent s JOIN house h ON h.id=s.house WHERE s.id IN (SELECT value FROM json_each(?))', ids)])
  const items = born.map((b): Row => {
    const s = sold.find(r => r.id === b.id), n = names.find(r => r.id === b.id)!, days = s ? Math.max(1, Math.round((Date.parse(today) - Date.parse(s.start)) / DAY) + 1) : null
    // A window that has not begun has no number. One that still runs says so.
    return { id: b.id, name: n.name, house: n.house, came: dayIn(c.actor.market, b.came), start: s?.start ?? null, days, units: s?.units ?? 0, sales: s?.sales ?? 0, stores: s?.stores ?? 0, stock: free.find(f => f.id === b.id)?.stock ?? 0, first: WEEKS.map((k, i) => !s || days! <= (WEEKS[i - 1] ?? 0) * 7 ? null : { units: s['w' + k] as number, runs: days! < k * 7 }) }
  // A store that never had the scent has nothing to say about it.
  }).filter(x => x.start || x.stock).sort((a, b) => +!a.start - +!b.start || (a.start === b.start ? 0 : (a.start ?? '') < (b.start ?? '') ? 1 : -1) || (a.name < b.name ? -1 : 1))
  return { currency: c.actor.currency, weeks: WEEKS, items }
}
