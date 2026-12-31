// The stock as it stood at the end of a month that is over: today's shelves with every later move taken back.
import { Db, ground, need } from './core.ts'
import type { Row } from './core.ts'
import type { Ctx } from './bus.ts'
import { marketDay } from './commands/finance.ts'

const SHOWN = 2000, BACK = 12, OURS = "('available','quarantine','reserved','picked','transit','damaged','recall','exception')", HELD = "('quarantine','damaged','recall','exception')"
const plus = (ym: string, n: number) => { const [y, m] = ym.split('-').map(Number), d = new Date(Date.UTC(y!, m! - 1 + n, 1)); return d.toISOString().slice(0, 7) }
const add = (rows: Row[], k: string) => rows.reduce((a, r) => a + r[k], 0)
/** Moves are numbered in the order in which they happen, so the first one after a moment is found in a few steps and not by reading them all. */
const FIRST = `WITH RECURSIVE b(lo,hi) AS (SELECT (SELECT min(seq) FROM movement),(SELECT max(seq)+1 FROM movement) UNION ALL
  SELECT CASE WHEN (SELECT at FROM movement WHERE seq>=(lo+hi)/2 ORDER BY seq LIMIT 1)<?1 THEN (lo+hi)/2+1 ELSE lo END,CASE WHEN (SELECT at FROM movement WHERE seq>=(lo+hi)/2 ORDER BY seq LIMIT 1)<?1 THEN hi ELSE (lo+hi)/2 END FROM b WHERE lo<hi) SELECT lo n FROM b WHERE lo=hi`
/** Whether a move from after `end` has left. The newest pack says how far they go, by day in UTC. On the day of `end` itself, a later move that is still here though its neighbours were looked through tells that they went further. */
async function left(c: Ctx, end: number, behind: boolean) {
  if (!c.env.ARCHIVE) return behind
  const day = new Date(end).toISOString().slice(0, 10), last = (await new Db(c.env.ARCHIVE, true).one("SELECT last FROM pack WHERE entity=? AND kind='movement' ORDER BY id DESC LIMIT 1", c.entity))?.last as string | undefined
  return !!last && (last > day || last === day && behind)
}
export async function stockThen(c: Ctx, p: Record<string, string>) {
  const last = plus(marketDay(c), -1), ym = p.ym || last; need(/^\d{4}-(0[1-9]|1[0-2])$/.test(ym) && ym <= last && ym > plus(last, -BACK), 'INPUT', 400, { field: 'ym' })
  // Both markets have one time zone for their books and no summer time.
  const end = Date.parse(`${plus(ym, 1)}-01T00:00:00${c.actor.market === 'ID' ? '+07:00' : '+08:00'}`), months = Array.from({ length: BACK }, (_, i) => plus(last, -i)), head = { currency: c.actor.currency, ym, months }
  const [first, mark] = await Promise.all([c.db.one(FIRST, end), c.db.one("SELECT CAST(upto AS INTEGER) n FROM archive_mark WHERE entity=? AND kind='movement'", c.entity)]), from = first?.n ?? 0
  // Moves that came after that month can lie in the second database. Then today's shelves can't be taken back that far.
  if (mark && await left(c, end, from <= mark.n)) return { ...head, away: true }
  const [rows, books, open] = await Promise.all([
    c.db.all(`WITH later AS MATERIALIZED (SELECT lot,qty,from_loc,from_bucket,to_loc,to_bucket FROM movement NOT INDEXED WHERE seq>=?2 AND entity=?1), was AS (
        SELECT s.lot,s.location,s.bucket,s.qty FROM location v CROSS JOIN stock s INDEXED BY stock_place ON s.entity=v.entity AND s.location=v.id WHERE v.entity=?1 AND s.qty>0 AND s.bucket IN ${OURS}
        UNION ALL SELECT lot,to_loc,to_bucket,-qty FROM later WHERE to_bucket IN ${OURS} UNION ALL SELECT lot,from_loc,from_bucket,qty FROM later WHERE from_loc IS NOT NULL AND from_bucket IN ${OURS})
      SELECT l.id,l.code,z.name,k.kind,k.volume_ul,${ground('z')},h.name house,v.id location,v.name place,l.ownership,l.unit_cost,sum(w.qty) units,sum(CASE WHEN w.bucket IN ${HELD} THEN w.qty ELSE 0 END) held FROM was w JOIN lot l ON l.id=w.lot JOIN sku k ON k.id=l.sku JOIN scent z ON z.id=k.scent JOIN house h ON h.id=z.house JOIN location v ON v.id=w.location GROUP BY w.lot,w.location HAVING sum(w.qty)>0`, c.entity, from),
    c.db.one("SELECT COALESCE(sum(amount),0) n FROM running WHERE entity=? AND kind='ledger' AND key='inventory' AND period<=?", c.entity, ym),
    // A returned bottle stays among the goods sold until somebody inspects it. Those that waited at that moment: the ones that wait now, less those that came later, and those that were inspected later.
    c.db.one(`SELECT (SELECT COALESCE(sum(r.qty*l.unit_cost),0) FROM rma r INDEXED BY rma_open JOIN lot l ON l.id=r.lot WHERE r.entity=?1 AND r.state IN ('requested','received') AND r.state='received' AND l.ownership<>'consignment')
      +(SELECT COALESCE(sum(CASE WHEN m.reason='return' THEN -m.qty ELSE m.qty END*l.unit_cost),0) FROM movement m NOT INDEXED JOIN lot l ON l.id=m.lot WHERE m.seq>=?2 AND m.entity=?1 AND m.reason IN ('return','return restock','return dispose','return supplier') AND l.ownership<>'consignment' AND EXISTS(SELECT 1 FROM rma WHERE id=m.ref)) n`, c.entity, from)])
  const all = rows.map((r): Row => ({ ...r, value: r.units * r.unit_cost })).sort((a, b) => b.value - a.value || (a.id + a.location < b.id + b.location ? -1 : 1)), own = all.filter(r => r.ownership !== 'consignment'), theirs = all.filter(r => r.ownership === 'consignment'), value = add(own, 'value')
  const places = [...new Set(own.map(r => r.location as string))].map((id): Row => { const mine = own.filter(r => r.location === id); return { id, name: mine[0]!.place, units: add(mine, 'units'), value: add(mine, 'value') } }).sort((a, b) => b.value - a.value || (a.id < b.id ? -1 : 1))
  return { ...head, units: add(own, 'units'), value, waiting: open!.n, books: books!.n, off: value - open!.n - books!.n, theirs: { units: add(theirs, 'units'), value: add(theirs, 'value') }, places, lots: all.slice(0, SHOWN), more: all.length > SHOWN }
}
