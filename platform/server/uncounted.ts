// Which goods nobody has counted for a while, and how exact the counts of each place were.
// Goods that a place got for the first time within the chosen days were counted when they came in, so they are not late yet.
import { DAY, ground } from './core.ts'
import type { Row } from './core.ts'
import type { Ctx } from './bus.ts'

const CAP = 200
/** Only units for sale are counted, so held and recalled lots are left out, as on the count sheet. */
export async function uncounted(c: Ctx, p: Record<string, string>, f: { sql: string; args: unknown[] }) {
  const days = [30, 60, 90].includes(+(p.days ?? 60)) ? +(p.days ?? 60) : 60, since = c.now - days * DAY
  const [lots, counts] = await Promise.all([
    c.db.all(`SELECT n.id place,n.name store,l.id lot,l.code,k.volume_ul,k.kind,z.name,${ground('z')},
      (SELECT max(x.at) FROM stock_count x WHERE x.entity=n.entity AND x.location=n.id AND x.lot=l.id AND x.state<>'rejected') counted,
      COALESCE((SELECT min(m.at) FROM movement m INDEXED BY movement_lot WHERE m.entity=n.entity AND m.lot=l.id AND m.to_loc=n.id),l.received_at) came
      FROM location n CROSS JOIN stock s INDEXED BY stock_place ON s.entity=n.entity AND s.location=n.id AND s.bucket='available' JOIN lot l ON l.id=s.lot JOIN sku k ON k.id=l.sku JOIN scent z ON z.id=k.scent
      WHERE n.entity=? AND n.state='active' AND s.qty>0 AND l.state='released' AND ${f.sql}`, c.entity, ...f.args),
    c.db.all(`SELECT n.id place,count(*) n,sum(x.counted=x.book) exact,sum(CASE WHEN x.counted<x.book THEN x.book-x.counted ELSE 0 END) short,sum(CASE WHEN x.counted>x.book THEN x.counted-x.book ELSE 0 END) over FROM stock_count x JOIN location n ON n.id=x.location WHERE x.entity=? AND x.state='posted' AND x.at>? AND ${f.sql} GROUP BY 1`, c.entity, since, ...f.args)])
  const done = (l: Row) => l.counted > since, late = lots.filter(l => !done(l) && l.came <= since).sort((a, b) => (a.counted ?? 0) - (b.counted ?? 0) || a.came - b.came || (a.name < b.name ? -1 : a.name > b.name ? 1 : a.lot < b.lot ? -1 : 1))
  const places = [...new Map(lots.map(l => [l.place, l.store]))].map(([id, name]): Row => { const mine = lots.filter(l => l.place === id), x = counts.find(k => k.place === id); return { id, name, lots: mine.length, done: mine.filter(done).length, late: late.filter(l => l.place === id).length, counts: x?.n ?? 0, exact: x?.exact ?? 0, short: x?.short ?? 0, over: x?.over ?? 0 } })
  return { days, late: late.length, items: late.slice(0, CAP).map(({ place, ...l }): Row => ({ id: `${place}:${l.lot}`, place, ...l })), places: places.sort((a, b) => b.late - a.late || (a.name < b.name ? -1 : 1)) }
}
