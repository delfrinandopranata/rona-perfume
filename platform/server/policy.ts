// One release rule for every sales path. The same SQL decides the catalogue, quotes and the final write.
import { Db, DAY, Fail, bp, need } from './core.ts'
import type { Row, Stmt } from './core.ts'

/** A set holds what is in it, so it stops with a vial of its newest recipe that is on hold. */
const partHeld = (entity: string, kit: string, channel: string) => `EXISTS(SELECT 1 FROM held_scope s CROSS JOIN recipe r CROSS JOIN sku p ON p.id=r.component CROSS JOIN scent q ON q.id=p.scent WHERE s.entity=${entity} AND s.channel IN ('*',${channel}) AND r.entity=${entity} AND r.kit=${kit} AND r.edition=(SELECT max(edition) FROM recipe WHERE entity=${entity} AND kit=${kit}) AND ((s.scope='sku' AND s.target=p.id) OR (s.scope='house' AND s.target=q.house)))`
/** Params: sku, entity, channel, market, now */
export const RELEASED = `EXISTS(SELECT 1 FROM sku k JOIN scent c ON c.id=k.scent JOIN house h ON h.id=c.house JOIN entity e ON e.id=k.entity
 WHERE k.id=?1 AND k.entity=?2 AND e.market=?4 AND e.state='active' AND k.state='active' AND k.kind IN ('bottle','partner','vial','kit') AND c.state='published'
 AND NOT EXISTS(SELECT 1 FROM held_scope s WHERE s.entity=k.entity AND s.channel IN ('*',?3) AND ((s.scope='sku' AND s.target=k.id) OR (s.scope='house' AND s.target=h.id) OR (s.scope='channel' AND s.target=?3) OR (s.scope='capability' AND s.target='sales')))
 AND (k.kind<>'kit' OR NOT ${partHeld('k.entity', 'k.id', '?3')})
 AND EXISTS(SELECT 1 FROM doc d WHERE d.entity=k.entity AND d.subject=k.id AND d.kind='dossier.'||?4 AND d.state='approved' AND d.expires>?5)
 AND (h.kind='own' OR EXISTS(SELECT 1 FROM doc d WHERE d.entity=k.entity AND d.subject=h.id AND d.kind='supplier' AND d.state='approved' AND d.expires>?5
  AND EXISTS(SELECT 1 FROM json_each(d.data,'$.markets') WHERE value=?4) AND EXISTS(SELECT 1 FROM json_each(d.data,'$.channels') WHERE value IN ('*',?3)))))`
/** Free units of one product in one place, read from that product's lots. `free_stock` answers the same for whole companies. */
export const freeUnits = (entity: string, location: string, sku: string) => `(SELECT sum(s.qty) FROM lot l CROSS JOIN stock s ON s.entity=l.entity AND s.lot=l.id AND s.location=${location} AND s.bucket='available' WHERE l.entity=${entity} AND l.sku=${sku} AND l.state='released' AND (l.expiry IS NULL OR l.expiry>unixepoch()*1000+2592000000))`
export const releasedGuard = (db: Db, sku: string, entity: string, channel: string, market: string, now: number): Stmt => db.guard('NOT_RELEASED', RELEASED, sku, entity, channel, market, now)
export async function released(db: Db, sku: string, entity: string, channel: string, market: string, now: number) {
  return !!(await db.one(`SELECT ${RELEASED} ok`, sku, entity, channel, market, now))!.ok
}
/** Which of many products may be sold, in one read. */
export const releasedOf = async (db: Db, skus: string[], entity: string, channel: string, market: string, now: number) => new Set((await db.all(`SELECT k0.id FROM json_each(?1) v CROSS JOIN sku k0 ON k0.id=v.value WHERE ${RELEASED.replaceAll('?1', 'k0.id')}`, JSON.stringify(skus), entity, channel, market, now)).map(r => r.id as string))
/** Plain reasons for staff. Customers only ever see "not available". */
export async function releaseReasons(db: Db, sku: string, entity: string, channel: string, market: string, now: number) {
  const k = await db.must('SKU', 'SELECT k.*,c.state cs,c.house,h.kind hk FROM sku k JOIN scent c ON c.id=k.scent JOIN house h ON h.id=c.house WHERE k.id=? AND k.entity=?', sku, entity)
  // An older paper that was replaced says nothing about a product that may be sold.
  if (await released(db, sku, entity, channel, market, now)) return []
  const newest = ' ORDER BY (state=\'approved\' AND expires>?) DESC,state=\'retired\',updated DESC LIMIT 1'
  const out: string[] = []
  if (!['bottle', 'partner', 'vial', 'kit'].includes(k.kind)) out.push('KIND_NOT_SELLABLE')
  if (k.state !== 'active') out.push('SKU_RETIRED')
  if (k.cs !== 'published') out.push('SCENT_NOT_PUBLISHED')
  for (const h of await db.all('SELECT scope,target FROM held_scope WHERE entity=? AND channel IN (\'*\',?)', entity, channel)) if (h.target === sku || h.target === k.house || (h.scope === 'channel' && h.target === channel) || (h.scope === 'capability' && h.target === 'sales')) out.push('HELD_' + h.scope.toUpperCase())
  if (k.kind === 'kit' && (await db.one(`SELECT ${partHeld('?1', '?2', '?3')} held`, entity, sku, channel))!.held) out.push('HELD_PART')
  const d = await db.one("SELECT state,expires FROM doc WHERE entity=? AND subject=? AND kind=?" + newest, entity, sku, 'dossier.' + market, now)
  if (!d) out.push('DOSSIER_MISSING'); else if (d.state !== 'approved') out.push('DOSSIER_' + d.state.toUpperCase()); else if (d.expires <= now) out.push('DOSSIER_EXPIRED')
  if (k.hk === 'partner') {
    const p = await db.one("SELECT state,expires,data FROM doc WHERE entity=? AND subject=? AND kind='supplier'" + newest, entity, k.house, now), j = p && JSON.parse(p.data)
    if (!p || p.state !== 'approved' || p.expires <= now) out.push('SUPPLIER_RIGHTS')
    else if (!j.markets.includes(market)) out.push('SUPPLIER_TERRITORY')
    else if (!j.channels.includes('*') && !j.channels.includes(channel)) out.push('SUPPLIER_CHANNEL')
  }
  return out
}

export function choosePrice(rows: Row[], sku: string, location: string, channel: string, now: number) {
  const score = (p: Row) => (p.location === location ? 2 : 0) + (p.channel === channel ? 1 : 0)
  return rows.filter(p => p.sku === sku && p.state === 'approved' && p.starts <= now && (!p.ends || p.ends > now) && ['*', location].includes(p.location) && ['*', channel].includes(p.channel))
    .sort((a, b) => score(b) - score(a) || b.starts - a.starts || (a.id < b.id ? 1 : -1))[0] ?? null
}
/** Where each price stands: sold at now, waiting for its first day, or over because it ended or a later one for the same place and channel took its turn. Newest start first. */
export function stages(rows: Row[], now: number) { const seen = new Set<string>(); return rows.map((r): Row => { if (r.state !== 'approved') return r; const key = r.location + '|' + r.channel, on = r.starts <= now && (r.ends === null || r.ends > now), stage = r.starts > now ? 'later' : on && !seen.has(key) ? 'now' : 'over'; if (on) seen.add(key); return { ...r, stage } }) }
export const pricesFor = (db: Db, entity: string, skus: string[]) => db.all("SELECT * FROM price WHERE entity=?1 AND state='approved' AND sku IN (SELECT value FROM json_each(?2))", entity, JSON.stringify(skus))

export interface Line { sku: string; qty: number }
export interface QuoteIn { entity: string; market: string; currency: string; location: string; channel: string; lines: Line[]; benefit?: Row | null; promo?: string; fee?: number; counterDiscount?: number; now: number; day: string }
export interface QuoteLine { sku: string; code: string; name: string; qty: number; unit: number; gross: number; discount: number; credit: number; net: number; tax: number; price: string; parts: { id: string; amount: number; funded_by: string }[]; taxRule: string; own: boolean; kind: string }

/** Split an integer over weights so the parts add up exactly. */
export function spread(total: number, weights: number[]) {
  const sum = weights.reduce((a, b) => a + b, 0)
  if (!sum) return weights.map(() => 0)
  const out = weights.map(w => Math.floor(total * w / sum)); let left = total - out.reduce((a, b) => a + b, 0)
  const order = weights.map((w, i) => ({ i, r: (total * w) % sum })).sort((a, b) => b.r - a.r || a.i - b.i)
  for (const o of order) { if (!left) break; out[o.i]++; left-- }
  return out
}
export function applyPromotions(lines: { sku: string; gross: number }[], promos: Row[], channel: string, day: string, code = '') {
  const left = new Map(lines.map(l => [l.sku, l.gross])), parts = new Map<string, { id: string; amount: number; funded_by: string }[]>(lines.map(l => [l.sku, []]))
  const basket = lines.reduce((a, l) => a + l.gross, 0)
  let used = 0, exclusive = false
  for (const p of [...promos].sort((a, b) => a.data.priority - b.data.priority || (a.id < b.id ? -1 : 1))) {
    const d = p.data
    if (exclusive || (used && !d.stackable) || d.starts > day || d.expires < day || basket < d.min_basket || (d.code && d.code.toUpperCase() !== code.trim().toUpperCase()) || !(d.channels.includes('*') || d.channels.includes(channel))) continue
    const eligible = [...left.keys()].sort().filter(k => (!d.skus.length || d.skus.includes(k)) && !d.exclude.includes(k) && left.get(k)! > 0)
    if (!eligible.length) continue
    const room = eligible.map(k => left.get(k)!)
    const cut = d.type === 'percent' ? room.map(x => Math.min(x, bp(x, Math.min(d.value, 10000)))) : spread(Math.min(d.value, room.reduce((a, b) => a + b, 0)), room)
    eligible.forEach((k, i) => { if (cut[i]) { left.set(k, left.get(k)! - cut[i]); parts.get(k)!.push({ id: p.id, amount: cut[i], funded_by: d.funded_by }) } })
    used++; if (!d.stackable) exclusive = true
  }
  return { left, parts }
}
/** A typed code that changes nothing must be said, not swallowed. */
export async function promoCounts(db: Db, entity: string, code: string, lines: QuoteLine[]) {
  const mine = (await db.all("SELECT id FROM doc WHERE entity=? AND kind='promotion' AND state='approved' AND upper(json_extract(data,'$.code'))=?", entity, code.trim().toUpperCase())).map(x => x.id)
  need(lines.some(l => l.parts.some(p => mine.includes(p.id))), 'PROMO')
}
export async function priceQuote(db: Db, q: QuoteIn) {
  need(q.lines.length && q.lines.length <= 30 && new Set(q.lines.map(l => l.sku)).size === q.lines.length, 'BASKET', 400)
  const ids = q.lines.map(l => l.sku), js = JSON.stringify(ids)
  const [skus, prices, taxes, promos] = await Promise.all([
    db.all('SELECT k.*,c.name,h.kind hk FROM sku k JOIN scent c ON c.id=k.scent JOIN house h ON h.id=c.house WHERE k.entity=?1 AND k.id IN (SELECT value FROM json_each(?2))', q.entity, js),
    pricesFor(db, q.entity, ids),
    db.all("SELECT id,state,subject,data,rev FROM doc WHERE entity=? AND kind='tax' AND state NOT IN ('retired','rejected') ORDER BY updated DESC", q.entity),
    db.all("SELECT id,data FROM doc WHERE entity=? AND kind='promotion' AND state='approved'", q.entity)])
  const base = [...q.lines].sort((a, b) => a.sku < b.sku ? -1 : 1).map(l => {
    const k = skus.find(x => x.id === l.sku); need(k, 'ITEM', 404)
    need(Number.isInteger(l.qty) && l.qty > 0 && l.qty <= 500, 'QUANTITY', 400)
    const p = choosePrice(prices, l.sku, q.location, q.channel, q.now); need(p, 'NO_PRICE', 409, { sku: l.sku })
    const gross = p.amount * l.qty; need(Number.isSafeInteger(gross), 'MONEY')
    return { sku: l.sku, code: k.code, name: k.name, qty: l.qty, unit: p.amount as number, gross, price: p.id as string, own: k.hk === 'own', kind: k.kind as string, tax_class: k.tax_class as string }
  })
  const { left, parts } = applyPromotions(base, promos.map(p => ({ id: p.id, data: JSON.parse(p.data) })), q.channel, q.day, q.promo)
  if (q.counterDiscount) {
    const room = base.map(l => left.get(l.sku)!); need(q.counterDiscount <= room.reduce((a, b) => a + b, 0), 'DISCOUNT')
    spread(q.counterDiscount, room).forEach((x, i) => { if (x) { left.set(base[i].sku, room[i] - x); parts.get(base[i].sku)!.push({ id: 'counter', amount: x, funded_by: 'seller' }) } })
  }
  const credit = new Map<string, number>()
  if (q.benefit) {
    const target = base.filter(l => (l.own || !q.benefit!.own_only) && (l.kind === 'bottle' || (!q.benefit!.own_only && l.kind === 'partner'))).sort((a, b) => left.get(b.sku)! - left.get(a.sku)! || (a.sku < b.sku ? -1 : 1))[0]
    need(target, 'CREDIT_NOT_ELIGIBLE')
    const v = Math.min(q.benefit.value, left.get(target.sku)!); credit.set(target.sku, v); left.set(target.sku, left.get(target.sku)! - v)
  }
  const lines: QuoteLine[] = base.map(l => {
    const mine = taxes.map(t => ({ ...t, d: JSON.parse(t.data) }) as Row).filter(t => t.d.tax_class === l.tax_class && t.d.starts <= q.day)
    const rule = mine.filter(t => t.state === 'approved').sort((a, b) => a.d.starts < b.d.starts ? 1 : a.d.starts > b.d.starts ? -1 : 0)[0]
    if (!rule || mine.some(t => t.state !== 'approved')) throw new Fail('TAX_REVIEW', 409, { sku: l.sku })
    const paid = left.get(l.sku)!, rate = rule.d.rate_bp
    const tax = rule.d.inclusive ? paid - Math.floor((paid * 10000 + (10000 + rate) / 2) / (10000 + rate)) : bp(paid, rate)
    const { tax_class, ...rest } = l
    return { ...rest, discount: l.gross - paid - (credit.get(l.sku) ?? 0), credit: credit.get(l.sku) ?? 0, net: rule.d.inclusive ? paid : paid + tax, tax, parts: parts.get(l.sku)!, taxRule: `${rule.id}@${rule.rev}:${rate}:${rule.d.inclusive ? 'inclusive' : 'exclusive'}` }
  })
  const fee = q.fee ?? 0
  return { lines, fee, tax: lines.reduce((a, l) => a + l.tax, 0), total: lines.reduce((a, l) => a + l.net, 0) + fee, currency: q.currency }
}
/** The quote stays honest only while its price rows and tax rules are still the ones in force. */
export function quoteGuards(db: Db, entity: string, location: string, channel: string, lines: QuoteLine[], now: number): Stmt[] {
  return lines.flatMap(l => [
    db.guard('PRICE_CHANGED', `EXISTS(SELECT 1 FROM price p WHERE p.id=?1 AND p.state='approved' AND (p.ends IS NULL OR p.ends>?2) AND NOT EXISTS(SELECT 1 FROM price n WHERE n.entity=?3 AND n.sku=p.sku AND n.state='approved' AND n.id<>p.id AND n.starts<=?2 AND (n.ends IS NULL OR n.ends>?2) AND n.location IN ('*',?4) AND n.channel IN ('*',?5)
      AND ((n.location<>'*')*2+(n.channel<>'*')>(p.location<>'*')*2+(p.channel<>'*') OR ((n.location<>'*')*2+(n.channel<>'*')=(p.location<>'*')*2+(p.channel<>'*') AND (n.starts>p.starts OR (n.starts=p.starts AND n.id>p.id))))))`, l.price, now, entity, location, channel),
    db.guard('TAX_REVIEW', "EXISTS(SELECT 1 FROM doc WHERE id=? AND rev=? AND state='approved')", l.taxRule.split('@')[0], Number(l.taxRule.split('@')[1].split(':')[0]))
  ])
}

/** Earliest suitable life date first, then oldest receipt. Units inside the 30-day buffer are skipped. */
/** `own` leaves out goods that still belong to a supplier. */
export async function lotPicker(db: Db, entity: string, skus: string[], location: string, now: number, own = false) {
  const rows = await db.all("SELECT l.sku,s.lot,s.qty FROM lot l CROSS JOIN stock s ON s.entity=l.entity AND s.lot=l.id WHERE l.entity=?1 AND s.location=?2 AND s.bucket='available' AND s.qty>0 AND l.sku IN (SELECT value FROM json_each(?3)) AND l.state='released' AND (l.expiry IS NULL OR l.expiry>?4) AND (?5=0 OR l.ownership='own') ORDER BY l.expiry IS NULL,l.expiry,l.received_at,l.id", entity, location, JSON.stringify([...new Set(skus)]), now + 30 * DAY, own ? 1 : 0)
  /** Units handed out once are not offered again, so two lines may ask for the same SKU. */
  return (sku: string, qty: number) => {
    const picks: { lot: string; qty: number }[] = []; let left = qty
    for (const r of rows) { if (!left) break; if (r.sku !== sku || !r.qty) continue; const n = Math.min(left, r.qty); picks.push({ lot: r.lot, qty: n }); r.qty -= n; left -= n }
    return { picks, short: left }
  }
}
export const pickLots = async (db: Db, entity: string, sku: string, location: string, qty: number, now: number, own = false) => (await lotPicker(db, entity, [sku], location, now, own))(sku, qty)
