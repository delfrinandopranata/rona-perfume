// Goods sent between stores and warehouses: how long each way takes, how many units were missing on arrival, and what is still on the road.
import { DAY, ground } from './core.ts'
import type { Row } from './core.ts'
import type { Ctx, Role } from './bus.ts'

export const roadRoles: Role[] = ['warehouse', 'manager', 'buyer', 'finance', 'owner']
const costRoles: Role[] = ['buyer', 'finance', 'owner'], SPANS = [30, 90, 365], ENOUGH = 3, SHOWN = 100
const add = (rows: Row[], k: string) => rows.reduce((a, r) => a + r[k], 0)
/** The middle one, so that one forgotten shipment does not change what is usual. */
const middle = (n: number[]) => { const x = [...n].sort((a, b) => a - b), h = x.length >> 1; return x.length ? x.length % 2 ? x[h]! : Math.round((x[h - 1]! + x[h]!) / 2) : null }
/** Lines that left one place for another at the same moment are one shipment. One that was called back never travelled and is left out. */
export async function onTheRoad(c: Ctx, p: Record<string, string>) {
  const days = SPANS.includes(+(p.days ?? 90)) ? +(p.days ?? 90) : 90, since = c.now - days * DAY, own = c.places(...roadRoles), cost = c.has(...costRoles)
  const from = `FROM movement m INDEXED BY movement_sent CROSS JOIN transfer t ON t.id=m.ref AND t.entity=m.entity`, mine = "m.entity=?1 AND m.to_bucket='transit' AND m.at>?2 AND (?3 IS NULL OR t.from_loc IN (SELECT value FROM json_each(?3)) OR t.to_loc IN (SELECT value FROM json_each(?3)))"
  const args = [c.entity, since, own === null ? null : JSON.stringify(own)]
  const [trips, short, places] = await Promise.all([
    c.db.all(`SELECT f,g,at,count(*) lines,sum(sent) units,sum(sent-COALESCE(received,sent)) short,sum(CASE WHEN back IS NULL THEN sent ELSE 0 END) waiting,max(back) back FROM (
        SELECT t.from_loc f,t.to_loc g,m.at,t.sent,t.received,(SELECT max(r.at) FROM movement r INDEXED BY movement_ref WHERE r.entity=m.entity AND r.ref=t.id AND r.from_bucket='transit') back
        ${from} WHERE ${mine} AND NOT EXISTS(SELECT 1 FROM movement r INDEXED BY movement_ref WHERE r.entity=m.entity AND r.ref=t.id AND r.reason='transfer cancelled')) GROUP BY f,g,at ORDER BY at DESC`, ...args),
    c.db.all(`SELECT t.id,t.lot,l.code lot_code,l.ownership,l.unit_cost,k.kind,k.volume_ul,z.name,${ground('z')},t.from_loc f,t.to_loc g,m.at,t.sent,t.sent-t.received short ${from} JOIN lot l ON l.id=t.lot JOIN sku k ON k.id=l.sku JOIN scent z ON z.id=k.scent WHERE ${mine} AND t.state='exception' ORDER BY m.at DESC,t.id LIMIT ${SHOWN + 1}`, ...args),
    c.db.all('SELECT id,name FROM location WHERE entity=?', c.entity)])
  const name = (id: string) => places.find(l => l.id === id)?.name ?? id, way = (r: Row) => ({ from: name(r.f), to: name(r.g) })
  const ways = [...new Set(trips.map(r => r.f + '|' + r.g))].map((id): Row => {
    const all = trips.filter(r => r.f + '|' + r.g === id), came = all.filter(r => !r.waiting), took = came.map(r => r.back - r.at), units = add(all, 'units') - add(all, 'waiting')
    return { id, ...way(all[0]!), trips: all.length, units: add(all, 'units'), short: add(all, 'short'), share: units > 0 ? Math.round(add(all, 'short') * 10000 / units) : null, usual: middle(took), longest: took.length ? Math.max(...took) : null, came: came.length }
  }).sort((a, b) => b.short - a.short || b.units - a.units || (a.id < b.id ? -1 : 1))
  const open = trips.filter(r => r.waiting).map((r): Row => { const w = ways.find(x => x.id === r.f + '|' + r.g)!, so = c.now - r.at; return { id: w.id + r.at, ...way(r), at: r.at, units: r.waiting, so, late: w.came >= ENOUGH && so > Math.max(w.usual * 1.5, w.usual + DAY) } }).sort((a, b) => Number(b.late) - Number(a.late) || a.at - b.at)
  return {
    currency: c.actor.currency, days, trips: trips.length, units: add(trips, 'units'), short: add(trips, 'short'), usual: middle(trips.filter(r => !r.waiting).map(r => r.back - r.at)), ways, open: open.slice(0, SHOWN), open_more: Math.max(0, open.length - SHOWN),
    missing: short.slice(0, SHOWN).map(({ f, g, unit_cost, ownership, ...r }): Row => ({ ...r, ...way({ f, g }), ...(cost ? { value: ownership === 'consignment' ? null : unit_cost * r.short } : {}) })), more: short.length > SHOWN
  }
}
