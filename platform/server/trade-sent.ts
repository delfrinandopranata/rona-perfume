// What has left for a trade customer on one quote: the goods of one day for the note that goes with them, and what still has to come.
import { localDay, need } from './core.ts'
import type { Row } from './core.ts'
import type { Ctx, Role } from './bus.ts'
import { identity } from './order-paper.ts'
import { quoteLines } from './commands/trade.ts'

export const sentRoles: Role[] = ['manager', 'warehouse', 'buyer', 'finance', 'owner']
const add = (rows: Row[], k: string) => rows.reduce((a, r) => a + r[k], 0)
/** Made to be handed over, so it holds no price, no cost, no proof and no recipient's address. */
export async function tradeSent(c: Ctx, p: Record<string, string>) {
  const doc = await c.db.must('DOC', "SELECT id,rev,state,data FROM doc WHERE id=? AND entity=? AND kind='trade_quote'", p.id, c.entity), d = JSON.parse(doc.data) as Row; c.at(d.location, ...sentRoles); need(['accepted', 'closed'].includes(doc.state), 'TRANSITION')
  const lines = quoteLines(d), [us, buyer, place, parcels] = await Promise.all([identity(c), c.db.must('TRADE_ACCOUNT', "SELECT json_extract(data,'$.legal_name') name FROM doc WHERE id=? AND entity=? AND kind='trade_account'", d.account, c.entity),
    c.db.must('LOCATION', 'SELECT l.name,l.tz,a.street,a.phone FROM location l LEFT JOIN store_place a ON a.entity=l.entity AND a.location=l.id WHERE l.id=? AND l.entity=?', d.location, c.entity),
    c.db.all("SELECT p.id,p.sku,p.qty,p.back,p.lot,l.code,l.expiry,(SELECT m.at FROM movement m INDEXED BY movement_ref WHERE m.entity=p.entity AND m.ref=p.id AND m.to_bucket='sold' LIMIT 1) at FROM trade_parcel p JOIN lot l ON l.id=p.lot WHERE p.quote=? AND p.entity=? AND p.state IN ('sent','purged') AND p.problem<>'RELEASED'", doc.id, c.entity)])
  const skus = new Map((await c.db.all('SELECT k.id,k.code,k.kind,k.volume_ul,s.name FROM json_each(?2) v CROSS JOIN sku k ON k.id=v.value JOIN scent s ON s.id=k.scent WHERE k.entity=?1', c.entity, JSON.stringify(lines.map(l => l.sku)))).map(({ id, ...k }) => [id as string, k])), gone = parcels.map((x): Row => ({ ...x, day: x.at ? localDay(place.tz, x.at) : '' }))
  const days = [...new Set(gone.map(x => x.day as string))].filter(Boolean).sort().reverse().map(day => { const mine = gone.filter(x => x.day === day); return { day, units: add(mine, 'qty'), parcels: mine.length } }), day = p.day || days[0]?.day || null; need(!p.day || days.some(x => x.day === p.day), 'NOT_FOUND', 404)
  const lots = new Map<string, Row>(); for (const x of gone) if (x.day === day) { const r = lots.get(x.lot) ?? { id: x.lot, ...skus.get(x.sku), lot: x.code, expiry: x.expiry, qty: 0, parcels: 0 }; r.qty += x.qty; r.parcels++; lots.set(x.lot, r) }
  // The day of a parcel stands in the stock moves. Once those are in the archive, the units still count and only the day is gone.
  const old = add(gone.filter(x => !x.day), 'qty')
  // What came back is sent again when the quote still runs. Of one that is closed nothing more is to come.
  const progress = lines.map((l): Row => { const mine = gone.filter(x => x.sku === l.sku), sent = add(mine, 'qty'), back = add(mine, 'back'); return { id: l.sku, ...skus.get(l.sku), qty: l.qty, sent, back, left: doc.state === 'closed' ? 0 : Math.max(0, l.qty - sent + back) } })
  return { ref: `${String(doc.id).slice(-8).toUpperCase()}-${doc.rev}`, state: doc.state, buyer: buyer.name, from: { ...us, place: place.name, street: place.street, line: place.phone ?? us.phone }, days, day, ...(old ? { old } : {}), units: add([...lots.values()], 'qty'), parcels: add([...lots.values()], 'parcels'), items: [...lots.values()].sort((a, b) => a.name < b.name ? -1 : a.name > b.name ? 1 : a.lot < b.lot ? -1 : 1), progress }
}
