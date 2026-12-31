// What went back to suppliers in the last twelve months, and the note that travels with it.
import { DAY, localDay, need } from './core.ts'
import type { Row } from './core.ts'
import type { Ctx, Role } from './bus.ts'
import { CAME } from './store-views.ts'
import { identity } from './order-paper.ts'

export const backRoles: Role[] = ['buyer', 'finance', 'manager', 'warehouse', 'owner']
const costRoles: Role[] = ['buyer', 'finance', 'owner'], SHOWN = 200
/** Every move back to a supplier that this person may see. A lot can name its supplier by the record or by the brand, so both lead to one name. */
async function moves(c: Ctx, since: number) {
  const p = c.places(...backRoles), only = JSON.stringify(p ?? [])
  return c.db.all(`SELECT m.seq,m.qty,m.at,m.reason,m.ref<>m.lot customer,m.to_loc location,n.name place,n.tz,l.id lot,l.code lot_code,l.expiry,l.ownership,l.unit_cost,l.supplier,l.sku,k.code,k.kind,k.volume_ul,z.name,o.number po,
      COALESCE((SELECT id FROM doc d WHERE d.id=l.supplier AND d.entity=l.entity),(SELECT id FROM doc d WHERE d.entity=l.entity AND d.kind='supplier' AND d.subject=l.supplier ORDER BY d.state='approved' DESC,d.updated DESC LIMIT 1),l.supplier) whose
    FROM location n CROSS JOIN stock s INDEXED BY stock_place ON s.entity=n.entity AND s.location=n.id AND s.bucket='supplier_return' AND s.qty>0 CROSS JOIN movement m INDEXED BY movement_lot ON m.entity=s.entity AND m.lot=s.lot AND m.to_loc=n.id AND m.to_bucket='supplier_return' AND m.at>?2
    JOIN lot l ON l.id=s.lot JOIN sku k ON k.id=l.sku JOIN scent z ON z.id=k.scent LEFT JOIN po o ON o.id=l.po WHERE n.entity=?1 AND (?3 IS NULL OR n.id IN (SELECT value FROM json_each(?4))) ORDER BY m.at DESC,m.seq DESC`, c.entity, since, p === null ? null : 1, only)
}
const namesOf = async (c: Ctx, ids: string[]) => new Map((await c.db.all("SELECT id,json_extract(data,'$.legal_name') name FROM doc WHERE entity=?1 AND id IN (SELECT value FROM json_each(?2)) UNION ALL SELECT id,name FROM house WHERE entity=?1 AND id IN (SELECT value FROM json_each(?2))", c.entity, JSON.stringify([...new Set(ids)]))).map(r => [r.id as string, r.name as string]))
const add = (rows: Row[], f: (r: Row) => number) => rows.reduce((a, r) => a + f(r), 0), worth = (r: Row) => r.ownership === 'consignment' ? 0 : r.unit_cost * r.qty

export async function sentBack(c: Ctx) {
  const since = c.now - 365 * DAY, all = await moves(c, since), cost = c.has(...costRoles), whole = c.places(...backRoles) === null, names = await namesOf(c, all.map(r => r.whose))
  // How much of what a supplier sent went back is counted on the same lots, and only for people who see every place.
  const lots = whole && all.length ? await c.db.all(`SELECT l.supplier,sum(${CAME}) came FROM lot l INDEXED BY lot_recent WHERE l.entity=? AND l.received_at>? AND l.supplier IN (SELECT value FROM json_each(?)) GROUP BY 1`, c.entity, since, JSON.stringify([...new Set(all.map(r => r.supplier))])) : []
  const fresh = lots.length ? new Set((await c.db.all('SELECT id FROM lot WHERE entity=? AND received_at>? AND id IN (SELECT value FROM json_each(?))', c.entity, since, JSON.stringify([...new Set(all.map(r => r.lot))]))).map(l => l.id)) : new Set()
  const suppliers = [...new Set(all.map(r => r.whose as string))].map((id): Row => {
    const mine = all.filter(r => r.whose === id), keys = new Set(mine.map(r => r.supplier)), came = add(lots.filter(l => keys.has(l.supplier)), l => l.came), back = add(mine.filter(r => fresh.has(r.lot)), r => r.qty)
    return { id, name: names.get(id) ?? null, units: add(mine, r => r.qty), times: new Set(mine.map(r => r.location + localDay(r.tz, r.at))).size, customer: add(mine.filter(r => r.customer), r => r.qty), share: came > 0 ? Math.round(back * 10000 / came) : null, ...(cost ? { value: add(mine, worth) } : {}) }
  }).sort((a, b) => b.units - a.units || (a.id < b.id ? -1 : 1))
  const trips = new Map<string, Row>(); for (const r of all) {
    const day = localDay(r.tz, r.at), key = [r.whose, r.location, day].join('|'), x = trips.get(key) ?? { id: key, supplier: r.whose, name: names.get(r.whose) ?? null, location: r.location, place: r.place, day, units: 0, products: new Set<string>(), why: new Set<string>() }
    x.units += r.qty; x.products.add(r.sku); if (!r.customer) x.why.add(r.reason); trips.set(key, x)
  }
  const list = [...trips.values()].map((x): Row => ({ ...x, products: x.products.size, why: [...x.why].slice(0, 3) }))
  return { currency: c.actor.currency, units: add(all, r => r.qty), ...(cost ? { value: add(all, worth) } : {}), suppliers, items: list.slice(0, SHOWN), ...(list.length > SHOWN ? { more: list.length - SHOWN } : {}) }
}
/** One day's goods for one supplier from one place. It says nothing about cost. */
export async function backNote(c: Ctx, p: Record<string, string>) {
  need(/^\d{4}-\d\d-\d\d$/.test(p.day ?? ''), 'INPUT', 400, { field: 'day' }); const from = Date.parse(p.day!) - DAY, rows = (await moves(c, from)).filter(r => r.whose === p.supplier && r.location === p.location && localDay(r.tz, r.at) === p.day)
  need(rows.length, 'NOT_FOUND', 404); const [us, names, place] = await Promise.all([identity(c), namesOf(c, [p.supplier!]), c.db.one('SELECT l.name,a.street,a.phone FROM location l LEFT JOIN store_place a ON a.entity=l.entity AND a.location=l.id WHERE l.id=? AND l.entity=?', p.location, c.entity)])
  const lines = new Map<string, Row>(); for (const r of rows) { const x = lines.get(r.lot) ?? { id: r.lot, name: r.name, kind: r.kind, volume_ul: r.volume_ul, code: r.code, lot: r.lot_code, expiry: r.expiry, po: r.po, qty: 0, why: [] as string[] }; x.qty += r.qty; const why = r.customer ? '' : r.reason; if (!x.why.includes(why)) x.why.push(why); lines.set(r.lot, x) }
  const items = [...lines.values()].sort((a, b) => a.name < b.name ? -1 : a.name > b.name ? 1 : a.id < b.id ? -1 : 1); return { day: p.day, supplier: names.get(p.supplier!) ?? null, from: us, place, units: add(items, r => r.qty), items }
}
