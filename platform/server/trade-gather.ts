// What to take from the shelf for the trade parcels that are ready to leave one place, all quotes together.
import { DAY, need } from './core.ts'
import type { Row } from './core.ts'
import type { Ctx, Role } from './bus.ts'

export const gatherRoles: Role[] = ['warehouse', 'manager', 'buyer', 'finance', 'owner']
const SOON = 3 * DAY
const add = (rows: Row[], k: string) => rows.reduce((a, r) => a + r[k], 0)
const sum = <T,>(rows: Row[], k: string, make: (mine: Row[]) => T) => [...new Set(rows.map(r => r[k] as string))].map(id => make(rows.filter(r => r[k] === id)))
/** A parcel counts as ready by the same rules that let it be sent: a kept address and a released lot that has not run out. */
export async function tradeGather(c: Ctx, p: Record<string, string>) {
  const own = c.places(...gatherRoles), rows = await c.db.all(`SELECT location,quote,lot,ready,sum(qty) qty,count(*) parcels,min(CASE WHEN ready THEN purge_at END) until FROM (
      SELECT p.location,p.quote,p.lot,p.qty,p.purge_at,(p.state='reserved' AND p.recipient_enc IS NOT NULL AND p.purge_at>?2 AND l.state='released' AND (l.expiry IS NULL OR l.expiry>?2)) IS TRUE ready
      FROM trade_parcel p INDEXED BY trade_parcel_open LEFT JOIN lot l ON l.id=p.lot WHERE p.entity=?1 AND p.state IN ('held','reserved') AND (?3 IS NULL OR p.location IN (SELECT value FROM json_each(?3)))) GROUP BY 1,2,3,4`, c.entity, c.now, own === null ? null : JSON.stringify(own))
  const ids = (k: string) => JSON.stringify([...new Set(rows.map(r => r[k]).filter(Boolean))]), [places, quotes, lots] = await Promise.all([
    c.db.all('SELECT id,name FROM location WHERE entity=? AND id IN (SELECT value FROM json_each(?))', c.entity, ids('location')),
    c.db.all("SELECT q.id,q.rev,json_extract(a.data,'$.legal_name') buyer FROM json_each(?2) v CROSS JOIN doc q ON q.id=v.value JOIN doc a ON a.id=json_extract(q.data,'$.account') WHERE q.entity=?1", c.entity, ids('quote')),
    c.db.all('SELECT l.id,l.code lot,l.expiry,k.code,k.kind,k.volume_ul,s.name FROM json_each(?2) v CROSS JOIN lot l ON l.id=v.value JOIN sku k ON k.id=l.sku JOIN scent s ON s.id=k.scent WHERE l.entity=?1', c.entity, ids('lot'))])
  const list = sum(rows, 'location', (mine): Row => { const ready = mine.filter(r => r.ready); return { id: mine[0]!.location, name: places.find(l => l.id === mine[0]!.location)?.name ?? '', units: add(ready, 'qty'), parcels: add(ready, 'parcels') } }).sort((a, b) => b.units - a.units || (a.name < b.name ? -1 : 1))
  const place = p.place || list[0]?.id || null; need(!p.place || list.some(l => l.id === p.place), 'NOT_FOUND', 404)
  const here = rows.filter(r => r.location === place), ready = here.filter(r => r.ready), named = (id: string) => { const q = quotes.find(x => x.id === id); return { quote: id, buyer: q?.buyer ?? '', ref: `${id.slice(-8).toUpperCase()}-${q?.rev ?? 1}` } }, byBuyer = (a: Row, b: Row) => a.buyer < b.buyer ? -1 : a.buyer > b.buyer ? 1 : a.ref < b.ref ? -1 : 1
  return {
    places: list, place, units: add(ready, 'qty'), parcels: add(ready, 'parcels'), stuck: add(here.filter(r => !r.ready), 'parcels'),
    lots: sum(ready, 'lot', (mine): Row => ({ ...lots.find(l => l.id === mine[0]!.lot)!, qty: add(mine, 'qty'), parcels: add(mine, 'parcels'), for: mine.map(r => ({ ...named(r.quote), qty: r.qty })).sort(byBuyer) })).sort((a, b) => a.name < b.name ? -1 : a.name > b.name ? 1 : a.code < b.code ? -1 : a.code > b.code ? 1 : a.lot < b.lot ? -1 : 1),
    quotes: sum(here, 'quote', (mine): Row => { const go = mine.filter(r => r.ready), until = go.length ? Math.min(...go.map(r => r.until)) : null; return { ...named(mine[0]!.quote), units: add(go, 'qty'), parcels: add(go, 'parcels'), stuck: add(mine.filter(r => !r.ready), 'parcels'), until, soon: until !== null && until - c.now < SOON } }).sort((a, b) => (a.until ?? Infinity) - (b.until ?? Infinity) || byBuyer(a, b))
  }
}
