// Customer-facing reads and commands. Nothing here trusts a client amount or reveals why an item is hidden.
import { DAY, Db, Fail, canonical, dayIn, id, int, list, localDay, mac, need, newId, obj, oneOf, opt, plainContact, s, seal, sha, bool, translate, unseal } from './core.ts'
import type { Env, Row } from './core.ts'
import { takeWords } from './retention.ts'
import { canEnd, canWrite, contactFree, questionId, talkOf } from './writeback.ts'
import { Ctx } from './bus.ts'
import { currentMode, selling } from './usage.ts'
import { choosePrice, freeUnits, priceQuote, pricesFor, promoCounts, RELEASED } from './policy.ts'
import { REWARD_LIFE, closeOrder, creditCode, placeOrder, reward } from './books.ts'
import { pickupCode } from './commands/sales.ts'
import { fillable, offThen, receives, shutThen } from './today.ts'
import { hoursOf, openOn } from './commands/hours.ts'
import { comes, coming } from './coming.ts'
import { sentOf } from './sent.ts'
import { delayOf } from './delay.ts'
import { throttle } from './auth.ts'
import { claimProblem, replyId, corrections, promises, wears, betters, dayParts } from './kinds.ts'

const market = oneOf('ID', 'MY')
/** The company whose web shop serves a country, or served it before it was closed. Orders already placed still belong to it. */
const company = (db: Db, m: string) => db.must('MARKET', "SELECT e.*,s.value open FROM entity e JOIN setting s ON s.entity=e.id AND s.key='storefront' WHERE e.market=? AND e.state='active' ORDER BY s.value DESC,e.id LIMIT 1", m)
/** What a visitor gets while the web shop is closed: nothing to buy, but order, gift and visit pages keep working. Null when it is open. */
export async function closed(env: Env, m: string, now: number) {
  const e = await company(new Db(env.DB), market(m, 'market')); if (e.open === '1') return null
  return { market: e.market, currency: e.currency, seller: '', synthetic: env.PROFILE !== 'live', checkout: false, closed: true, at: now, stores: [], lanes: [], items: [] }
}
export async function seller(db: Db, m: string) { return db.must('MARKET', "SELECT e.* FROM entity e JOIN setting s ON s.entity=e.id AND s.key='storefront' AND s.value='1' WHERE e.market=? AND e.state='active' ORDER BY e.id LIMIT 1", m) }
const systemCtx = (env: Env, e: Row, now: number) => new Ctx(env, { staff: 'public', person: 'customer', name: '', entity: e.id, market: e.market, currency: e.currency, grants: [], session: '', stepUp: 0, lang: 2 }, now)
const allReleased = 'SELECT k0.id FROM sku k0 WHERE k0.entity=?2 AND ?1=0 AND ' + RELEASED.replaceAll('?1', 'k0.id')

// Units the website may sell: free stock less what is set aside for other channels and the safety margin.
const setAside = (location: string, sku: string) => `COALESCE((SELECT sum(exposure) FROM allocation a WHERE a.entity=?1 AND a.location=${location} AND a.sku=${sku} AND a.slice<>'web'),0)`
const margin = "COALESCE((SELECT CAST(value AS INTEGER) FROM setting WHERE entity=?1 AND key='safety_units'),0)"

/** What the website may sell of every product in every open store. Grouped by product only, in index order, because sorting thousands of rows counts as reading them again. With `only`, just those products are read. */
async function shelves(db: Db, entity: string, only?: string[]) {
  const js = JSON.stringify(only ?? [])
  const [stock, aside, margin] = await Promise.all([
    db.all(`SELECT l.sku,min(l.expiry) expiry,json_group_array(json_array(s.location,s.qty)) rows FROM ${only ? 'json_each(?2) v CROSS JOIN lot l ON l.sku=v.value' : 'lot l'} CROSS JOIN stock s ON s.entity=l.entity AND s.lot=l.id AND s.bucket='available' AND s.location IN (SELECT id FROM location WHERE entity=?1 AND kind='store' AND state='active')
      WHERE l.entity=?1 AND l.state='released' AND (l.expiry IS NULL OR l.expiry>unixepoch()*1000+2592000000) GROUP BY l.sku`, entity, ...(only ? [js] : [])),
    db.all("SELECT sku,location,sum(exposure) n FROM allocation WHERE entity=? AND slice<>'web'" + (only ? ' AND sku IN (SELECT value FROM json_each(?))' : '') + ' GROUP BY sku,location', entity, ...(only ? [js] : [])),
    db.one("SELECT CAST(value AS INTEGER) n FROM setting WHERE entity=? AND key='safety_units'", entity)])
  const kept = new Map(aside.map(x => [x.sku + x.location, x.n as number]))
  const units = stock.flatMap(x => { const sum = new Map<string, number>(); for (const [at, n] of JSON.parse(x.rows) as [string, number][]) sum.set(at, (sum.get(at) ?? 0) + n); return [...sum].map(([location, n]): Row => ({ sku: x.sku, location, qty: n - (kept.get(x.sku + location) ?? 0) - (margin?.n ?? 0) })) })
  // Bottles leave the shop 30 days before their date.
  return { units, ends: stock.flatMap(x => x.expiry ? [x.expiry - 30 * DAY] : []) }
}
/** Rows by one of their columns. Looking each product up in whole lists takes longer than the free plan allows once there are several hundred. */
const by = (rows: Row[], key: string) => { const out = new Map<string, Row[]>(); for (const r of rows) { const at = out.get(r[key]); if (at) at.push(r); else out.set(r[key], [r]) } return (k: string) => out.get(k) ?? [] }
const levels = (units: Row[]) => units.map(x => ({ store: x.location, level: x.qty <= 0 ? 'none' : x.qty <= 2 ? 'low' : 'ready' }))
/** Accepted ways to send a parcel, each with the largest bottle and the most units it takes. */
const outward = async (db: Db, entity: string, now: number) => (await db.all("SELECT id,data FROM doc WHERE entity=? AND kind='lane' AND state='approved' AND expires>? AND json_extract(data,'$.direction')='outward' ORDER BY id", entity, now)).map(x => ({ id: x.id, ...JSON.parse(x.data) })).filter(l => l.accepted)
const laneCard = (l: Row) => ({ id: l.id, carrier: l.carrier, service: l.service, fee: l.fee, days: l.promise_days })
/** How a kept product list was made: read in full at `full`, right until `until` apart from stock, and with every stock movement up to `seq`. `at` is the time of the list it belongs to. */
export interface Built { at: number; full: number; until: number; seq: number; /** Tax stops the whole range, so nothing can be ordered. */ paused?: boolean }
/** One hour, or less when a price, an approval, a batch date or a planned stop takes effect sooner. */
const FULL = 3600000, MOVES = 1000
export async function catalogue(env: Env, m: string, now: number) { return (await build(env, m, now)).page }
/** The list with fresh stock for the products that moved since, or null when it has to be read in full. Any command that changes something else withdraws the list. */
export async function restock(env: Env, entity: string, body: string, was: Built, now: number): Promise<{ page: Row; built: Built } | null> {
  if (now < was.full || now >= was.until) return null
  const db = new Db(env.DB), moved = await db.all('SELECT m.seq,m.entity,l.sku FROM movement m CROSS JOIN lot l ON l.id=m.lot WHERE m.seq>? ORDER BY m.seq LIMIT ?', was.seq, MOVES); if (moved.length === MOVES) return null
  // Marketplace stock is set aside without a movement. The minute before covers a change that was being written.
  const aside = await db.all("SELECT DISTINCT sku FROM allocation WHERE entity=? AND updated>=?", entity, was.at - 60000), skus = [...new Set([...moved.filter(x => x.entity === entity), ...aside].map(x => x.sku as string))]
  const page = JSON.parse(body) as Row, seq = moved.at(-1)?.seq ?? was.seq; page.at = now; let until = was.until
  if (skus.length) { const { units, ends } = await shelves(db, entity, skus); until = Math.min(until, ...ends); const has = new Set(skus), here = by(units, 'sku'); for (const x of page.items) if (has.has(x.id)) x.stock = levels(here(x.id)) }
  return { page, built: { ...was, at: now, until, seq } }
}
export async function build(env: Env, m: string, now: number) {
  const db = new Db(env.DB), e = await seller(db, market(m, 'market')), seq = (await db.one('SELECT max(seq) n FROM movement'))!.n as number ?? 0
  const ok = (await db.all(allReleased, 0, e.id, 'web', e.market, now)).map(x => x.id as string), js = JSON.stringify(ok)
  const [items, prices, { units, ends }, stores, copy, media, claims, lanes, planned, seasons, taxes, rated, open] = await Promise.all([
    db.all("SELECT k.id,k.code,k.kind,k.volume_ul,k.edition,k.tax_class,k.scent,c.name,c.slug,c.family,c.concentration,c.intensity,c.brightness,c.warmth,c.perfumer,c.occasion,h.name house,h.kind hk FROM sku k JOIN scent c ON c.id=k.scent JOIN house h ON h.id=c.house WHERE k.id IN (SELECT value FROM json_each(?)) ORDER BY h.kind,c.name,k.volume_ul", js),
    pricesFor(db, e.id, ok),
    shelves(db, e.id),
    db.all("SELECT l.id,l.name,l.tz,p.street,p.near,p.phone FROM location l LEFT JOIN store_place p ON p.entity=l.entity AND p.location=l.id WHERE l.entity=? AND l.kind='store' AND l.state='active' ORDER BY l.name", e.id),
    db.all('SELECT t.* FROM scent_copy t WHERE t.scent IN (SELECT scent FROM sku WHERE id IN (SELECT value FROM json_each(?)))', js),
    db.all("SELECT subject,data FROM doc WHERE entity=?1 AND kind='media' AND state='approved' AND expires>?2 AND EXISTS(SELECT 1 FROM json_each(data,'$.markets') WHERE value=?3) AND EXISTS(SELECT 1 FROM json_each(data,'$.channels') WHERE value IN ('*','web')) ORDER BY updated DESC", e.id, now, e.market),
    db.all("SELECT subject,data FROM doc WHERE entity=?1 AND kind='claim' AND state='approved' AND expires>?2 AND EXISTS(SELECT 1 FROM json_each(data,'$.markets') WHERE value=?3)", e.id, now, e.market),
    outward(db, e.id, now),
    db.one("SELECT (SELECT min(expires) FROM doc WHERE entity=?1 AND kind IN ('dossier.'||?2,'supplier','media','claim','lane') AND state='approved' AND expires>?3) doc,(SELECT min(starts) FROM launch_switch WHERE entity=?1 AND starts>?3) stop", e.id, e.market, now),
    db.all("SELECT id,data FROM doc WHERE entity=? AND kind='season' AND state='approved' AND json_extract(data,'$.promise')>=? ORDER BY json_extract(data,'$.cutoff'),id LIMIT 10", e.id, dayIn(e.market, now)),
    db.all("SELECT json_extract(data,'$.tax_class') k,json_extract(data,'$.starts') starts,state FROM doc WHERE entity=? AND kind='tax' AND state NOT IN ('retired','rejected')", e.id),
    // The index already holds them by perfume. Approving a review withdraws the kept list, so its rating shows at once.
    db.all("SELECT subject,count(*) n,avg(json_extract(data,'$.rating')) average FROM doc INDEXED BY doc_kind WHERE entity=? AND kind='review' AND state='approved' GROUP BY subject", e.id),
    db.all('SELECT location,day,begins,until FROM open_hours WHERE entity=?', e.id)])
  // A class sells by an approved rule, and stops while a rule that has started waits: the same as in a quote.
  const today = dayIn(e.market, now), begun = taxes.filter(x => x.starts <= today), waits = new Set(begun.filter(x => x.state !== 'approved').map(x => x.k)), taxed = new Set(begun.filter(x => !waits.has(x.k)).map(x => x.k)), turns = taxes.filter(x => x.starts > today).map(x => Date.parse(`${x.starts}T00:00:00+0${e.market === 'ID' ? 7 : 8}:00`))
  const until = Math.min(now + FULL, ...[...prices.flatMap(x => [x.starts, x.ends]), planned!.doc, planned!.stop, ...ends, ...turns].filter(x => x > now)), built: Built = { at: now, full: now, until, seq }
  const priced = by(prices, 'sku'), shelf = by(units, 'sku'), pictures = by(media, 'subject'), texts = by(copy, 'scent'), claimed = by(claims, 'subject'), ratings = new Map(rated.map(x => [x.subject, { average: Math.round(x.average * 10) / 10, n: x.n }]))
  const ready = items.flatMap(k => {
    const p = choosePrice(priced(k.id), k.id, '*', 'web', now); if (!p) return []
    const pic = pictures(k.scent)[0], text = texts(k.scent).toSorted((a, b) => a.lang - b.lang)
    if (text.length !== 3) return []
    return [{
      id: k.id, code: k.code, kind: k.kind, ml: k.volume_ul / 1000, edition: k.edition, name: k.name, slug: k.slug, family: k.family, concentration: k.concentration, intensity: k.intensity, brightness: k.brightness, warmth: k.warmth, perfumer: k.perfumer, occasion: k.occasion, house: k.house, own: k.hk === 'own',
      price: p.amount, stock: levels(shelf(k.id)), ...(ratings.has(k.scent) ? { rated: ratings.get(k.scent) } : {}),
      copy: text.map(x => ({ opening: x.opening, heart: x.heart, drydown: x.drydown, story: x.story, warning: x.warning, synonyms: x.synonyms })), claims: claimed(k.scent).map(x => { const j = JSON.parse(x.data); return [j.text_id, j.text_ms, j.text_en] }),
      media: pic ? (({ path, alt_id, alt_ms, alt_en }) => ({ path, alt: [alt_id, alt_ms, alt_en] }))(JSON.parse(pic.data)) : null
    }]
  // One product without a rule leaves the shop, or it would hold up a whole bag at checkout. When nothing is left, the shop stays as it is and ordering is paused.
  }), free = new Set(items.filter(k => taxed.has(k.tax_class)).map(k => k.id)), some = ready.filter(x => free.has(x.id)), paused = ready.length > 0 && !some.length, shown = paused ? ready : some, listed = new Set(shown.map(x => x.id)); if (paused) built.paused = true
  // What a customer may know of a gift season. Its picture, packing capacity and fallback stay with staff, and so does a plan for a product that is not sold yet.
  const gifts = seasons.map(x => JSON.parse(x.data) as Row).filter(j => (!j.sku || listed.has(j.sku)) && !claimProblem(j.event)).map(j => ({ event: j.event, sku: j.sku ?? null, cutoff: j.cutoff, promise: j.promise, notes: promises(j).map(x => claimProblem(x) ? '' : x) }))
  return { built, entity: e.id as string, page: {
    market: e.market, currency: e.currency, seller: e.name, synthetic: env.PROFILE !== 'live', checkout: !paused && !['PRESERVE', 'BLOCK'].includes(await currentMode(env, now, e.id)), at: now, stores: stores.map(({ street, near, phone, ...l }): Row => { const x: Row = street ? { ...l, place: { street, near, phone } } : l, today = localDay(x.tz, now), h = hoursOf(open.filter(o => o.location === x.id), today), soon = localDay(x.tz, now + 28 * DAY); return h ? { ...x, hours: { week: h.week, days: h.days.filter(d => d.day <= soon) } } : x }),
    // Checkout shows these before the first price. The quote decides what the bag may really use.
    lanes: lanes.map(l => ({ ...laneCard(l), max_ml: l.max_ml, max_units: l.max_units })),
    items: shown, seasons: gifts
  } }
}
export async function journal(env: Env, m: string, now: number) {
  const db = new Db(env.DB), e = await seller(db, market(m, 'market')), today = dayIn(e.market, now)
  // A piece approved ahead of its first public day is dated by that day, not by the day it was approved.
  const out = `max(updated,CAST(strftime('%s',json_extract(data,'$.embargo')) AS INTEGER)*1000-${e.market === 'ID' ? 7 : 8}*3600000)`
  return { items: (await db.all(`SELECT id,rev,${out} updated,data FROM doc WHERE entity=?1 AND kind='article' AND state='approved' AND expires>?2 AND json_extract(data,'$.embargo')<=?3 AND EXISTS(SELECT 1 FROM json_each(data,'$.markets') WHERE value=?4) ORDER BY ${out} DESC LIMIT 30`, e.id, now, today, e.market)).map(x => { const j = JSON.parse(x.data), fixed = corrections(j); return { slug: j.slug, type: j.type, title: [j.title_id, j.title_ms, j.title_en], body: [j.body_id, j.body_ms, j.body_en], corrections: fixed.every(Boolean) && !claimProblem(fixed.join(' | ')) ? fixed : null, updated: x.updated } }) }
}

const quoteIn = obj({ market, location: id, lines: list(obj({ sku: id, qty: int(1, 9) }), 20, 1), fulfil: oneOf('pickup', 'delivery'), lane: opt(id), promo: opt(s(40)), credit: opt(s(40)), sets: opt(list(list(id, 3, 3), 20, 0)) })
export async function quote(env: Env, raw: any, ip: string, now: number) {
  const i = quoteIn(raw, ''), db = new Db(env.DB); await throttle(db, 'quote:' + await mac(env, 'ip', ip), 60, 600000, now)
  const e = await seller(db, i.market); await selling(env, now, e.id); const loc = await db.must('LOCATION', "SELECT * FROM location WHERE id=? AND entity=? AND kind='store' AND state='active'", i.location, e.id), today = localDay(loc.tz, now)
  const wanted = JSON.stringify([...new Set(i.lines.map((l: Row) => l.sku))]), ok = new Set((await db.all(allReleased + ' AND k0.id IN (SELECT value FROM json_each(?6))', 0, e.id, 'web', e.market, now, wanted)).map(x => x.id)); const gone = i.lines.filter((l: Row) => !ok.has(l.sku)); need(!gone.length, 'NOT_AVAILABLE', 409, { sku: gone[0]?.sku })
  const stock = new Map((await db.all(`SELECT w.value sku,${freeUnits('?1', '?2', 'w.value')}-${setAside('?2', 'w.value')}-${margin} qty FROM json_each(?3) w`, e.id, loc.id, wanted)).map(x => [x.sku, x.qty])); for (const l of i.lines) need((stock.get(l.sku) ?? 0) >= l.qty, 'SHORT', 409, { sku: l.sku })
  // A customer's own set is three single vials packed together. Each vial keeps its own line, price and lot.
  const sets: string[][] = i.sets ?? [], spare = new Map<string, number>(i.lines.map((l: Row) => [l.sku, l.qty]))
  for (const x of sets.flat()) { spare.set(x, (spare.get(x) ?? 0) - 1); need(spare.get(x)! >= 0, 'SET', 400) }
  if (sets.length) need((await db.one("SELECT count(*) n FROM sku WHERE entity=? AND kind='vial' AND id IN (SELECT value FROM json_each(?))", e.id, JSON.stringify([...new Set(sets.flat())])))!.n === new Set(sets.flat()).size, 'SET', 400)
  let benefit: Row | null = null
  if (i.credit) { benefit = await db.one("SELECT * FROM benefit WHERE entity=? AND code_hash=? AND state='granted' AND expires>?", e.id, await sha(i.credit.toUpperCase()), now); need(benefit && benefit.currency === e.currency, 'CREDIT') }
  const vol = await db.all('SELECT id,volume_ul FROM sku WHERE id IN (SELECT value FROM json_each(?))', JSON.stringify(i.lines.map((l: Row) => l.sku))), units = i.lines.reduce((a: number, l: Row) => a + l.qty, 0), biggest = Math.max(...vol.map(v => v.volume_ul / 1000))
  const lanes = (await outward(db, e.id, now)).filter(l => biggest <= l.max_ml && units <= l.max_units)
  const hour = Number(new Intl.DateTimeFormat('en-GB', { timeZone: loc.tz, hour: '2-digit', hour12: false }).format(now)), open = i.fulfil === 'pickup' ? hoursOf(await db.all('SELECT day,begins,until FROM open_hours WHERE entity=? AND location=?', e.id, loc.id), today) : null
  // An order is collected on a day on which the store is open.
  let ahead = hour >= 17 ? 2 : 1; if (open) while (ahead < 60 && !openOn(open, localDay(loc.tz, now + ahead * DAY))) ahead++
  const promise = localDay(loc.tz, now + ahead * DAY)
  const lane = i.fulfil === 'delivery' ? lanes.find(l => l.id === i.lane) : null; need(i.fulfil === 'pickup' || lane, 'NO_DELIVERY', 409, { offer: 'pickup' })
  const q = await priceQuote(db, { entity: e.id, market: e.market, currency: e.currency, location: loc.id, channel: 'web', lines: i.lines, benefit, promo: i.promo, fee: lane?.fee ?? 0, now, day: today })
  if (i.promo) await promoCounts(db, e.id, i.promo, q.lines)
  const qid = newId('qt'), expires = now + 10 * 60000, body = { ...q, benefit: benefit?.id ?? null, lane: lane?.id ?? null, sets, promise: lane ? localDay(loc.tz, now + lane.promise_days * DAY) : promise }
  await db.batch([db.q("INSERT INTO quote(id,entity,location,channel,fulfil,body,total,expires,state,at) VALUES(?,?,?,'web',?,?,?,?,'open',?)", qid, e.id, loc.id, i.fulfil, JSON.stringify(body), q.total, expires, now)])
  return { id: qid, expires, total: q.total, tax: q.tax, fee: q.fee, currency: q.currency, promise: body.promise, options: { pickup: true, lanes: lanes.map(laneCard) }, lines: q.lines.map(l => ({ sku: l.sku, name: l.name, qty: l.qty, unit: l.unit, discount: l.discount, credit: l.credit, net: l.net })) }
}
const orderIn = obj({ quote: id, secret: s(100, 40), total: int(), name: opt(s(80), ''), contact: opt(s(120)), contact_kind: opt(oneOf('email', 'sms', 'whatsapp')), lang: oneOf(0, 1, 2), marketing: opt(bool, false), address: opt(s(400, 12)), gift: opt(obj({ wrap: bool, message: opt(s(160), ''), recipient: opt(s(80), ''), ask_address: opt(bool, false) })) })
export async function checkoutOpen(db: Db, mode: string) { need(!['PRESERVE', 'BLOCK'].includes(mode), 'CHECKOUT_PAUSED', 503); void db }
export async function submit(env: Env, raw: any, ip: string, now: number): Promise<Row> {
  const i = orderIn(raw, ''), db = new Db(env.DB); await throttle(db, 'order:' + await mac(env, 'ip', ip), 20, 600000, now)
  const lookup = await sha(i.secret), digest = await sha(canonical(i)), scope = 'public:' + i.quote
  const prior = async () => { const r = await db.one("SELECT digest,result FROM idem WHERE scope=? AND op='order' AND k=?", scope, lookup); if (r) need(r.digest === digest, 'REPLAY_CHANGED'); return r ? JSON.parse(r.result) : null }
  const before = await prior(); if (before) return { ...before, replay: true }
  const q = await db.must('QUOTE', "SELECT q.*,e.market,e.currency FROM quote q JOIN entity e ON e.id=q.entity WHERE q.id=? AND e.state='active'", i.quote)
  // A price from before the shop closed is no longer good for an order.
  const open = "EXISTS(SELECT 1 FROM setting WHERE entity=? AND key='storefront' AND value='1')"; need((await db.one(`SELECT ${open} ok`, q.entity))!.ok, 'CHECKOUT_PAUSED', 503)
  await selling(env, now, q.entity); need(q.state === 'open' && q.expires > now, 'QUOTE_EXPIRED'); need(q.total === i.total, 'PRICE_CHANGED'); need(q.fulfil !== 'delivery' || i.address || i.gift?.ask_address, 'ADDRESS', 400)
  for (let attempt = 0; ; attempt++) {
    const c = systemCtx(env, { id: q.entity, market: q.market, currency: q.currency }, now), b = JSON.parse(q.body)
    c.guard('CHECKOUT_PAUSED', open, q.entity); c.guard('QUOTE_EXPIRED', "EXISTS(SELECT 1 FROM quote WHERE id=? AND state='open')", q.id); c.add("UPDATE quote SET state='used' WHERE id=?", q.id)
    let customer: string | null = null
    if (i.contact) {
      need(i.contact_kind, 'CONTACT', 400); const norm = plainContact(i.contact_kind, i.contact)
      // Every checkout makes its own profile. A matching number is never enough to join someone else's history.
      customer = newId('cu'); c.add('INSERT INTO customer(id,entity,name,contact_hash,contact_enc,contact_kind,token_hash,lang,at) VALUES(?,?,?,?,?,?,?,?,?)', customer, q.entity, i.name, await mac(env, 'contact', q.entity + norm), await seal(env, 'contact', i.contact), i.contact_kind, lookup, i.lang, now)
      if (i.marketing) c.add("INSERT INTO consent(entity,customer,purpose,channel,state,policy,lang,at) VALUES(?,?,'marketing',?,'granted','2026-12',?,?)", q.entity, customer, i.contact_kind, i.lang, now)
    }
    if (q.fulfil === 'pickup') c.guard('PICKUP_FULL', "(SELECT count(*) FROM orders WHERE entity=?1 AND state='open' AND fulfil='pickup' AND location=?2)<(SELECT pickup_capacity FROM location WHERE id=?2)", q.entity, q.location)
    else c.guard('NO_DELIVERY', "EXISTS(SELECT 1 FROM doc WHERE id=? AND kind='lane' AND state='approved' AND expires>?)", b.lane, now)
    const benefit = b.benefit ? { id: b.benefit } : null, gift = { ...(i.gift ?? {}), ask_address: q.fulfil === 'delivery' && !i.address, ...(b.sets?.length ? { sets: b.sets } : {}), lane: b.lane, promise: b.promise, name: i.name ? await seal(env, 'contact', i.name) : null, address: i.address ? await seal(env, 'address', i.address) : null }
    try {
      const p = await placeOrder(c, { channel: 'web', origin: 'web', location: q.location, fulfil: q.fulfil, lines: b.lines, total: q.total, tax: b.tax, fee: b.fee, pay: 'unpaid', expires: now + DAY, slice: 'web', benefit, customer, lookup, gift })
      if (q.total === 0) c.add("UPDATE orders SET pay='paid' WHERE id=?", p.id)
      const result = { id: p.id, expires: now + DAY }
      c.add("INSERT INTO idem(scope,op,k,digest,result,at) VALUES(?,'order',?,?,?,?)", scope, lookup, digest, JSON.stringify(result), now); c.add("INSERT INTO audit(id,at,entity,person,op,object) VALUES(?,?,?,'customer','order.place',?)", newId('a'), now, q.entity, p.id)
      await db.batch(c.stmts); return result
    } catch (e) {
      const won = await prior(); if (won) return { ...won, replay: true }
      // Another buyer took the chosen lot between reading and writing. Try the next lot, then report the shortage.
      const f = translate(e); if (f instanceof Fail && f.code === 'STOCK' && attempt < 2) continue; throw f instanceof Fail && ['STOCK', 'ALLOCATED'].includes(f.code) ? new Fail('SHORT') : f
    }
  }
}
/** Each return with the money that went back for it, and money that went back without one, as after a cancelled order. */
function moneyBack(back: Row[], money: Row[]) {
  const paid = (rma: string | null) => money.filter(m => rma ? m.rma === rma : !back.some(r => r.id === m.rma)).map(m => ({ amount: m.amount as number, day: m.state === 'confirmed' ? m.day as string : null, at: m.at as number }))
  return { returns: back.map(r => ({ name: JSON.parse(r.snapshot).name as string, ml: r.volume_ul / 1000, qty: r.qty as number, state: r.state === 'requested' ? 'waiting' : r.state === 'refused' ? 'refused' : r.disposition === 'lost' ? 'lost' : r.parcel ? 'undelivered' : 'received', due: r.state === 'requested' ? r.due as number : null, ...(r.swap ? { swap: r.swap as string } : {}), refunds: paid(r.id) })), refunds: paid(null) }
}
/** The approved answer of the store to review `d`. */
const answer = "(SELECT json_extract(a.data,'$.text') FROM doc a WHERE a.id='ra_'||d.id AND a.entity=d.entity AND a.state='approved') answer"
// Received means collected in the store, or marked delivered by the carrier. A parcel on its way is not received.
const received = "l.fulfilled>l.returned AND EXISTS(SELECT 1 FROM hold h LEFT JOIN parcel p ON p.id=h.parcel WHERE h.line=l.id AND h.state='done' AND (h.parcel IS NULL OR json_extract(p.evidence,'$.delivered') IS NOT NULL))"
export async function lookup(env: Env, raw: any, ip: string, now: number) {
  const i = obj({ secret: s(100, 40) })(raw, ''), db = new Db(env.DB), o = await db.one('SELECT o.*,l.name store,e.name seller,e.market FROM orders o JOIN location l ON l.id=o.location JOIN entity e ON e.id=o.entity WHERE o.lookup_hash=?', await sha(i.secret))
  // Only a key that opens nothing counts. A store's Wi-Fi or a phone network gives many customers one address, and their open order pages ask every minute.
  if (!o) { await throttle(db, 'look:' + await mac(env, 'ip', ip), 60, 600000, now); throw new Fail('ORDER', 404) }
  const g = JSON.parse(o.gift ?? '{}')
  const [lines, credits, parcels, pays, back, money, spare] = await Promise.all([db.all(`SELECT l.sku,l.qty,l.cancelled,l.fulfilled,l.returned,l.net,l.unit,l.snapshot,k.volume_ul,c.slug,c.id scent,${received} received FROM order_line l JOIN sku k ON k.id=l.sku JOIN scent c ON c.id=k.scent WHERE l.order_id=? ORDER BY l.id`, o.id), db.all("SELECT * FROM benefit WHERE source_order=?", o.id), db.all('SELECT state,tracking FROM parcel WHERE order_id=?', o.id), db.all('SELECT kind,label,reference FROM merchant WHERE entity=? AND state=\'active\' AND kind<>\'cash\'', o.entity),
    // What staff wrote about a return stays with them. A refund that failed is tried again, so it is not shown.
    db.all(`SELECT r.id,r.line,r.qty,r.state,r.disposition,r.parcel,r.due,(SELECT x.number FROM orders x INDEXED BY orders_exchange WHERE x.exchange_of=r.id AND x.entity=r.entity AND x.state<>'cancelled') swap,l.snapshot,k.volume_ul FROM order_line l JOIN rma r ON r.line=l.id JOIN sku k ON k.id=l.sku WHERE l.order_id=? ORDER BY r.at,r.id`, o.id), db.all("SELECT rma,amount,state,day,at FROM refund WHERE order_id=? AND state<>'failed' ORDER BY at,id", o.id),
    // The key of the order opens the membership too, so the shop can offer what points were turned into. A profile that was joined with another shows nothing here.
    o.customer ? db.all("SELECT b.id,b.value,b.expires FROM benefit b JOIN customer k ON k.id=b.customer AND k.state='active' WHERE b.customer=? AND b.entity=? AND b.kind='reward' AND b.state='granted' AND b.expires>? ORDER BY b.expires LIMIT 5", o.customer, o.entity, now) : []])
  const asks = (await db.all(`SELECT id,state,updated at,json_extract(data,'$.topic') topic,json_extract(data,'$.note') note,COALESCE(json_extract(data,'$.answer'),'') answer,json_extract(data,'$.talk') talk FROM doc WHERE entity=? AND ${asked} ORDER BY updated DESC LIMIT 5`, o.entity, o.id)).map((x, _, all) => ({ id: x.id, state: x.state, at: x.at, back: x.state === 'open' && !reacted(x.note) && !x.talk, answer: x.answer, talk: talkOf(x), ends: canEnd(x), more: canWrite(x) && !(x.state === 'closed' && all.some(y => y.state !== 'closed')), ...wanted(x.note) }))
  const mine = await db.all(`SELECT d.subject,d.state,d.data,${answer},(SELECT updated FROM doc WHERE id='ra_'||d.id) told FROM doc d WHERE d.entity=? AND d.kind='review' AND d.id IN (SELECT value FROM json_each(?))`, o.entity, JSON.stringify(await Promise.all([...new Set(lines.map(l => l.scent as string))].map(x => reviewId(o.id, x)))))
  const own = (scent: string) => { const x = mine.find(m => m.subject === scent); if (!x) return null; const d = JSON.parse(x.data); return { state: x.state, rating: d.rating, text: d.text, wear: d.wear ?? [], ...(x.state === 'approved' && x.answer ? { answer: x.answer, answered: x.told } : {}) } }, called = (sku: string) => { const l = lines.find(x => x.sku === sku); return l ? JSON.parse(l.snapshot).name : '' }
  return { sets: ((g.sets ?? []) as string[][]).map(x => x.map(called)), gift: g.message || g.recipient || g.wrap ? { recipient: g.recipient ?? '', wrap: !!g.wrap, message: g.message ?? '' } : null, cardable: o.state === 'open' && !o.ready_at && !parcels.some(p => p.state !== 'cancelled'),
    // The sender learns that an address arrived, never what it is.
    gift_code: g.ask_address && o.state === 'open' ? await giftCode(env, o) : null, gift_address: g.ask_address ? (g.address ? 'given' : 'waiting') : null, movable: o.state === 'open' && o.fulfil === 'delivery' && !g.ask_address && !parcels.some(p => p.state !== 'cancelled'),
    number: o.number, market: o.market, seller: o.seller, store: o.store, state: o.state, pay: o.pay, fulfil: o.fulfil, total: o.total, tax: o.tax, fee: o.fee, currency: o.currency, day: o.day, expires: o.expires, promise: g.promise, delay: delayOf(o), ready: !!o.ready_at, pickup: o.fulfil === 'pickup' && o.ready_at && o.pay === 'paid' && o.state === 'open' ? await pickupCode(env, o.id) : null,
    lines: lines.map(l => ({ slug: l.slug, reviewable: !!l.received, review: own(l.scent), name: JSON.parse(l.snapshot).name, ml: l.volume_ul / 1000, qty: l.qty, cancelled: l.cancelled, fulfilled: l.fulfilled, returned: l.returned, net: l.net })), parcels, asks, ...(comes(o) ? { coming: await coming(db, o, now) } : {}), ...moneyBack(back, money), answered: await answeredAt(db, o.entity, o.customer), routes: o.pay === 'paid' ? [] : pays, sent: sentOf(o), credits: await Promise.all(credits.map(async b => ({ value: b.value, state: b.expires <= now && b.state === 'granted' ? 'expired' : b.state, expires: b.expires, code: b.state === 'granted' && b.expires > now ? await creditCode(env, b.id) : null }))),
    /** Credits made from points, which also pay for a bottle of a partner. */ spare: await Promise.all(spare.map(async b => ({ value: b.value, state: 'granted', expires: b.expires, code: await creditCode(env, b.id), any: true }))) }
}
/** Opens one delivery gift. It names the order and proves itself, so nothing extra is stored. */
const giftCode = async (env: Env, o: Row) => `${o.market}-${o.number}-${(await mac(env, 'gift', o.id)).slice(0, 12).toUpperCase()}`
async function giftOrder(env: Env, db: Db, code: string) {
  const c = code.toUpperCase().trim(), m = /^(ID|MY)-?(R)-?(\d{1,12})-?([0-9A-F]{12})$/.exec(c)
  if (!m) return db.must('ORDER', 'SELECT o.*,l.name store,e.market FROM pickup p JOIN orders o ON o.id=p.order_id JOIN location l ON l.id=o.location JOIN entity e ON e.id=o.entity WHERE p.hash=?', await sha(c))
  const e = await company(db, m[1]), o = await db.must('ORDER', 'SELECT o.*,l.name store,e.market FROM orders o JOIN location l ON l.id=o.location JOIN entity e ON e.id=o.entity WHERE o.entity=? AND o.number=?', e.id, `R-${m[3]}`)
  need(JSON.parse(o.gift ?? '{}').ask_address && (await sha(c.replaceAll('-', ''))) === await sha((await giftCode(env, o)).replaceAll('-', '')), 'ORDER', 404); return o
}
/** What a gift recipient may see: no price, tender or sender contact. They may give an address, which only the packing team can read. */
export async function giftView(env: Env, raw: any, now = Date.now()) {
  const i = obj({ code: s(40), address: opt(s(400, 12)), name: opt(s(80)) })(raw, ''), db = new Db(env.DB), o = await giftOrder(env, db, i.code), g = JSON.parse(o.gift ?? '{}')
  const parcels = await db.all("SELECT state FROM parcel WHERE order_id=? AND state<>'cancelled'", o.id), open = !!g.ask_address && o.state === 'open' && !parcels.length
  if (i.address) {
    need(open, 'ADDRESS_CLOSED'); const sealed = await seal(env, 'address', i.address), name = i.name ? await seal(env, 'contact', i.name) : null
    await db.batch([db.guard('ADDRESS_CLOSED', "EXISTS(SELECT 1 FROM orders WHERE id=?1 AND state='open') AND NOT EXISTS(SELECT 1 FROM parcel WHERE order_id=?1 AND state<>'cancelled')", o.id), db.q("UPDATE orders SET gift=json_set(gift,'$.address',?,'$.to',?) WHERE id=?", sealed, name, o.id), ...(g.address ? [db.q("UPDATE orders SET gift=json_set(gift,'$.moved',?) WHERE id=?", now, o.id)] : []), db.q("INSERT INTO audit(id,at,entity,person,op,object) VALUES(?,?,?,'recipient','gift.address',?)", newId('a'), now, o.entity, o.id)])
  }
  return { store: o.store, message: g.message ?? '', recipient: g.recipient ?? '', ready: !!o.ready_at, fulfil: o.fulfil, address: !g.ask_address ? null : i.address || g.address ? 'given' : 'waiting', open, state: parcels.some(p => p.state === 'delivered') ? 'delivered' : parcels.some(p => ['accepted', 'labelled'].includes(p.state)) ? 'sent' : o.state === 'open' || o.state === 'done' ? 'preparing' : 'closed', items: (await db.all('SELECT qty,snapshot FROM order_line WHERE order_id=?', o.id)).map(l => ({ name: JSON.parse(l.snapshot).name, qty: l.qty })) }
}
/** For the packing team, after `order.address` has recorded who asked. */
export async function deliveryAddress(env: Env, entity: string, order: string) { const o = await new Db(env.DB).must('ORDER', 'SELECT gift FROM orders WHERE id=? AND entity=?', order, entity), g = JSON.parse(o.gift ?? '{}'), name = g.to ?? g.name; return { address: g.address ? await unseal(env, 'address', g.address) : null, name: name ? await unseal(env, 'contact', name) : g.recipient ?? '' } }

const reviewId = async (order: string, scent: string) => 'rv_' + (await sha(order + '|' + scent)).slice(0, 24)
/** One review for one scent on one order, only after the goods were received. Nothing shows until a person has read it. */
export async function review(env: Env, raw: any, ip: string, now: number) {
  const i = obj({ secret: s(100, 40), slug: id, rating: opt(int(1, 5)), text: opt(s(600, 10)), wear: opt(list(oneOf(...wears), 4), []), lang: opt(oneOf(0, 1, 2), 0) })(raw, ''), db = new Db(env.DB); await throttle(db, 'review:' + await mac(env, 'ip', ip), 20, 600000, now)
  const o = await db.must('ORDER', 'SELECT id,entity FROM orders WHERE lookup_hash=?', await sha(i.secret)), x = await db.must('NOT_BOUGHT', `SELECT c.id FROM order_line l JOIN sku k ON k.id=l.sku JOIN scent c ON c.id=k.scent WHERE l.order_id=? AND c.slug=? AND ${received} LIMIT 1`, o.id, i.slug), key = await reviewId(o.id, x.id)
  if (!i.text) { await db.batch([db.q("UPDATE doc SET state='retired',live_rev=NULL,data=json_set(data,'$.text',''),updated=? WHERE id=?", now, key), db.q("UPDATE doc_rev SET data=json_set(data,'$.text','') WHERE id=?", key), db.q("UPDATE doc SET state='retired',live_rev=NULL,data=json_set(data,'$.text',''),updated=? WHERE id=?", now, replyId(key)), db.q("UPDATE doc_rev SET data=json_set(data,'$.text','') WHERE id=?", replyId(key))]); return { state: 'retired' } }
  need(i.rating, 'INPUT', 400, { field: 'rating' }); need(!/@|(?:\d[\s-]?){8,}|https?:|www\./i.test(i.text), 'REVIEW_CONTACT', 400); need(!claimProblem(i.text), 'REVIEW_CLAIM', 400)
  await db.batch([db.q("INSERT INTO doc(id,entity,kind,subject,state,rev,live_rev,data,expires,editor,reviewer,updated) VALUES(?,?,'review',?,'review',1,NULL,?,NULL,'customer',NULL,?) ON CONFLICT(id) DO UPDATE SET state='review',rev=rev+1,live_rev=NULL,data=excluded.data,reviewer=NULL,updated=excluded.updated", key, o.entity, x.id, JSON.stringify({ rating: i.rating, text: i.text, ...(i.wear.length ? { wear: wears.filter(w => i.wear.includes(w)) } : {}), lang: i.lang, order: o.id }), now),
    // The store answered other words, so its answer goes until it is written again.
    db.q("UPDATE doc SET state='retired',live_rev=NULL,updated=? WHERE id=? AND state<>'retired'", now, replyId(key))])
  return { state: 'review' }
}
const asked = "kind='care' AND json_extract(data,'$.topic')='Customer: return' AND json_extract(data,'$.order')=?"
/** A request from the shop. Its first line of history keeps when it was asked, because the request itself only keeps when it last changed. */
const askCare = (db: Db, entity: string, data: Row, now: number, id = newId('dc'), more: Row = {}) => { const body = JSON.stringify(data); return [
  db.q("INSERT INTO doc(id,entity,kind,subject,state,rev,live_rev,data,expires,editor,reviewer,updated) VALUES(?,?,'care','','open',1,NULL,?,NULL,'customer',NULL,?)", id, entity, body, now),
  db.q("INSERT INTO doc_rev(id,rev,state,data,person,note,at) VALUES(?,1,'open',?,'customer','asked',?)", id, JSON.stringify({ ...data, ...more }), now)] }
/** Somebody who has not bought anything asks about a perfume. No name, contact or order comes along, and only the key on their device leads back to the answer. */
export async function ask(env: Env, raw: any, ip: string, now: number) {
  const i = obj({ market: oneOf('ID', 'MY'), location: id, slug: id, note: s(500, 3), lang: oneOf(0, 1, 2), secret: s(100, 40) })(raw, ''), db = new Db(env.DB), key = await questionId(i.secret); await throttle(db, 'ask:' + await mac(env, 'ip', ip), 10, 600000, now)
  if (await db.one('SELECT 1 FROM doc WHERE id=?', key)) return { state: 'open', replay: true }
  const e = await company(db, i.market); await selling(env, now, e.id); contactFree(i.note)
  const at = await db.must('LOCATION', "SELECT id FROM location WHERE id=? AND entity=? AND kind='store' AND state='active'", i.location, e.id), x = await db.must('SCENT', "SELECT id,name FROM scent WHERE slug=? AND entity=? AND state='published'", i.slug, e.id)
  // The language and the perfume stand in the first line of history, because staff neither read nor change it.
  await db.batch(askCare(db, e.id, { topic: 'Customer: product', location: at.id, note: `${x.name}: ${i.note}`, due: dayIn(i.market, now + 2 * DAY) }, now, key, { lang: i.lang, scent: x.id })); return { state: 'open' }
}
/** The questions behind the keys of one device, in the same order. One that is gone is null. */
export async function answers(env: Env, raw: any, ip: string, now: number) {
  const i = obj({ secrets: list(s(100, 40), 10, 1) })(raw, ''), db = new Db(env.DB), ids = await Promise.all((i.secrets as string[]).map(questionId))
  const rows = await db.all("SELECT d.id,d.state,json_extract(d.data,'$.note') note,COALESCE(json_extract(d.data,'$.answer'),'') answer,json_extract(d.data,'$.talk') talk,(SELECT max(at) FROM doc_rev WHERE id=d.id AND note='answered') told FROM json_each(?) k CROSS JOIN doc d ON d.id=k.value", JSON.stringify(ids))
  // Only keys that open nothing count, as with orders.
  if (rows.length < ids.length) await throttle(db, 'look:' + await mac(env, 'ip', ip), 60, 600000, now)
  return { items: ids.map(k => rows.find(r => r.id === k && r.note !== '-')).map(r => r ? { state: r.state, note: r.note, answer: r.answer, talk: talkOf(r), ends: canEnd({ ...r, topic: 'Customer: product' }), more: canWrite(r), answered: r.answer ? r.told : null } : null) }
}
export async function unask(env: Env, raw: any, ip: string, now: number) {
  const i = obj({ secret: s(100, 40) })(raw, ''), db = new Db(env.DB); await throttle(db, 'ask:' + await mac(env, 'ip', ip), 10, 600000, now)
  const d = await db.one("SELECT id FROM doc WHERE id=? AND json_extract(data,'$.note')<>'-'", await questionId(i.secret)); if (d) await db.batch(takeWords(db, JSON.stringify([d.id]), now)); return { state: 'gone' }
}
/** When the store last answered this customer, so that the shop can say so once. The words stay on the page that shows them. */
const answeredAt = async (db: Db, entity: string, customer: string | null): Promise<number | null> => customer ? (await db.one("SELECT max(r.at) at FROM doc d JOIN doc_rev r ON r.id=d.id AND r.note='answered' WHERE d.entity=? AND d.kind='care' AND json_extract(d.data,'$.customer')=? AND json_extract(d.data,'$.answer')<>''", entity, customer))?.at ?? null : null
/** A buyer asks to send something back. It reaches the care inbox of the store that sold it. A person decides; no goods or money move here. */
/** What the customer would like for the goods stands in braces, ahead of their own words: the money, another product, or the name of one. */
const wanted = (note: string) => { const m = /ml\. (?:sealed|opened)\. \w+\. \{wants: ([^}]+)\}/.exec(note); return m ? { want: m[1]! } : {} }
/** A skin reaction stays with the store, also when the customer keeps the bottle. */
const reacted = (note: string) => /ml\. (sealed|opened)\. reaction(\.|$)/.test(note)
/** The customer keeps the goods after all. Only while nobody at the store has started on the request. */
export async function unaskReturn(env: Env, raw: any, ip: string, now: number) {
  const i = obj({ secret: s(100, 40) })(raw, ''), db = new Db(env.DB); await throttle(db, 'return:' + await mac(env, 'ip', ip), 20, 600000, now)
  const o = await db.must('ORDER', 'SELECT id,entity FROM orders WHERE lookup_hash=?', await sha(i.secret)), d = await db.one(`SELECT id,rev,data FROM doc WHERE entity=? AND state='open' AND ${asked}`, o.entity, o.id); need(d, 'RETURN_STARTED')
  const j = JSON.parse(d.data); need(!reacted(j.note) && !j.talk, 'RETURN_STARTED'); const data = JSON.stringify({ ...j, note: 'withdrawn. ' + j.note })
  await db.batch([db.guard('RETURN_STARTED', "EXISTS(SELECT 1 FROM doc WHERE id=? AND rev=? AND state='open')", d.id, d.rev), db.q("UPDATE doc SET state='closed',data=?,updated=? WHERE id=?", data, now, d.id), db.q("INSERT INTO doc_rev(id,rev,state,data,person,note,at) VALUES(?,?,'closed',?,'customer','taken back',?)", d.id, d.rev, data, now)])
  return { state: 'closed' }
}
export async function askReturn(env: Env, raw: any, ip: string, now: number) {
  const i = obj({ secret: s(100, 40), line: int(0, 499), qty: int(1, 500), reason: oneOf('damaged', 'wrong', 'reaction', 'mind', 'other'), seal: oneOf('sealed', 'opened'), want: opt(oneOf('money', 'other'), ''), other: opt(id, ''), note: opt(s(500), '') })(raw, ''), db = new Db(env.DB); await throttle(db, 'return:' + await mac(env, 'ip', ip), 20, 600000, now)
  const o = await db.must('ORDER', 'SELECT o.id,o.entity,o.customer,o.location,e.market FROM orders o JOIN entity e ON e.id=o.entity WHERE o.lookup_hash=?', await sha(i.secret)), l = (await db.all(`SELECT l.fulfilled-l.returned kept,l.snapshot,k.volume_ul,${received} received FROM order_line l JOIN sku k ON k.id=l.sku WHERE l.order_id=? ORDER BY l.id`, o.id))[i.line]
  need(l?.received && i.qty <= l.kept, 'RETURN_NONE'); need(!i.other || i.want === 'other', 'INPUT', 400)
  const to = i.other ? await db.must('RETURN_WANT', "SELECT c.name,k.volume_ul FROM sku k JOIN scent c ON c.id=k.scent WHERE k.id=? AND k.entity=? AND k.state='active' AND c.state='published'", i.other, o.entity) : null, want = to ? `${String(to.name).replace(/[{}]/g, '')}, ${to.volume_ul / 1000} ml` : i.want
  const note = [`${i.qty} × ${JSON.parse(l.snapshot).name}, ${l.volume_ul / 1000} ml`, i.seal, i.reason, want && `{wants: ${want}}`, i.note].filter(Boolean).join('. '), due = dayIn(o.market, now + (i.reason === 'reaction' ? 0 : 2) * DAY)
  await db.batch([db.guard('RETURN_ASKED', `NOT EXISTS(SELECT 1 FROM doc WHERE entity=? AND state<>'closed' AND ${asked})`, o.entity, o.id),
    ...askCare(db, o.entity, { topic: 'Customer: return', ...(o.customer ? { customer: o.customer } : {}), order: o.id, location: o.location, note, due }, now)])
  return { state: 'open' }
}
/** Approved common questions about one perfume, then those that belong to every perfume. Without a perfume only the latter. */
const commonOf = async (db: Db, entity: string, slug = '') => (await db.all("SELECT d.data FROM doc d INDEXED BY doc_kind WHERE d.entity=?1 AND d.kind='common' AND d.state='approved' AND (d.subject='' OR d.subject=(SELECT id FROM scent WHERE entity=?1 AND state='published' AND slug=?2)) ORDER BY d.subject='',d.updated,d.id LIMIT ?3", entity, slug, slug ? 12 : 40)).map(x => { const j = JSON.parse(x.data); return { question: [j.question_id, j.question_ms, j.question_en], answer: [j.answer_id, j.answer_ms, j.answer_en] } })
/** The common questions for the help page. */
export async function help(env: Env, m: string) { const db = new Db(env.DB), e = await seller(db, market(m, 'market')); return { items: await commonOf(db, e.id) } }
const ofScent = "FROM doc d JOIN scent c ON c.id=d.subject WHERE d.entity=? AND d.kind='review' AND d.state='approved' AND c.entity=d.entity AND c.state='published' AND c.slug=?"
/** Twenty reviews, the newest first, from a place in the list on. */
const written = async (db: Db, entity: string, slug: string, from = 0, rating = 0) => (await db.all(`SELECT d.data,d.updated,${answer} ${ofScent} AND (?3=0 OR json_extract(d.data,'$.rating')=?3) ORDER BY d.updated DESC,d.id LIMIT 20 OFFSET ?4`.replace('entity=?', 'entity=?1').replace('slug=?', 'slug=?2'), entity, slug, rating, from)).map(x => { const d = JSON.parse(x.data); return { rating: d.rating, text: d.text, ...(d.wear ? { wear: d.wear } : {}), lang: d.lang, at: x.updated, ...(x.answer ? { answer: x.answer } : {}) } })
/** Older reviews, or those with one rating. */
export async function moreReviews(env: Env, m: string, q: Row) {
  const i = obj({ slug: id, from: int(0, 2000), rating: opt(int(0, 5), 0) })({ slug: q.slug, from: Number(q.from), rating: Number(q.rating ?? 0) }, ''), db = new Db(env.DB), e = await seller(db, market(m, 'market')); return { items: await written(db, e.id, i.slug, i.from, i.rating) }
}
/** What buyers wrote about a perfume and the common questions about it. Those that belong to every perfume come last. */
export async function reviews(env: Env, m: string, slug: string) {
  const db = new Db(env.DB), e = await seller(db, market(m, 'market')), a = [e.id, id(slug, 'slug')]
  const common = await commonOf(db, e.id, a[1]!)
  const sum = (await db.one(`SELECT count(*) n,avg(json_extract(d.data,'$.rating')) average,${[1, 2, 3, 4, 5].map(n => `sum(json_extract(d.data,'$.rating')=${n}) n${n}`)},sum(json_type(d.data,'$.wear') IS NOT NULL) told,${wears.map(w => `sum(EXISTS(SELECT 1 FROM json_each(d.data,'$.wear') WHERE value='${w}')) ${w}`)} ${ofScent}`, ...a))!
  return { common, count: sum.n, average: sum.n ? Math.round(sum.average * 10) / 10 : null, /** How many gave 1, 2, 3, 4 and 5. */ spread: [1, 2, 3, 4, 5].map(n => (sum['n' + n] ?? 0) as number), /** How many buyers said when they wear it, and how many ticked each occasion. */ worn: { told: sum.told ?? 0, of: wears.map(w => [w, sum[w] ?? 0]) }, items: await written(db, e.id, a[1]!) }
}
/** Oldest points go first. Runs once a day for a seller that set `points_days`; without that setting points never expire. */
export async function expirePoints(db: Db, now: number) {
  const day = new Date(now).toISOString().slice(0, 10), out = 'sum(CASE WHEN delta<0 THEN delta ELSE 0 END)', old = 'sum(CASE WHEN delta>0 AND at<=?1 THEN delta ELSE 0 END)'
  const x = await db.one("SELECT s.entity,CAST(s.value AS INTEGER) days FROM setting s WHERE s.key='points_days' AND CAST(s.value AS INTEGER)>0 AND NOT EXISTS(SELECT 1 FROM setting d WHERE d.entity=s.entity AND d.key='points_swept' AND d.value=?) ORDER BY s.entity LIMIT 1", day); if (!x) return
  await db.batch([db.q(`INSERT INTO points(entity,customer,delta,kind,ref,at) SELECT entity,customer,-(${old}+${out}),'expired','expire:'||customer||':'||?3,?4 FROM points WHERE entity=?2 GROUP BY entity,customer HAVING ${old}+${out}>0 LIMIT 500 ON CONFLICT DO NOTHING`, now - x.days * DAY, x.entity, day, now),
    // A full round means that more may be waiting, so the day is only marked once a round had room left.
    db.q("INSERT INTO setting(entity,key,value) SELECT ?,'points_swept',? WHERE changes()<500 ON CONFLICT(entity,key) DO UPDATE SET value=excluded.value", x.entity, day)])
}
export async function cancel(env: Env, raw: any, now: number) {
  const i = obj({ secret: s(100, 40) })(raw, ''), db = new Db(env.DB), o = await db.must('ORDER', 'SELECT o.*,e.market em,e.currency ec FROM orders o JOIN entity e ON e.id=o.entity WHERE o.lookup_hash=?', await sha(i.secret))
  need(o.state === 'open' && o.pay === 'unpaid' && !sentOf(o) && !(await db.one("SELECT 1 FROM tender WHERE order_id=? AND state='review'", o.id)), 'ASK_STORE'); const c = systemCtx(env, { id: o.entity, market: o.em, currency: o.ec }, now); await closeOrder(c, o, 'cancelled', 'customer cancel'); c.add("INSERT INTO audit(id,at,entity,person,op,object) VALUES(?,?,?,'customer','order.cancel',?)", newId('a'), now, o.entity, o.id); await db.batch(c.stmts); return { state: 'cancelled' }
}
/** The customer moved or made a typing mistake. Open until the parcel is packed; a gift address belongs to whoever receives the gift. The old address is never shown. */
export async function readdress(env: Env, raw: any, ip: string, now: number) {
  const i = obj({ secret: s(100, 40), address: s(400, 12), name: opt(s(80)) })(raw, ''), db = new Db(env.DB); await throttle(db, 'readdress:' + await mac(env, 'ip', ip), 10, 600000, now)
  const o = await db.must('ORDER', 'SELECT id,entity,state,fulfil,gift FROM orders WHERE lookup_hash=?', await sha(i.secret)); need(o.state === 'open' && o.fulfil === 'delivery' && !JSON.parse(o.gift ?? '{}').ask_address, 'ADDRESS_CLOSED')
  const sealed = await seal(env, 'address', i.address), name = i.name ? await seal(env, 'contact', i.name) : null
  await db.batch([db.guard('ADDRESS_CLOSED', "EXISTS(SELECT 1 FROM orders WHERE id=?1 AND state='open') AND NOT EXISTS(SELECT 1 FROM parcel WHERE order_id=?1 AND state<>'cancelled')", o.id), db.q("UPDATE orders SET gift=json_set(COALESCE(gift,'{}'),'$.address',?,'$.moved',?) WHERE id=?", sealed, now, o.id), ...(name ? [db.q("UPDATE orders SET gift=json_set(gift,'$.to',?) WHERE id=?", name, o.id)] : []), db.q("INSERT INTO audit(id,at,entity,person,op,object) VALUES(?,?,?,'customer','order.readdress',?)", newId('a'), now, o.entity, o.id)])
  return { saved: true }
}
/** The customer mistyped the card of a gift, or makes a gift of an order after all. Open until everything is picked, because the card is written then. With nothing in it the order is no gift any more. */
export async function card(env: Env, raw: any, ip: string, now: number) {
  const i = obj({ secret: s(100, 40), wrap: bool, message: opt(s(160), ''), recipient: opt(s(80), '') })(raw, ''), db = new Db(env.DB); await throttle(db, 'card:' + await mac(env, 'ip', ip), 10, 600000, now)
  const o = await db.must('ORDER', 'SELECT id,entity,gift FROM orders WHERE lookup_hash=?', await sha(i.secret)), was = JSON.parse(o.gift ?? '{}'), message = i.message.trim(), recipient = i.recipient.trim(); if (!!was.wrap === i.wrap && (was.message ?? '') === message && (was.recipient ?? '') === recipient) return { saved: true }
  await db.batch([db.guard('CARD_CLOSED', "EXISTS(SELECT 1 FROM orders WHERE id=?1 AND state='open' AND ready_at IS NULL) AND NOT EXISTS(SELECT 1 FROM parcel WHERE order_id=?1 AND state<>'cancelled')", o.id), db.q("UPDATE orders SET gift=json_set(COALESCE(gift,'{}'),'$.wrap',json(?),'$.message',?,'$.recipient',?,'$.carded',?) WHERE id=?", String(i.wrap), message, recipient, now, o.id), db.q("INSERT INTO audit(id,at,entity,person,op,object) VALUES(?,?,?,'customer','order.card',?)", newId('a'), now, o.entity, o.id)])
  return { saved: true }
}
/** The next free times. Each store has its own share, so a busy store does not push another one off the list. */
/** A visit needs somebody who receives it and does not have that day off, in a store that is not closed that day. On a site with example data nobody has to have signed in first, because nobody comes. */
const hosted = (env: Env) => `${receives('s.operator', 's.location', env.PROFILE === 'synthetic')} AND NOT ${offThen} AND NOT ${shutThen}`
export async function slots(env: Env, m: string, now: number) { const db = new Db(env.DB), e = await seller(db, market(m, 'market')); return { items: await db.all(`SELECT id,service,starts,langs,store,tz,free FROM (SELECT s.id,s.service,s.starts,s.langs,l.name store,l.tz,s.capacity-s.booked free,row_number() OVER (PARTITION BY s.location ORDER BY s.starts,s.id) nth FROM slot s JOIN location l ON l.id=s.location WHERE s.entity=? AND s.starts>? AND s.booked<s.capacity AND s.state='open' AND ${fillable} AND ${hosted(env)}) WHERE nth<=40 ORDER BY starts,store`, e.id, now) } }
const visit = async (db: Db, h: string) => {
  const named = (of: string) => `(SELECT json_group_array(json_object('slug',c.slug,'name',c.name)) FROM json_each(b.${of}) w CROSS JOIN scent c ON c.id=w.value) ${of}`, v = await db.one(`SELECT b.state,b.party,CASE WHEN s.state='open' THEN max(0,s.capacity-s.booked) ELSE 0 END room,b.state='confirmed' AND ${shutThen} shut,s.service,s.starts,l.name store,l.tz,e.market,${named('smell')},${named('tried')},b.felt,b.better FROM booking b JOIN slot s ON s.id=b.slot JOIN location l ON l.id=s.location JOIN entity e ON e.id=b.entity WHERE b.token_hash=?`, h)
  // What was smelled and how it was count only while the visit counts as held.
  return v && { ...v, shut: !!v.shut, smell: JSON.parse(v.smell), ...(v.state === 'attended' ? { tried: JSON.parse(v.tried), better: JSON.parse(v.better) } : { tried: [], felt: null, better: [] }) } as Row
}
/** What a guest wants to smell, three at most and in their order. */
const smells = list(id, 3)
async function scentIds(db: Db, entity: string, slugs: string[]) {
  const want = [...new Set(slugs)]; if (!want.length) return '[]'
  const rows = await db.all("SELECT id,slug FROM scent WHERE entity=? AND state='published' AND slug IN (SELECT value FROM json_each(?))", entity, JSON.stringify(want)); need(rows.length === want.length, 'WISH_GONE', 404)
  return JSON.stringify(want.map(x => rows.find(r => r.slug === x)!.id))
}
/** A guest whom no open time suits says when they would come. It is counted for the store and kept without anything about them. */
export async function slotWish(env: Env, raw: any, ip: string, now: number) {
  const i = obj({ market: oneOf('ID', 'MY'), location: id, when: list(oneOf(...dayParts), 6, 1) })(raw, ''), db = new Db(env.DB); await throttle(db, 'slotwish:' + await mac(env, 'ip', ip), 5, 600000, now)
  const e = await seller(db, i.market), l = await db.must('LOCATION', "SELECT id,tz FROM location WHERE id=? AND entity=? AND kind='store' AND state='active'", i.location, e.id), day = localDay(l.tz, now)
  await db.batch([...new Set(i.when as string[])].map(part => db.q('INSERT INTO slot_wish(entity,location,day,part,n) VALUES(?,?,?,?,1) ON CONFLICT(entity,location,day,part) DO UPDATE SET n=n+1', e.id, l.id, day, part))); return { saved: true }
}
/** Books a time, or shows the booking this key already holds. */
export async function book(env: Env, raw: any, ip: string, now: number) {
  const i = obj({ slot: opt(id), name: opt(s(80)), secret: s(100, 40), smell: opt(smells, []), party: opt(int(1, 4), 1) })(raw, ''), db = new Db(env.DB), h = await sha(i.secret); await throttle(db, (i.slot ? 'book:' : 'visit:') + await mac(env, 'ip', ip), i.slot ? 10 : 60, 600000, now)
  const was = await visit(db, h); if (was) return { ...was, replay: true }; need(i.slot, 'BOOKING', 404); need(i.name, 'INPUT', 400, { field: 'name' }); const x = await db.must('SLOT', `SELECT s.* FROM slot s WHERE s.id=? AND s.state='open' AND s.starts>? AND ${fillable} AND ${hosted(env)}`, i.slot, now); await selling(env, now, x.entity); const smell = await scentIds(db, x.entity, i.smell)
  try { await db.batch([db.guard('SLOT_FULL', "EXISTS(SELECT 1 FROM slot WHERE id=? AND state='open' AND booked+?<=capacity)", x.id, i.party), db.q("INSERT INTO booking(id,entity,slot,token_hash,name,state,at,smell,party) VALUES(?,?,?,?,?,'confirmed',?,?,CAST(? AS INTEGER))", newId('bo'), x.entity, x.id, h, await seal(env, 'contact', i.name), now, smell, i.party)]) } catch (e) { const twice = await visit(db, h); if (twice) return { ...twice, replay: true }; throw e instanceof Fail && e.code === 'INVARIANT' ? new Fail('SLOT_FULL') : e } return await visit(db, h)
}
/** The guest takes another time of the same service, in any store of this seller. The key stays, and the old time is only given up once the new one is theirs. */
export async function rebook(env: Env, raw: any, ip: string, now: number) {
  const i = obj({ secret: s(100, 40), slot: id })(raw, ''), db = new Db(env.DB), h = await sha(i.secret); await throttle(db, 'rebook:' + await mac(env, 'ip', ip), 10, 600000, now)
  const b = await db.must('BOOKING', "SELECT b.id,b.entity,b.slot,b.state,b.party,s.service,s.starts FROM booking b JOIN slot s ON s.id=b.slot WHERE b.token_hash=?", h); need(b.state === 'confirmed' && b.starts > now, 'VISIT_OVER'); if (b.slot === i.slot) return await visit(db, h)
  await db.must('SLOT', `SELECT 1 FROM slot s WHERE s.id=? AND s.entity=? AND s.service=? AND s.state='open' AND s.starts>? AND ${fillable} AND ${hosted(env)}`, i.slot, b.entity, b.service, now)
  try { await db.batch([db.guard('BOOKING', "EXISTS(SELECT 1 FROM booking WHERE id=? AND slot=? AND party=CAST(? AS INTEGER) AND state='confirmed')", b.id, b.slot, b.party), db.guard('SLOT_FULL', "EXISTS(SELECT 1 FROM slot WHERE id=? AND state='open' AND booked+?<=capacity)", i.slot, b.party), db.q('UPDATE booking SET slot=? WHERE id=?', i.slot, b.id), db.q('UPDATE slot SET booked=booked-CAST(? AS INTEGER) WHERE id=?', b.party, b.slot), db.q('UPDATE slot SET booked=booked+CAST(? AS INTEGER) WHERE id=?', b.party, i.slot)]) }
  catch (e) { const is = await db.one('SELECT slot,state,party FROM booking WHERE id=?', b.id); if (is?.state === 'confirmed' && is.slot === i.slot) return await visit(db, h); throw e instanceof Fail && e.code === 'INVARIANT' ? new Fail(is?.state === 'confirmed' && is.slot === b.slot && is.party === b.party ? 'SLOT_FULL' : 'VISIT_MOVED') : e }
  return await visit(db, h)
}
/** The guest changes how many people come until the visit begins. More people need free places at the same time, and fewer open theirs at once. */
export async function party(env: Env, raw: any, ip: string, now: number) {
  const i = obj({ secret: s(100, 40), party: int(1, 4) })(raw, ''), db = new Db(env.DB), h = await sha(i.secret); await throttle(db, 'party:' + await mac(env, 'ip', ip), 10, 600000, now)
  const b = await db.must('BOOKING', 'SELECT b.id,b.slot,b.state,b.party,s.starts FROM booking b JOIN slot s ON s.id=b.slot WHERE b.token_hash=?', h); need(b.state === 'confirmed' && b.starts > now, 'VISIT_OVER'); if (b.party === i.party) return await visit(db, h); const more = i.party - b.party
  try { await db.batch([db.guard('VISIT_MOVED', "EXISTS(SELECT 1 FROM booking WHERE id=? AND slot=? AND party=CAST(? AS INTEGER) AND state='confirmed')", b.id, b.slot, b.party), ...(more > 0 ? [db.guard('PARTY_ROOM', "EXISTS(SELECT 1 FROM slot WHERE id=? AND state='open' AND booked+?<=capacity)", b.slot, more)] : []), db.q('UPDATE booking SET party=CAST(? AS INTEGER) WHERE id=?', i.party, b.id), db.q('UPDATE slot SET booked=booked+CAST(? AS INTEGER) WHERE id=?', more, b.slot)]) }
  catch (e) { const is = await db.one('SELECT slot,state,party FROM booking WHERE id=?', b.id), same = is?.state === 'confirmed' && is.slot === b.slot; if (same && is.party === i.party) return await visit(db, h); throw e instanceof Fail && e.code === 'INVARIANT' ? new Fail(same && is.party === b.party ? 'PARTY_ROOM' : 'VISIT_MOVED') : e }
  return await visit(db, h)
}
/** The guest changes what they want to smell until the visit begins. An empty list takes it back. */
export async function smell(env: Env, raw: any, ip: string, now: number) {
  const i = obj({ secret: s(100, 40), smell: smells })(raw, ''), db = new Db(env.DB), h = await sha(i.secret); await throttle(db, 'smell:' + await mac(env, 'ip', ip), 20, 600000, now)
  const b = await db.must('BOOKING', 'SELECT b.id,b.entity,b.state,s.starts FROM booking b JOIN slot s ON s.id=b.slot WHERE b.token_hash=?', h); need(b.state === 'confirmed' && b.starts > now, 'VISIT_OVER')
  await db.batch([db.guard('VISIT_OVER', "EXISTS(SELECT 1 FROM booking WHERE id=? AND state='confirmed')", b.id), db.q('UPDATE booking SET smell=? WHERE id=?', await scentIds(db, b.entity, i.smell), b.id)]); return await visit(db, h)
}
/** How the visit was, until 30 days after it. Without a figure the answer is taken back. */
export async function felt(env: Env, raw: any, ip: string, now: number) {
  const i = obj({ secret: s(100, 40), felt: opt(int(1, 5)), better: opt(list(oneOf(...betters), 5), []) })(raw, ''), db = new Db(env.DB), h = await sha(i.secret); await throttle(db, 'felt:' + await mac(env, 'ip', ip), 20, 600000, now)
  const b = await db.must('BOOKING', 'SELECT b.id,b.state,s.starts FROM booking b JOIN slot s ON s.id=b.slot WHERE b.token_hash=?', h); need(b.state === 'attended' && b.starts > now - 30 * DAY, 'VISIT_OVER')
  await db.batch([db.guard('VISIT_OVER', "EXISTS(SELECT 1 FROM booking WHERE id=? AND state='attended')", b.id), db.q('UPDATE booking SET felt=CAST(? AS INTEGER),better=? WHERE id=?', i.felt ?? null, i.felt ? JSON.stringify([...new Set(i.better)]) : '[]', b.id)]); return await visit(db, h)
}
export async function unbook(env: Env, raw: any) { const i = obj({ secret: s(100, 40) })(raw, ''), db = new Db(env.DB), b = await db.must('BOOKING', 'SELECT * FROM booking WHERE token_hash=?', await sha(i.secret)); if (b.state === 'confirmed') await db.batch([db.guard('BOOKING', "EXISTS(SELECT 1 FROM booking WHERE id=? AND state='confirmed')", b.id), db.q("UPDATE booking SET state='cancelled' WHERE id=?", b.id)]); return { state: b.state === 'attended' ? 'attended' : 'cancelled' } }

const me = async (db: Db, token: string) => db.must('PROFILE', "SELECT * FROM customer WHERE token_hash=? AND state='active'", await sha(token))
export async function profile(env: Env, raw: any, now: number) {
  const i = obj({ secret: s(100, 40), action: oneOf('view', 'consent', 'save', 'unsave', 'rename', 'erase', 'ask', 'swap'), /** For `swap`: the balance and the offer that the page showed. */ have: opt(int(0)), points: opt(int(1)), value: opt(int(1)), purpose: opt(oneOf('marketing', 'reminder', 'journal', 'attribution')), channel: opt(oneOf('email', 'sms', 'whatsapp', 'none')), grant: opt(bool), lang: opt(oneOf(0, 1, 2)), slug: opt(id), note: opt(s(500), ''), remind_days: opt(int(1, 365)), name: opt(s(80)), topic: opt(oneOf('order', 'product', 'reaction', 'correction', 'other')) })(raw, ''), db = new Db(env.DB), u = await me(db, i.secret), stmts = []
  const e = await db.must('MARKET', 'SELECT name,market,currency FROM entity WHERE id=?', u.entity)
  let rules: Row | null = null; const rule = async (k: string) => Number((rules ??= Object.fromEntries((await db.all("SELECT key,value FROM setting WHERE entity=? AND key IN ('points_unit','points_days','reward_points','reward_value')", u.entity)).map(x => [x.key, x.value])))[k] ?? 0)
  /** What points can become here, or nothing while the seller has no rule for it. */
  const offer = async () => { const points = await rule('reward_points'), value = await rule('reward_value'); return points > 0 && value > 0 ? { points, value, days: REWARD_LIFE / DAY } : null }
  // A permission belongs to one purpose on one channel. Private notes use no channel; reminders use the channel this customer gave.
  const fits = (p: string, ch: string) => ch === (p === 'journal' || p === 'attribution' ? 'none' : u.contact_kind)
  const allowed = async (p: string) => (await db.one('SELECT state FROM consent WHERE customer=? AND purpose=? AND channel=? ORDER BY seq DESC LIMIT 1', u.id, p, p === 'journal' || p === 'attribution' ? 'none' : u.contact_kind))?.state === 'granted'
  const care = async (topic: string, note: string, days: number) => {
    const at = await db.one('SELECT location FROM orders WHERE customer=? ORDER BY at DESC LIMIT 1', u.id)
    need((await db.one("SELECT count(*) n FROM doc WHERE entity=? AND kind='care' AND state<>'closed' AND json_extract(data,'$.customer')=?", u.entity, u.id))!.n < 5, 'TOO_MANY_OPEN')
    stmts.push(...askCare(db, u.entity, { topic, customer: u.id, location: at?.location ?? '', note, due: dayIn(e.market, now + days * DAY) }, now))
  }
  if (i.action === 'consent') {
    need(i.purpose && i.channel && i.grant !== undefined, 'INPUT', 400); need(!i.grant || fits(i.purpose, i.channel), 'CHANNEL', 400)
    stmts.push(db.q('INSERT INTO consent(entity,customer,purpose,channel,state,policy,lang,at) VALUES(?,?,?,?,?,?,?,?)', u.entity, u.id, i.purpose, i.channel, i.grant ? 'granted' : 'withdrawn', '2026-12', i.lang ?? u.lang, now))
    if (!i.grant && i.purpose === 'reminder' && fits(i.purpose, i.channel)) stmts.push(db.q('UPDATE wear_note SET remind_at=NULL WHERE customer=?', u.id))
    if (!i.grant && i.purpose === 'journal') stmts.push(db.q("UPDATE wear_note SET state='removed',note='',remind_at=NULL WHERE customer=?", u.id))
  }
  if (i.action === 'save') { need(await allowed('journal'), 'CONSENT'); need(!i.remind_days || await allowed('reminder'), 'CONSENT'); const w = await db.must('SCENT', "SELECT id FROM scent WHERE slug=? AND entity=? AND state='published'", i.slug, u.entity); stmts.push(db.q("INSERT INTO wear_note(id,entity,customer,scent,note,remind_at,state) VALUES(?,?,?,?,?,?,'saved') ON CONFLICT(customer,scent) DO UPDATE SET note=excluded.note,remind_at=excluded.remind_at,state='saved'", newId('wn'), u.entity, u.id, w.id, i.note, i.remind_days ? now + i.remind_days * DAY : null)) }
  if (i.action === 'unsave') { need(i.slug, 'INPUT', 400); stmts.push(db.q("UPDATE wear_note SET state='removed',note='',remind_at=NULL WHERE customer=? AND scent IN (SELECT id FROM scent WHERE entity=? AND slug=?)", u.id, u.entity, i.slug)) }
  if (i.action === 'rename') { need(i.name, 'INPUT', 400); stmts.push(db.q('UPDATE customer SET name=? WHERE id=?', i.name, u.id)) }
  if (i.action === 'ask') { need(i.topic && i.note, 'INPUT', 400); await care('Customer: ' + i.topic, i.note, i.topic === 'reaction' ? 0 : 2) }
  if (i.action === 'swap') {
    need(i.have !== undefined && i.points && i.value, 'INPUT', 400); const r = await offer(); need(r && r.points === i.points && r.value === i.value, 'POINTS_MOVED'); need(i.have >= r.points, 'POINTS')
    // The balance that was seen has to be the one there is, so a request sent twice makes one credit.
    stmts.push(db.guard('POINTS_MOVED', '(SELECT COALESCE(sum(delta),0) FROM points WHERE entity=? AND customer=?)=?', u.entity, u.id, i.have)); const b = await reward(env, { id: u.entity, currency: e.currency }, u.id, r, now)
    for (const [sql, ...args] of b.rows) stmts.push(db.q(sql, ...args)); stmts.push(db.guard(...b.enough), db.q("INSERT INTO audit(id,at,entity,person,op,object) VALUES(?,?,?,'customer','points.redeem',?)", newId('a'), now, u.entity, u.id))
  }
  if (i.action === 'erase' && !(await db.one("SELECT 1 FROM doc WHERE entity=? AND kind='care' AND state<>'closed' AND json_extract(data,'$.customer')=? AND json_extract(data,'$.topic')='Erasure request'", u.entity, u.id))) await care('Erasure request', 'Verify access, check retention, then erase', 3)
  // Staff may erase or merge this profile meanwhile. Nothing is written into one that is gone.
  if (stmts.length) await db.batch([db.guard('PROFILE', "EXISTS(SELECT 1 FROM customer WHERE id=? AND state='active')", u.id), ...stmts])
  const [sums, entries, open, per, credits, consents, saved, requests] = await Promise.all([
    db.all('SELECT kind,sum(delta) n,sum(min(delta,0)) used FROM points WHERE entity=? AND customer=? GROUP BY kind', u.entity, u.id),
    db.all('SELECT delta,kind,at FROM points WHERE entity=? AND customer=? ORDER BY seq DESC LIMIT 20', u.entity, u.id),
    db.all("SELECT total FROM orders WHERE entity=? AND customer=? AND state='open' AND pay='paid'", u.entity, u.id),
    rule('points_unit'),
    db.all('SELECT id,value,state,expires FROM benefit WHERE entity=? AND customer=? ORDER BY expires DESC LIMIT 20', u.entity, u.id),
    db.all('SELECT purpose,channel,state,at,max(seq) seq FROM consent WHERE customer=? GROUP BY purpose,channel', u.id),
    db.all("SELECT w.scent,w.note,w.remind_at,c.name,c.slug FROM wear_note w JOIN scent c ON c.id=w.scent WHERE w.customer=? AND w.state='saved' ORDER BY c.name", u.id),
    db.all("SELECT id,json_extract(data,'$.topic') topic,state,updated at,json_extract(data,'$.note') note,COALESCE(json_extract(data,'$.answer'),'') answer,json_extract(data,'$.talk') talk FROM doc WHERE entity=? AND kind='care' AND json_extract(data,'$.customer')=? AND (json_extract(data,'$.topic') LIKE 'Customer: %' OR json_extract(data,'$.topic')='Erasure request') ORDER BY updated DESC LIMIT 20", u.entity, u.id)])
  // The next points to lapse: oldest earned first, after everything already used.
  const days = await rule('points_days'); let next: Row | null = null
  if (days) { let gone = -sums.reduce((a, x) => a + x.used, 0); for (const p of await db.all("SELECT delta,at FROM points WHERE entity=? AND customer=? AND delta>0 ORDER BY at,seq", u.entity, u.id)) { if (gone >= p.delta) { gone -= p.delta; continue } next = { n: p.delta - gone, at: p.at + days * DAY }; break } }
  const sum = (k: string) => sums.find(x => x.kind === k)?.n ?? 0
  return {
    name: i.name ?? u.name, seller: e.name, market: e.market, contact_kind: u.contact_kind, points: sums.reduce((a, x) => a + x.n, 0),
    wallet: { pending: per ? open.reduce((a, o) => a + Math.floor(o.total / per), 0) : 0, earned: sum('earned'), spent: sum('spent'), reversed: sum('reversed'), expired: sum('expired'), next, entries },
    /** What the points can become, and for how many days. */ reward: await offer(),
    credits: await Promise.all(credits.map(async b => ({ value: b.value, expires: b.expires, state: b.state === 'granted' && b.expires <= now ? 'expired' : b.state, code: b.state === 'granted' && b.expires > now ? await creditCode(env, b.id) : null }))),
    consents: consents.map(({ seq: _seq, ...c }) => c), saved, requests: requests.map(({ note, ...r }) => ({ ...r, talk: talkOf(r), ends: canEnd(r), more: canWrite({ ...r, note }) })), answered: await answeredAt(db, u.entity, u.id), requested: i.action === 'erase'
  }
}
