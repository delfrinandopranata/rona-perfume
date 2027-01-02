// What is known to start, end or arrive in the next weeks, day by day. The start page names what is due now; this page lets a team plan.
// A person reads only what the screens behind the entries show them already, and no entry carries more than a name, an amount and a day.
import { DAY, dayIn, need } from './core.ts'
import type { Row } from './core.ts'
import type { Ctx, Role } from './bus.ts'
import { awaited } from './store-views.ts'
import { outOfRange } from './sku-left.ts'

/** The days that records of a kind name. Only approved ones count, because the others may still change. */
const papers: Record<string, [field: string, what: string][]> = {
  promotion: [['starts', 'starts'], ['expires', 'ends']], campaign: [['starts', 'starts'], ['expires', 'ends']], creator: [['starts', 'starts'], ['expires', 'ends']], article: [['embargo', 'out'], ['expires', 'ends']],
  season: [['cutoff', 'cutoff'], ['promise', 'promise'], ['event_day', 'event']], tax: [['starts', 'starts']],
  ...Object.fromEntries(['dossier.ID', 'dossier.MY', 'claim', 'media', 'supplier', 'consignment', 'lane', 'contract', 'refill', 'digital_value', 'trade_account', 'trade_quote'].map(k => [k, [['expires', 'ends']]]))
}
const nameOf = (kind: string, d: Row): string | string[] | undefined => kind === 'article' ? [d.title_id, d.title_ms, d.title_en] : kind === 'lane' ? `${d.carrier}, ${d.service}` : ({ campaign: d.audience, creator: d.creator, season: d.event, tax: d.label, supplier: d.legal_name, trade_account: d.legal_name, contract: d.provider } as Row)[kind]
const priced: Role[] = ['finance', 'owner', 'manager', 'marketing', 'buyer', 'channels'], shelved: Role[] = ['warehouse', 'manager', 'buyer', 'safety', 'owner'], supplied: Role[] = ['warehouse', 'manager', 'buyer']
/** Who opens the page with the sales holds. */
const holding: Role[] = ['owner', 'safety', 'manager', 'channels', 'marketing', 'buyer', 'admin', 'finance']
/** The most entries of one sort. More than this in a few weeks is a list for the page behind it. */
const MOST = 300
export interface Reads { may: (c: Ctx, kind: string) => boolean; /** Records of a store, for the roles that work there. */ placed: (c: Ctx, kind: string) => { sql: string; arg: string }; about: string }

export async function ahead(c: Ctx, p: Record<string, string>, { may, placed, about }: Reads) {
  const days = p.days ? Number(p.days) : 28; need([28, 56, 84].includes(days), 'INPUT', 400, { field: 'days' })
  const day = (at: number) => dayIn(c.actor.market, at), from = day(c.now), to = new Date(Date.parse(from) + days * DAY).toISOString().slice(0, 10), within = (d?: string | null) => !!d && d >= from && d <= to
  // A day of the market begins up to eight hours before the same day in UTC, so moments are read a day wider and then compared as days.
  const t0 = c.now - DAY, t1 = c.now + (days + 1) * DAY, none = Promise.resolve([] as Row[]), at = (roles: Role[]) => { const s = c.places(...roles); return s === null ? null : JSON.stringify(s) }
  const mine = Object.keys(papers).filter(k => may(c, k)), near = mine.filter(k => placed(c, k).arg !== ''), wide = mine.filter(k => !near.includes(k)), fields = JSON.stringify([...new Set(Object.values(papers).flat().map(f => f[0]))])
  const dated = (kinds: string[], f = { sql: "?=''", arg: '' }) => c.db.all(`SELECT id,kind,subject,data,${about} about,CASE WHEN kind='trade_quote' THEN (SELECT json_extract(x.data,'$.legal_name') FROM doc x WHERE x.id=json_extract(doc.data,'$.account') AND x.entity=doc.entity) END buyer FROM doc INDEXED BY doc_kind WHERE entity=? AND kind IN (SELECT value FROM json_each(?)) AND state='approved' AND EXISTS(SELECT 1 FROM json_each(?) f WHERE json_extract(doc.data,'$.'||f.value) BETWEEN ? AND ?) AND NOT ${outOfRange()} AND (${f.sql}) ORDER BY COALESCE(expires,0),id LIMIT ${MOST + 1}`, c.entity, JSON.stringify(kinds), fields, from, to, f.arg)
  const [docs, prices, orders, lots, back, bills, holds] = await Promise.all([
    Promise.all([dated(wide), ...near.map(k => dated([k], placed(c, k)))]).then(x => x.flat()),
    c.has(...priced) ? c.db.all(`SELECT r.sku,r.location,r.channel,r.amount,r.starts,r.ends,s.name,k.kind,k.volume_ul FROM price r JOIN sku k ON k.id=r.sku AND k.state='active' JOIN scent s ON s.id=k.scent WHERE r.entity=?1 AND r.state='approved' AND ((r.starts>?2 AND r.starts<?4) OR (r.ends>?2 AND r.ends>?3 AND r.ends<?4)) ORDER BY s.name,k.volume_ul,r.id LIMIT 2000`, c.entity, c.now, t0, t1) : none,
    c.has(...supplied) ? c.db.all(`SELECT p.id,p.number,l.received,l.schedule,(SELECT json_extract(d.data,'$.legal_name') FROM doc d WHERE d.id=p.supplier) supplier FROM po p JOIN po_line l ON l.po=p.id WHERE p.entity=? AND p.state='open' AND l.received<l.ordered AND l.schedule<>'[]' ORDER BY p.number LIMIT 2000`, c.entity) : none,
    // No till, shop or carrier takes a lot in its last 30 days, so that is the day its units leave the shelf.
    c.has(...shelved) ? c.db.all(`SELECT l.id,l.code,l.expiry,s.name,k.kind,k.volume_ul,sum(x.qty) units FROM lot l JOIN stock x ON x.entity=l.entity AND x.lot=l.id AND x.bucket='available' AND x.qty>0 JOIN sku k ON k.id=l.sku JOIN scent s ON s.id=k.scent WHERE l.entity=?1 AND l.state='released' AND l.expiry BETWEEN ?2 AND ?3 AND k.kind IN ('bottle','partner','vial','kit') AND (?4 IS NULL OR x.location IN (SELECT value FROM json_each(?4))) GROUP BY l.id ORDER BY l.expiry,l.id LIMIT ${MOST + 1}`, c.entity, t0 + 30 * DAY, t1 + 30 * DAY, at(shelved)) : none,
    c.has(...supplied) ? c.db.all(`SELECT l.id,l.code,l.return_by,s.name,k.kind,k.volume_ul,sum(x.qty) units FROM lot l INDEXED BY lot_return JOIN stock x ON x.entity=l.entity AND x.lot=l.id AND x.bucket IN ('available','quarantine','damaged') AND x.qty>0 JOIN sku k ON k.id=l.sku JOIN scent s ON s.id=k.scent WHERE l.entity=?1 AND l.return_by BETWEEN ?2 AND ?3 AND l.state<>'recalled' AND (?4 IS NULL OR x.location IN (SELECT value FROM json_each(?4))) GROUP BY l.id ORDER BY l.return_by,l.id LIMIT ${MOST + 1}`, c.entity, c.now, t1, at(supplied)) : none,
    c.wide('finance') ? c.db.all(`SELECT b.id,b.number,b.amount,b.due,(SELECT json_extract(d.data,'$.legal_name') FROM doc d WHERE d.id=b.supplier) supplier FROM supplier_invoice b WHERE b.entity=? AND b.paid IS NULL AND b.amount>0 AND b.due BETWEEN ? AND ? ORDER BY b.due,b.number LIMIT ${MOST + 1}`, c.entity, from, to) : none,
    // The last word on each hold counts. A review day is kept as its midnight in UTC.
    c.has(...holding) ? c.db.all(`SELECT w.seq id,w.scope,w.channel,w.review_at,CASE w.scope WHEN 'sku' THEN s.name WHEN 'house' THEN (SELECT h.name FROM house h WHERE h.id=w.target) ELSE w.target END name,k.kind,k.volume_ul FROM launch_switch w INDEXED BY switch_review LEFT JOIN sku k ON w.scope='sku' AND k.id=w.target LEFT JOIN scent s ON s.id=k.scent WHERE w.entity=?1 AND w.state='held' AND w.review_at BETWEEN ?2 AND ?3 AND w.seq=(SELECT max(y.seq) FROM launch_switch y WHERE y.entity=w.entity AND y.scope=w.scope AND y.target=w.target AND y.channel=w.channel AND y.starts<=?4) ORDER BY w.review_at,w.seq LIMIT ${MOST + 1}`, c.entity, Date.parse(from), Date.parse(to), c.now) : none
  ])
  const items: Row[] = docs.slice(0, MOST).flatMap(d => { const data = JSON.parse(d.data) as Row, name = nameOf(d.kind, data) ?? d.buyer ?? d.about ?? (d.kind === 'promotion' ? d.subject || data.code : '') ?? '', off = d.kind === 'promotion' ? { type: data.type, value: data.value } : {}; return papers[d.kind].filter(([f]) => within(data[f])).map(([f, what]) => ({ day: data[f], of: 'doc', what, kind: d.kind, id: d.id, name, ...off })) })
  // A price list changes many products at once, which is one event.
  const lists = new Map<string, Row>()
  for (const r of prices) for (const [what, on] of [['starts', r.starts > c.now ? day(r.starts) : null], ['ends', r.ends ? day(r.ends - 1) : null]] as const) if (within(on)) {
    const key = [on, what, r.location, r.channel].join('|'), g = lists.get(key); if (g) g.n++; else lists.set(key, { day: on, of: 'price', what, id: r.sku, name: r.name, kind: r.kind, volume_ul: r.volume_ul, amount: r.amount, location: r.location, channel: r.channel, n: 1 })
  }
  const due = new Map<string, Row>()
  for (const l of orders) for (const x of awaited(l)) if (x.left > 0 && within(x.day)) { const key = x.day + l.id, g = due.get(key); if (g) g.units += x.left; else due.set(key, { day: x.day, of: 'po', what: 'arrives', id: l.id, name: l.number, supplier: l.supplier, units: x.left }) }
  const lot = (what: string, on: (l: Row) => number) => (l: Row): Row => ({ day: day(on(l)), of: 'lot', what, id: l.id, name: l.name, kind: l.kind, volume_ul: l.volume_ul, code: l.code, units: l.units })
  items.push(...lists.values(), ...due.values(), ...lots.slice(0, MOST).map(lot('lastsale', l => l.expiry - 30 * DAY)), ...back.slice(0, MOST).map(lot('sendback', l => l.return_by)), ...bills.slice(0, MOST).map((b): Row => ({ day: b.due, of: 'bill', what: 'pay', id: b.id, name: b.number, supplier: b.supplier, amount: b.amount })), ...holds.slice(0, MOST).map(({ review_at, ...h }): Row => ({ day: new Date(review_at).toISOString().slice(0, 10), of: 'hold', what: 'review', ...h })))
  return { from, to, currency: c.actor.currency, items: items.filter(x => within(x.day)).sort((a, b) => a.day < b.day ? -1 : a.day > b.day ? 1 : 0), ...([docs, lots, back, bills, holds].some(x => x.length > MOST) ? { more: true } : {}) }
}
