// Marketplace connections, allocation, imports, ingestion, settlement and bank clearance.
import { Fail, TAIL, bool, day, id, int, list, need, newId, obj, oneOf, opt, s, secret, sha } from '../core.ts'
import type { Row } from '../core.ts'
import { define, Ctx } from '../bus.ts'
import type { Actor } from '../bus.ts'
import { operations, routes, transport } from '../adapters.ts'
import { callback } from '../grants.ts'
import type { ExtLine, ExtOrder } from '../adapters.ts'
import { bump, placeOrder, post, release } from '../books.ts'
import type { QuoteLine } from '../policy.ts'
import { answers, bankRef, banked, openIssue, variance } from './shared.ts'
import { settled } from './actions.ts'
import { bankDay, marketDay } from './finance.ts'
import { cutShares, kept } from '../shares.ts'

export const connection = (c: Ctx, cid: string) => c.db.must('CONNECTION', 'SELECT * FROM connection WHERE id=? AND entity=?', cid, c.entity)
/** The store a marketplace shop ships from. Everything done to the shop needs a role there. */
export const shopAt = async (c: Ctx, cid: string) => (await c.db.one('SELECT location FROM connection WHERE id=? AND entity=?', cid, c.entity))?.location as string | undefined
const ladder = ['disabled', 'fixture', 'read', 'shadow', 'limited', 'monitored']
const liveModes = ['read', 'shadow', 'limited', 'monitored']

/** Accept one external order. Lines already seen do nothing. Newer cancellations release only what is outstanding. */
export async function ingest(c: Ctx, conn: Row, o: ExtOrder) {
  need(conn.mode !== 'disabled', 'CONNECTION_DISABLED')
  need(!o.hold, o.hold ?? 'HELD')
  const route = routes[conn.route]; need(o.origin && o.origin === route.origin, 'ORIGIN_UNRESOLVED'); need(o.currency === c.actor.currency, 'CURRENCY')
  const al = await c.db.one('SELECT * FROM order_alias WHERE entity=? AND namespace=? AND shop=? AND alias=?', c.entity, conn.namespace, conn.shop, o.ext)
  need(!al || al.state === 'verified', 'ALIAS_REVIEW')
  const ext = al?.canonical ?? o.ext
  const seen = await c.db.all('SELECT * FROM ext_line WHERE entity=? AND namespace=? AND shop=? AND ext_order=?', c.entity, conn.namespace, conn.shop, ext)
  // Everything the lines need is read once, so a long order costs as many database calls as a short one.
  const many = (sql: string, keys: (string | null)[], ...rest: any[]) => c.db.all(sql, ...rest, JSON.stringify([...new Set(keys)]))
  const ends = o.lines.some(l => l.status === 'cancelled') ? seen : [], byId = (rows: Row[]) => new Map(rows.map(x => [x.id as string, x]))
  const booked = byId(ends.length ? await many('SELECT * FROM order_line WHERE entity=? AND id IN (SELECT value FROM json_each(?))', ends.map(x => x.line), c.entity) : []), placedBefore = byId(ends.length ? await many('SELECT * FROM orders WHERE entity=? AND id IN (SELECT value FROM json_each(?))', ends.map(x => x.order_id), c.entity) : [])
  const listings = new Map((await many('SELECT * FROM listing WHERE connection=? AND item IN (SELECT value FROM json_each(?))', o.lines.map(l => l.item), conn.id)).map(x => [x.item + '\n' + x.variation, x]))
  const drop = new Map<string, Map<string, number>>()
  // An export without line numbers gets names that start with "row.". When the shop later sends the same order with its own numbers, the lines are matched by what they say, so the order is not booked twice.
  const filed = (line: string) => line.startsWith('row.'), used = new Set(o.lines.map(l => l.line))
  const fresh: (ExtLine & { sku: string; fp: string })[] = []; let duplicates = 0, cancelled = 0, stale = 0; const gone = new Set<string>(), touched = new Map<string, Row>()
  for (const l of o.lines) {
    const fp = JSON.stringify([conn.origin, l.item, l.variation, l.units, l.amount, o.currency]), other = seen.filter(x => filed(x.ext_line) !== filed(l.line) && !used.has(x.ext_line)), exact = seen.find(x => x.ext_line === l.line), was = exact ?? other.find(x => x.fingerprint === fp)
    if (!was && other.length) throw new Fail('LINE_SOURCE', 409, { line: l.line })
    if (was && !exact) { used.add(was.ext_line); if (filed(was.ext_line)) c.add('UPDATE ext_line SET ext_line=? WHERE order_id=? AND line=?', l.line, was.order_id, was.line) }
    if (was) {
      if (was.origin !== conn.origin) throw new Fail('ORIGIN_CONFLICT', 409, { line: l.line })
      if (l.revision < was.revision || (was.state === 'cancelled' && l.status === 'new')) { stale++; continue }
      if (l.status === 'cancelled') {
        if (was.state === 'cancelled') { duplicates++; continue }
        const rl = booked.get(was.line), ro = placedBefore.get(was.order_id); need(rl && ro, 'LINE', 404)
        // Zero units means the whole line. Another quantity does not say which units are meant, so a person decides.
        need(!l.units || l.units === rl.qty, 'PARTIAL_CANCEL', 409, { line: l.line })
        const left = rl.qty - rl.cancelled - rl.fulfilled
        c.guard('STALE', "EXISTS(SELECT 1 FROM ext_line WHERE order_id=? AND line=? AND state='accepted')", was.order_id, was.line)
        c.add("UPDATE ext_line SET state='cancelled',revision=? WHERE line=?", l.revision, was.line)
        if (left) drop.set(ro.id, (drop.get(ro.id) ?? new Map()).set(rl.id, left))
        if (rl.fulfilled) await openIssue(c, 'Cancelled after dispatch', 'extcancel:' + was.line)
        gone.add(rl.id); touched.set(ro.id, ro)
        cancelled++; continue
      }
      if (was.fingerprint !== fp) throw new Fail('CONFLICT', 409, { line: l.line })
      duplicates++; continue
    }
    if (l.status === 'cancelled') { stale++; continue }
    const g = listings.get(l.item + '\n' + l.variation)
    if (!g || g.state !== 'mapped' || !g.sku) throw new Fail('UNMAPPED', 409, { listing: l.item })
    if (conn.provider === 'blibli' && (!l.pickup || l.pickup !== g.pickup_point)) throw new Fail('PICKUP_POINT', 409, { listing: l.item })
    fresh.push({ ...l, sku: g.sku, fp })
  }
  // The order itself changes once, however many of its lines were cancelled together.
  for (const ro of touched.values()) {
    const units = drop.get(ro.id); if (units) await release(c, ro, units, 'marketplace cancel')
    // With nothing left to send, the order is over: done when some of it was sent, cancelled when nothing was.
    const rest = (await c.db.one('SELECT sum(CASE WHEN id IN (SELECT value FROM json_each(?2)) THEN 0 ELSE qty-cancelled-fulfilled END) waits,sum(fulfilled) sent FROM order_line WHERE order_id=?1', ro.id, JSON.stringify([...gone])))!
    bump(c, ro, rest.waits ? {} : { state: rest.sent ? 'done' : 'cancelled' })
  }
  // The order is in now, so an earlier hold on it is over. A repeat of old lines does not answer a held cancellation.
  if (fresh.length || cancelled || duplicates) c.add("UPDATE inbox SET state='done' WHERE connection=? AND state='review' AND substr(event,1,?)=? AND (? OR event NOT LIKE '%:PARTIAL_CANCEL')", conn.id, o.ext.length + 6, `held:${o.ext}:`, fresh.length || cancelled ? 1 : 0)
  if (!fresh.length) return { duplicates, cancelled, stale, accepted: 0, id: null as string | null }
  const day = await c.day(conn.location), lines: QuoteLine[] = []
  const skus = byId(await many('SELECT k.*,s.name,h.kind hk FROM sku k JOIN scent s ON s.id=k.scent JOIN house h ON h.id=s.house WHERE k.entity=? AND k.id IN (SELECT value FROM json_each(?))', fresh.map(l => l.sku), c.entity)), rules = new Map<string, Row>()
  for (const x of await many("SELECT id,rev,data,json_extract(data,'$.tax_class') cls FROM doc WHERE entity=? AND kind='tax' AND state='approved' AND json_extract(data,'$.starts')<=? AND json_extract(data,'$.tax_class') IN (SELECT value FROM json_each(?)) ORDER BY json_extract(data,'$.starts')", [...skus.values()].map(k => k.tax_class), c.entity, day)) rules.set(x.cls, x)
  for (const l of fresh) {
    const k = skus.get(l.sku); need(k, 'SKU', 404)
    const r = rules.get(k.tax_class); need(r, 'TAX_REVIEW')
    // Marketplace prices are what the buyer paid, so tax is always the included part.
    const net = l.units * l.amount, rate = JSON.parse(r.data).rate_bp
    need(Number.isSafeInteger(net * 10000), 'MONEY')
    lines.push({ sku: l.sku, code: k.code, name: k.name, qty: l.units, unit: l.amount, gross: net, discount: 0, credit: 0, net, tax: net - Math.floor((net * 10000 + (10000 + rate) / 2) / (10000 + rate)), price: 'external', parts: [], taxRule: `${r.id}@${r.rev}:${rate}:inclusive`, own: k.hk === 'own', kind: k.kind })
  }
  // The buyer already has a promise. A shortage keeps the order and opens an oversell case.
  const placed = await placeOrder(c, { channel: conn.route, origin: conn.origin, location: conn.location, fulfil: 'marketplace', lines, total: lines.reduce((a, l) => a + l.net, 0), tax: lines.reduce((a, l) => a + l.tax, 0), fee: 0, pay: 'external', slice: conn.pool, allowShort: true, skipRelease: true })
  // More than this shop's share may have gone, and then the other shops have less to offer.
  cutShares(c, 'SELECT value FROM json_each(?2)', JSON.stringify([...new Set(fresh.map(l => l.sku))]))
  fresh.forEach((l, i) => c.add("INSERT INTO ext_line(entity,namespace,shop,ext_order,ext_line,connection,origin,order_id,line,fingerprint,revision,state,attribution,deadline) VALUES(?,?,?,?,?,?,?,?,?,?,?,'accepted',?,?)", c.entity, conn.namespace, conn.shop, ext, l.line, conn.id, conn.origin, placed.id, placed.lines[i].id, l.fp, l.revision, l.attribution || 'unknown', l.deadline))
  return { duplicates, cancelled, stale, accepted: fresh.length, id: placed.id as string | null, short: placed.short }
}

/** Two storefronts share one provider pool. When their facts disagree, no quantity is written for either until a person closes the comparison. */
const conflicts = ['CONFLICT', 'ORIGIN_CONFLICT'], stopRef = (pool: string) => 'poolstop:' + pool
export const stopped = async (c: Ctx, pool: string) => !!(await c.db.one("SELECT 1 FROM doc WHERE entity=? AND kind='issue' AND subject=? AND state<>'closed'", c.entity, stopRef(pool)))
export async function stopWrites(c: Ctx, conn: Row, code: string) {
  if (!conflicts.includes(code)) return
  await openIssue(c, 'Storefront facts disagree. Stock writes are stopped.', stopRef(conn.pool))
  c.add("UPDATE outbox SET state='blocked',receipt='conflict' WHERE entity=? AND op='publishAllocation' AND state IN ('queued','manual') AND json_extract(payload,'$.slice')=?", c.entity, conn.pool)
}

const base = 'route,shop,order,line,listing,units,unit_amount,currency', extended = base + ',variation,pickup_point,attribution,revision,status,deadline'
const staged = "EXISTS(SELECT 1 FROM import_batch WHERE id=? AND state='staged')", cell = /^[A-Za-z0-9][A-Za-z0-9_.:-]{0,63}$/
export function parseOrders(csv: string) {
  need(csv.length <= 120000 && !csv.includes('"'), 'FORMAT', 400)
  const [head, ...rows] = csv.replace(/^\uFEFF/, '').replace(/\r\n/g, '\n').replace(/\n+$/, '').split('\n'); need(head === base || head === extended, 'SCHEMA', 400); need(rows.length && rows.length <= 250, 'ROWS', 400)
  return rows.map(raw => {
    const v = raw.split(','), n = head.split(',').length, bad = (e: string) => ({ grp: v[2] && cell.test(v[2]) ? `${v[0]}/${v[1]}/${v[2]}` : '?', error: e, body: null })
    if (v.length !== n) return bad('COLUMNS')
    if (v.slice(0, 8).some(x => !cell.test(x)) || v.slice(8).some(x => x && !cell.test(x))) return bad('IDENTIFIER')
    if (!/^[1-9]\d{0,2}$/.test(v[5]) || +v[5] > 500 || !/^[1-9]\d{0,10}$/.test(v[6]) || +v[6] > 10000000000) return bad('NUMBER')
    if (v[11] && !/^\d{1,15}$/.test(v[11])) return bad('REVISION'); if (v[12] && !['new', 'cancelled'].includes(v[12])) return bad('STATUS')
    return { grp: `${v[0]}/${v[1]}/${v[2]}`, error: '', body: { route: v[0], shop: v[1], ext: v[2], currency: v[7], line: { line: v[3], item: v[4], units: +v[5], amount: +v[6], variation: v[8] ?? '', pickup: v[9] ?? '', attribution: v[10] ?? '', revision: +(v[11] || 1), status: (v[12] || 'new') as 'new' | 'cancelled', deadline: v[13] ? Date.parse(v[13]) || null : null } as ExtLine } }
  })
}

const feeAccounts: Record<string, string> = { seller_discount: 'discounts', buyer_shipping: 'shipping_income', carrier_fee: 'fees:carrier', commission: 'fees:commission', service_fee: 'fees:service', affiliate_fee: 'fees:affiliate', tax: 'tax_withheld', refund: 'sales_returns', reserve: 'marketplace_reserve', reserve_release: 'marketplace_reserve' }
/** The entries people made while explaining lines of one payout paper. Params: entity, connection, paper */
const explained = "SELECT e.id FROM (SELECT DISTINCT l.n FROM statement s JOIN statement_line l ON l.statement=s.id WHERE s.entity=?1 AND s.connection=?2 AND s.ext=?3) x CROSS JOIN variance v ON v.entity=?1 AND v.kind='statement_line' AND v.ref=?2||':'||?3||':'||x.n CROSS JOIN journal e ON e.entity=?1 AND e.ref>='explain:'||v.id AND e.ref<'explain:'||v.id||';'"
/** Where the money of one payout line sits: a line nobody could place waits in suspense, any other is booked by its kind. */
const seat = (l: Row, origin: string) => l.note === 'Unknown line type' || l.note === 'Subsidy already inside the gross amount' ? 'suspense' : l.kind === 'item_gross' || l.kind === 'platform_reimbursement' ? 'receivable:' + origin : feeAccounts[l.kind] ?? 'suspense'
export const statementKinds = ['item_gross', 'platform_reimbursement', ...Object.keys(feeAccounts)]

define({
  'connection.create': {
    roles: ['channels', 'owner'], wide: true, input: { route: oneOf(...Object.keys(routes)), shop: id, location: id, pool: opt(id), owner: s(80) },
    async run(c, i) {
      const r = routes[i.route]; need(r.market === c.actor.market, 'MARKET'); await c.location(i.location)
      if (i.pool) await c.db.must('POOL', 'SELECT 1 FROM connection WHERE entity=? AND pool=? AND namespace=?', c.entity, i.pool, r.namespace)
      const x = newId('cn'); c.add("INSERT INTO connection(id,entity,route,provider,origin,namespace,shop,location,mode,pool,owner) VALUES(?,?,?,?,?,?,?,?,'disabled',?,?)", x, c.entity, i.route, r.provider, r.origin, r.namespace, i.shop, i.location, i.pool ?? 'pool_' + x, i.owner); return { id: x, mode: 'disabled' }
    }
  },
  'connection.mode': {
    roles: ['channels', 'owner'], wide: true, step: true, input: { id, to: oneOf('disabled', 'fixture', 'read', 'shadow', 'limited', 'monitored', 'paused'), ops: opt(list(oneOf(...operations), 10), []), reason: s() },
    dual: (_c, i) => ['limited', 'monitored'].includes(i.to) ? ['owner'] : null,
    async run(c, i) {
      const x = await connection(c, i.id); c.revision = x.version + 1; if (i.to !== 'disabled') await c.location(x.location)
      if (liveModes.includes(i.to)) {
        transport(x.provider, c, c.actor.market as 'ID' | 'MY'); const t = await c.db.one("SELECT data FROM doc WHERE entity=? AND kind='contract' AND state='approved' AND expires>? AND json_extract(data,'$.provider')=? AND json_extract(data,'$.market')=?", c.entity, c.now, x.provider, c.actor.market)
        need(t, 'CONTRACT_EVIDENCE'); need(x.grant_state === 'verified' && x.grant_expires > c.now && x.tested, 'GRANT')
        const from = x.mode === 'paused' ? 'fixture' : x.mode; need(ladder.indexOf(i.to) <= ladder.indexOf(from) + 1, 'MODE_ORDER')
        const allowed = JSON.parse(t.data).operations as string[]; need(i.ops.every((o: string) => allowed.includes(o)), 'OPERATION_NOT_GRANTED')
        if (['read', 'shadow'].includes(i.to)) need(i.ops.every((o: string) => ['order_read', 'offer', 'statement', 'return'].includes(o)), 'READ_ONLY')
      } else need(!i.ops.length, 'READ_ONLY')
      if (i.to === 'disabled') need(!(await c.db.one('SELECT 1 FROM allocation WHERE entity=? AND slice=? AND exposure>0 UNION ALL SELECT 1 FROM ext_line e JOIN orders o ON o.id=e.order_id WHERE e.connection=? AND o.state IN (\'open\',\'held\') LIMIT 1', c.entity, x.pool, x.id)), 'OPEN_OBLIGATIONS')
      c.guard('STALE', 'EXISTS(SELECT 1 FROM connection WHERE id=? AND version=?)', x.id, x.version)
      c.add('UPDATE connection SET mode=?,ops=?,version=version+1 WHERE id=?', i.to, JSON.stringify(i.ops), x.id)
    }
  },
  'connection.authorise': { roles: ['channels', 'owner'], wide: true, step: true, input: { id }, async run(c, i) { const x = await connection(c, i.id), m = routes[x.route].market, v = transport(x.provider, c, m); need(v.signIn, 'NO_SIGN_IN'); const t = secret(24), url = v.signIn(m, t, callback(c, x.provider), c); c.add('INSERT INTO oauth_state(hash,connection,staff,expires,used) VALUES(?,?,?,?,0)', await sha(t), x.id, c.actor.staff, c.now + 600000); return { state: t, url } } },
  'connection.test': {
    roles: ['channels', 'owner'], place: (i, c) => shopAt(c, i.id), input: { id },
    async run(c, i) {
      const x = await connection(c, i.id), v = await transport(x.provider, c, routes[x.route].market).verify(x.id, c)
      need(v.market === c.actor.market, 'MARKET_MISMATCH'); need(v.shop === x.shop, 'SHOP_MISMATCH'); need(v.expires > c.now, 'GRANT_EXPIRED')
      c.add("UPDATE connection SET grant_state='verified',grant_expires=?,tested=?,last_ok=?,last_try=?,last_error='' WHERE id=?", v.expires, c.now, c.now, c.now, x.id); return { operations: v.operations }
    }
  },
  'connection.revoke': { roles: ['channels', 'owner', 'admin'], wide: true, input: { id, reason: s() }, async run(c, i) { const x = await connection(c, i.id); c.add("DELETE FROM channel_grant WHERE entity=?1 AND namespace=?2 AND shop=?3 AND NOT EXISTS(SELECT 1 FROM connection WHERE entity=?1 AND namespace=?2 AND shop=?3 AND id<>?4 AND grant_state='verified')", c.entity, x.namespace, x.shop, x.id); c.add("UPDATE connection SET grant_state='revoked',mode='paused',ops='[]',version=version+1,last_error='revoked' WHERE id=?", i.id) } },

  'listing.save': {
    roles: ['channels'], place: (i, c) => shopAt(c, i.connection), input: { connection: id, item: s(64), variation: opt(s(64), ''), title: opt(s(200), ''), sku: opt(id), volume_ul: opt(int()), price: opt(int(1)), locked: opt(bool, false), pickup_point: opt(s(64), '') },
    async run(c, i) {
      const x = await connection(c, i.connection); let state = 'review'; const why: string[] = []
      if (i.sku) {
        const k = await c.db.must('SKU', 'SELECT * FROM sku WHERE id=? AND entity=?', i.sku, c.entity); need(k.state === 'active', 'SKU_RETIRED')
        if (i.volume_ul !== undefined && i.volume_ul !== k.volume_ul) why.push('VOLUME'); if (i.volume_ul === undefined) why.push('VOLUME_UNKNOWN'); if (i.locked) why.push('PRICE_LOCKED'); if (k.kind === 'tester') why.push('TESTER')
        if (x.provider === 'blibli' && !i.pickup_point) why.push('PICKUP_POINT'); if (!why.length) state = 'mapped'
      } else why.push('NO_SKU')
      c.object = i.connection + '/' + i.item
      c.add('INSERT INTO listing(connection,entity,item,variation,sku,title,volume_ul,price,locked,pickup_point,state) VALUES(?,?,?,?,?,?,?,?,?,?,?) ON CONFLICT(connection,item,variation) DO UPDATE SET sku=excluded.sku,title=excluded.title,volume_ul=excluded.volume_ul,price=excluded.price,locked=excluded.locked,pickup_point=excluded.pickup_point,state=excluded.state', i.connection, c.entity, i.item, i.variation, i.sku ?? null, i.title, i.volume_ul ?? null, i.price ?? null, i.locked ? 1 : 0, i.pickup_point, state)
      return { state, why }
    }
  },
  // A shop's whole product list. Our own code and the size have to agree before an item is matched. What a person matched before keeps its match.
  'listing.load': {
    roles: ['channels'], place: (i, c) => shopAt(c, i.connection), input: { connection: id, rows: list(obj({ item: id, variation: opt(id, ''), title: opt(s(200), ''), code: opt(s(64), ''), volume_ul: opt(int(1)), price: opt(int(1)), pickup_point: opt(id, '') }), 400, 1) },
    async run(c, i) {
      const x = await connection(c, i.connection), key = (r: Row) => r.item + '/' + r.variation, keys = i.rows.map(key); need(new Set(keys).size === keys.length, 'TWICE', 400)
      const had = new Map((await c.db.all('SELECT item,variation,sku,state FROM listing WHERE connection=?', x.id)).map(l => [key(l), l])), skus = new Map((await c.db.all('SELECT id,upper(code) code,volume_ul,kind FROM sku WHERE entity=?1 AND upper(code) IN (SELECT upper(value) FROM json_each(?2))', c.entity, JSON.stringify(i.rows.map((r: Row) => r.code)))).map(k => [k.code, k]))
      const why: Record<string, number> = {}, out: Row[] = []; let mapped = 0, kept = 0
      for (const r of i.rows as Row[]) {
        const was = had.get(key(r)); if (was?.sku || was?.state === 'delisted') { kept++; out.push({ ...r, sku: null, state: 'review' }); continue }
        const k = r.code ? skus.get(r.code.toUpperCase()) : undefined, no = !k ? 'NO_SKU' : k.kind === 'tester' ? 'TESTER' : !r.volume_ul ? 'VOLUME_UNKNOWN' : r.volume_ul !== k.volume_ul ? 'VOLUME' : x.provider === 'blibli' && !r.pickup_point ? 'PICKUP_POINT' : ''
        if (no) why[no] = (why[no] ?? 0) + 1; else mapped++; out.push({ ...r, sku: no ? null : k!.id, state: no ? 'review' : 'mapped' })
      }
      c.object = x.id
      c.add(`INSERT INTO listing(connection,entity,item,variation,sku,title,volume_ul,price,locked,pickup_point,state) SELECT ?1,?2,value->>'item',value->>'variation',value->>'sku',value->>'title',value->>'volume_ul',value->>'price',0,value->>'pickup_point',value->>'state' FROM json_each(?3) WHERE true
        ON CONFLICT(connection,item,variation) DO UPDATE SET title=CASE WHEN excluded.title<>'' THEN excluded.title ELSE title END,price=COALESCE(excluded.price,price),sku=COALESCE(sku,excluded.sku),
        volume_ul=CASE WHEN sku IS NULL AND state='review' THEN excluded.volume_ul ELSE volume_ul END,pickup_point=CASE WHEN sku IS NULL AND state='review' THEN excluded.pickup_point ELSE pickup_point END,state=CASE WHEN sku IS NULL AND state='review' THEN excluded.state ELSE state END`, x.id, c.entity, JSON.stringify(out))
      return { mapped, kept, review: i.rows.length - mapped - kept, why }
    }
  },
  'alias.order': { roles: ['channels'], place: (i, c) => shopAt(c, i.connection), input: { connection: id, alias: id, canonical: id, verified: bool, evidence: s(200) }, async run(c, i) { const x = await connection(c, i.connection); need(i.alias !== i.canonical, 'ALIAS', 400); need(!(await c.db.one('SELECT 1 FROM ext_line WHERE entity=? AND namespace=? AND shop=? AND ext_order=?', c.entity, x.namespace, x.shop, i.alias)), 'ALREADY_IMPORTED'); c.object = i.alias; c.add('INSERT INTO order_alias(entity,namespace,shop,alias,canonical,state) VALUES(?,?,?,?,?,?) ON CONFLICT(entity,namespace,shop,alias) DO UPDATE SET canonical=excluded.canonical,state=excluded.state', c.entity, x.namespace, x.shop, i.alias, i.canonical, i.verified ? 'verified' : 'review'); if (!i.verified) await openIssue(c, 'Order alias needs proof', `ordalias:${x.id}:${i.alias}`) } },

  'allocation.set': {
    roles: ['channels', 'manager'], place: i => i.location, input: { sku: id, location: id, slice: id, target: int(0, 1000000), reason: s() },
    async run(c, i) {
      await c.db.must('SKU', 'SELECT 1 FROM sku WHERE id=? AND entity=?', i.sku, c.entity); await c.location(i.location)
      const internal = ['web', 'pos'].includes(i.slice), conns = internal ? [] : await c.db.all('SELECT * FROM connection WHERE entity=? AND pool=? AND location=?', c.entity, i.slice, i.location); need(internal || conns.length, 'POOL', 404)
      if (!internal) need(conns.every(x => !['paused', 'disabled'].includes(x.mode)), 'CONNECTION_PAUSED')
      if (!internal) need(!(await stopped(c, i.slice)), 'POOL_CONFLICT')
      c.object = i.sku + '/' + i.slice
      c.add('INSERT INTO allocation(entity,sku,location,slice,target,confirmed,updated) VALUES(?1,?2,?3,?4,?5,CASE WHEN ?6 THEN ?5 ELSE 0 END,?7) ON CONFLICT(entity,sku,location,slice) DO UPDATE SET target=excluded.target,confirmed=CASE WHEN ?6 THEN ?5 ELSE confirmed END,updated=excluded.updated,' + kept, c.entity, i.sku, i.location, i.slice, i.target, internal ? 1 : 0, c.now)
      c.guard('OVER_ALLOCATED', "COALESCE((SELECT sum(exposure) FROM allocation WHERE entity=?1 AND sku=?2 AND location=?3),0)+COALESCE((SELECT CAST(value AS INTEGER) FROM setting WHERE entity=?1 AND key='safety_units'),0)<=COALESCE((SELECT qty FROM free_stock WHERE entity=?1 AND sku=?2 AND location=?3),0) OR NOT EXISTS(SELECT 1 FROM allocation WHERE entity=?1 AND sku=?2 AND location=?3 AND slice=?4 AND target>=confirmed AND target>0)", c.entity, i.sku, i.location, i.slice)
      // One provider pool gets one write, however many storefronts mirror it.
      if (!internal) { const g = await c.db.one("SELECT g.connection,g.item,g.variation FROM listing g JOIN connection n ON n.id=g.connection WHERE n.pool=? AND n.entity=? AND g.sku=? AND g.state='mapped' ORDER BY g.connection,g.item LIMIT 1", i.slice, c.entity, i.sku); need(g, 'UNMAPPED'); const live = conns.some(x => ['limited', 'monitored'].includes(x.mode) && JSON.parse(x.ops).includes('stock')); c.add('INSERT INTO outbox(id,entity,connection,op,ref,payload,state,next_at,at) VALUES(?,?,?,?,?,?,?,?,?)', newId('ob'), c.entity, g.connection, 'publishAllocation', newId('q'), JSON.stringify({ sku: i.sku, location: i.location, slice: i.slice, item: g.item, variation: g.variation, qty: i.target }), live ? 'queued' : 'manual', c.now, c.now); c.add("UPDATE outbox SET state='dead',receipt='superseded' WHERE entity=? AND op='publishAllocation' AND state IN ('queued','manual') AND json_extract(payload,'$.slice')=? AND json_extract(payload,'$.sku')=? AND at<?", c.entity, i.slice, i.sku, c.now) }
    }
  },
  /** One shop's share of many products together. Either every line is saved or none is. */
  'allocation.load': {
    roles: ['channels', 'manager'], place: i => i.location, input: { location: id, slice: id, reason: s(), rows: list(obj({ sku: id, target: int(0, 1000000) }), 300, 1) },
    async run(c, i) {
      await c.location(i.location); const rows = i.rows as Row[], body = JSON.stringify(rows); need(new Set(rows.map(r => r.sku)).size === rows.length, 'TWICE', 400)
      const conns = await c.db.all('SELECT * FROM connection WHERE entity=? AND pool=? AND location=?', c.entity, i.slice, i.location); need(conns.length, 'POOL', 404)
      need(conns.every(x => !['paused', 'disabled'].includes(x.mode)), 'CONNECTION_PAUSED'); need(!(await stopped(c, i.slice)), 'POOL_CONFLICT')
      need((await c.db.one("SELECT count(*) n FROM json_each(?2) v CROSS JOIN sku k ON k.id=v.value->>'sku' WHERE k.entity=?1", c.entity, body))!.n === rows.length, 'SKU', 404)
      // One provider pool gets one write for each product, however many storefronts mirror it.
      const shown = new Map<string, Row>(); for (const g of await c.db.all("SELECT g.sku,g.connection,g.item,g.variation FROM listing g JOIN connection n ON n.id=g.connection WHERE n.pool=?1 AND n.entity=?2 AND g.state='mapped' AND g.sku IN (SELECT value->>'sku' FROM json_each(?3)) ORDER BY g.connection,g.item", i.slice, c.entity, body)) if (!shown.has(g.sku)) shown.set(g.sku, g)
      need(rows.every(r => shown.has(r.sku)), 'UNMAPPED'); const live = conns.some(x => ['limited', 'monitored'].includes(x.mode) && JSON.parse(x.ops).includes('stock'))
      c.object = i.slice; c.detail = { rows: rows.length }
      c.add("INSERT INTO allocation(entity,sku,location,slice,target,confirmed,updated) SELECT ?1,value->>'sku',?2,?3,value->>'target',0,CAST(?4 AS INTEGER) FROM json_each(?5) WHERE true ON CONFLICT(entity,sku,location,slice) DO UPDATE SET target=excluded.target,updated=excluded.updated," + kept, c.entity, i.location, i.slice, c.now, body)
      c.guard('OVER_ALLOCATED', "NOT EXISTS(SELECT 1 FROM json_each(?4) v CROSS JOIN allocation a ON a.entity=?1 AND a.sku=v.value->>'sku' AND a.location=?2 AND a.slice=?3 WHERE a.target>=a.confirmed AND a.target>0 AND (SELECT sum(exposure) FROM allocation x WHERE x.entity=?1 AND x.sku=a.sku AND x.location=?2)+COALESCE((SELECT CAST(value AS INTEGER) FROM setting WHERE entity=?1 AND key='safety_units'),0)>COALESCE((SELECT qty FROM free_stock f WHERE f.entity=?1 AND f.sku=a.sku AND f.location=?2),0))", c.entity, i.location, i.slice, body)
      const sends = JSON.stringify(rows.map(r => { const g = shown.get(r.sku)!; return { id: newId('ob'), ref: newId('q'), connection: g.connection, body: JSON.stringify({ sku: r.sku, location: i.location, slice: i.slice, item: g.item, variation: g.variation, qty: r.target }) } }))
      c.add("UPDATE outbox SET state='dead',receipt='superseded' WHERE entity=?1 AND op='publishAllocation' AND state IN ('queued','manual') AND json_extract(payload,'$.slice')=?2 AND json_extract(payload,'$.sku') IN (SELECT value->>'sku' FROM json_each(?3))", c.entity, i.slice, body)
      c.add("INSERT INTO outbox(id,entity,connection,op,ref,payload,state,next_at,at) SELECT value->>'id',?1,value->>'connection','publishAllocation',value->>'ref',value->>'body',?2,CAST(?3 AS INTEGER),CAST(?3 AS INTEGER) FROM json_each(?4)", c.entity, live ? 'queued' : 'manual', c.now, sends)
      return { set: rows.length, live }
    }
  },
  'outbox.confirm': {
    roles: ['channels', 'safety'], place: async (i, c) => shopAt(c, (await c.db.one('SELECT connection FROM outbox WHERE id=? AND entity=?', i.id, c.entity))?.connection ?? ''), input: { id, observed: opt(int(0, 1000000)), evidence: s(200) },
    async run(c, i) { const b = await c.db.must('OUTBOX', "SELECT * FROM outbox WHERE id=? AND entity=? AND state IN ('manual','unknown')", i.id, c.entity); c.guard('OUTBOX', "EXISTS(SELECT 1 FROM outbox WHERE id=? AND state IN ('manual','unknown'))", b.id); if (b.op === 'publishAllocation') { need(i.observed !== undefined, 'OBSERVED', 400); confirmAllocation(c, JSON.parse(b.payload), i.observed) } else { need(['price', 'title'].includes(b.op), 'USE_ORDER'); settled(c, b.connection, b.op, JSON.parse(b.payload)) } c.add("UPDATE outbox SET state='confirmed',receipt=? WHERE id=?", i.evidence, b.id) }
  },
  'connection.retry': { roles: ['channels'], place: (i, c) => shopAt(c, i.id), input: { id, reason: s() }, async run(c, i) { const x = await connection(c, i.id); need(!(await stopped(c, x.pool)), 'POOL_CONFLICT'); c.add("UPDATE outbox SET next_at=?,state=CASE WHEN receipt='conflict' AND ? THEN 'manual' ELSE 'queued' END WHERE connection=? AND state IN ('unknown','blocked','dead') AND receipt<>'superseded'", c.now, ['limited', 'monitored'].includes(x.mode) ? 0 : 1, i.id); if (['limited', 'monitored'].includes(x.mode)) c.add("UPDATE inbox SET state='new',at=? WHERE connection=? AND kind='order' AND state='review'", c.now, i.id) } },
  'oversell.resolve': { roles: ['manager', 'channels'], input: { id, reason: s() }, async run(c, i) { const v = await c.db.must('OVERSELL', "SELECT * FROM oversell WHERE id=? AND entity=? AND state='open'", i.id, c.entity); c.at(v.location, 'manager', 'channels'); const { pickLots } = await import('../policy.ts'), got = await pickLots(c.db, c.entity, v.sku, v.location, v.qty, c.now); need(!got.short, 'SHORT'); // Two lines of one product can both be short. The bottles go to the one that misses this many.
    const missing = "(x.qty-x.fulfilled-x.cancelled-COALESCE((SELECT sum(h.qty) FROM hold h WHERE h.line=x.id AND h.state IN ('held','picked')),0))"
    const l = await c.db.must('LINE', `SELECT x.id FROM order_line x WHERE x.order_id=?1 AND x.sku=?2 AND ${missing}>=?3 ORDER BY ${missing}<>?3,x.id LIMIT 1`, v.order_id, v.sku, v.qty), { move } = await import('../books.ts'); for (const p of got.picks) { move(c, p.lot, p.qty, [v.location, 'available'], [v.location, 'reserved'], 'oversell', v.order_id); c.add("INSERT INTO hold(id,entity,order_id,line,lot,location,qty,state,parcel) VALUES(?,?,?,?,?,?,?,'held',NULL)", newId('h'), c.entity, v.order_id, l.id, p.lot, v.location, p.qty) }
    c.guard('OVERSELL', "EXISTS(SELECT 1 FROM oversell WHERE id=? AND state='open')", v.id); c.guard('OVERSELL', `(SELECT ${missing} FROM order_line x WHERE x.id=?)>=0`, l.id); c.add("UPDATE oversell SET state='resolved',owner=? WHERE id=?", c.actor.person, v.id) } },

  'import.stage': {
    roles: ['channels'], place: (i, c) => shopAt(c, i.connection), input: { connection: id, csv: s(120000) },
    async run(c, i) {
      const conn = await connection(c, i.connection); need(conn.mode !== 'disabled', 'CONNECTION_DISABLED')
      const rows = parseOrders(i.csv), b = newId('im'), print = await sha(i.csv)
      const before = await c.db.one("SELECT b.id,b.state,b.digest,EXISTS(SELECT 1 FROM import_row r WHERE r.batch=b.id AND r.outcome LIKE 'held:%' AND r.outcome NOT IN ('held:COLUMNS','held:IDENTIFIER','held:NUMBER','held:REVISION','held:STATUS','held:WRONG_SHOP','held:CURRENCY')) held FROM import_batch b WHERE b.entity=? AND b.connection=? AND b.kind='orders' AND substr(b.digest,1,?)=? AND b.state<>'rejected' ORDER BY b.at DESC,length(b.digest) DESC,b.digest DESC LIMIT 1", c.entity, conn.id, print.length, print)
      // The same file may come back after its last run held orders for a reason outside the file. Otherwise it is a repeat.
      if (before && !(before.state === 'applied' && before.held)) return { id: before.id, state: before.state, repeat: true }
      const digest = before ? `${print}:${b}` : print
      const maps = new Map((await c.db.all("SELECT item||'/'||variation k,sku,state,pickup_point FROM listing WHERE connection=?", conn.id)).map(x => [x.k, x])), seen = new Map((await c.db.all("SELECT ext_order||'/'||ext_line k,fingerprint,state,revision FROM ext_line WHERE entity=? AND namespace=? AND shop=?", c.entity, conn.namespace, conn.shop)).map(x => [x.k, x]))
      const local = new Map<string, string>()
      const judged = rows.map(r => {
        if (r.error) return { ...r, verdict: r.error }; const x = r.body!, l = x.line, k = x.ext + '/' + l.line, fp = JSON.stringify([conn.origin, l.item, l.variation, l.units, l.amount, x.currency])
        if (x.route !== conn.route || x.shop !== conn.shop) return { ...r, verdict: 'WRONG_SHOP' }; if (x.currency !== c.actor.currency) return { ...r, verdict: 'CURRENCY' }
        const m = maps.get(l.item + '/' + l.variation); if (!m || m.state !== 'mapped') return { ...r, verdict: 'UNMAPPED' }; if (conn.provider === 'blibli' && (!l.pickup || l.pickup !== m.pickup_point)) return { ...r, verdict: 'PICKUP_POINT' }
        const was = seen.get(k); if (l.status === 'cancelled') return { ...r, verdict: 'cancel' }; if ((was && was.fingerprint !== fp) || (local.has(k) && local.get(k) !== fp)) return { ...r, verdict: 'CONFLICT' }; if (was || local.has(k)) return { ...r, verdict: 'duplicate' }; local.set(k, fp); return { ...r, verdict: 'new' }
      })
      c.add("INSERT INTO import_batch(id,entity,connection,kind,digest,state,rows,person,at) VALUES(?,?,?,'orders',?,'staged',?,?,?)", b, c.entity, conn.id, digest, rows.length, c.actor.person, c.now)
      judged.forEach((r, n) => c.add('INSERT INTO import_row(batch,n,grp,body,verdict) VALUES(?,?,?,?,?)', b, n + 1, r.grp, JSON.stringify(r.body), r.verdict))
      const totals: Record<string, number> = {}; judged.forEach(r => { totals[r.verdict] = (totals[r.verdict] ?? 0) + 1 }); return { id: b, state: 'staged', totals }
    }
  },
  'import.reject': { roles: ['channels'], place: async (i, c) => shopAt(c, (await c.db.one('SELECT connection FROM import_batch WHERE id=? AND entity=?', i.id, c.entity))?.connection ?? ''), input: { id, reason: s() }, async run(c, i) { await c.db.must('IMPORT', "SELECT 1 FROM import_batch WHERE id=? AND entity=? AND state='staged'", i.id, c.entity); c.guard('IMPORT', staged, i.id); c.add("UPDATE import_batch SET state='rejected' WHERE id=?", i.id) } },

  'statement.import': {
    roles: ['finance', 'channels'], wide: true, input: { connection: id, ext: id, day, declared: int(-10000000000), lines: list(obj({ order: id, line: opt(id, ''), kind: s(40), amount: int(-10000000000) }), 1200, 1) },
    async run(c, i) {
      const conn = await connection(c, i.connection), digest = await sha(JSON.stringify([i.day, i.declared, i.lines])), all = await c.db.all('SELECT * FROM statement WHERE entity=? AND connection=? AND ext=? ORDER BY rev', c.entity, conn.id, i.ext)
      const again = all.find(x => x.digest === digest); if (again) return { id: again.id, repeat: true }
      // A paper or its correction can name a day of a month that is closed by now. It is then booked today and names that month.
      const [booked, link] = i.day > marketDay(c) ? [i.day, {}] : await bankDay(c, i.day)
      const prev = all.find(x => x.state === 'current'), st = newId('sm'), net = i.lines.reduce((a: number, l: Row) => a + l.amount, 0), rec = 'receivable:' + conn.origin
      const orders = new Map((await c.db.all('SELECT DISTINCT e.ext_order,e.order_id,o.total FROM ext_line e JOIN orders o ON o.id=e.order_id WHERE e.entity=?1 AND e.namespace=?2 AND e.shop=?3 AND e.origin=?4 AND e.ext_order IN (SELECT json_extract(value,\'$.order\') FROM json_each(?5))', c.entity, conn.namespace, conn.shop, conn.origin, JSON.stringify(i.lines))).map(x => [x.ext_order, x]))
      const total: Record<string, number> = {}, put = (a: string, n: number) => { total[a] = (total[a] ?? 0) + n }
      // Money that came in for the earlier paper is not asked for again, and its open differences make room for the ones of this paper.
      if (prev) { c.add("UPDATE statement SET state='superseded' WHERE id=?", prev.id); c.add("UPDATE bank_match SET target=? WHERE kind='statement' AND target=?", st, prev.id); c.add("UPDATE variance SET state='explained',note='Restated' WHERE entity=? AND kind='statement_line' AND state='open' AND ref IN (SELECT ?||n FROM statement_line WHERE statement=?)", c.entity, `${conn.id}:${i.ext}:`, prev.id) }
      c.add("INSERT INTO statement(id,entity,connection,ext,rev,digest,currency,net,declared,day,state) VALUES(?,?,?,?,?,?,?,?,?,?,'current')", st, c.entity, conn.id, i.ext, (prev?.rev ?? 0) + 1, digest, c.actor.currency, net, i.declared, i.day)
      if (prev) c.add('UPDATE bank_offset SET target=? WHERE target=?', st, prev.id)
      const paidBefore = new Set((await c.db.all("SELECT DISTINCT l.order_id FROM statement_line l JOIN statement s ON s.id=l.statement WHERE s.entity=? AND s.connection=? AND s.state='current' AND s.ext<>? AND l.order_id IS NOT NULL", c.entity, conn.id, i.ext)).map(x => x.order_id))
      // An order that was called off shows its price and the same money back. Nothing was sold and nothing came back, so that refund only undoes the price.
      const called = [...new Set(i.lines.filter((l: Row) => l.kind === 'refund' && l.amount < 0 && orders.has(l.order)).map((l: Row) => orders.get(l.order)!.order_id))]
      const unsent = new Map((called.length ? await c.db.all(`SELECT v.value id,(SELECT sum(l.net*l.fulfilled/l.qty) FROM order_line l WHERE l.order_id=v.value) sent,(SELECT sum(l.net) FROM order_line l WHERE l.order_id=v.value) whole,
        COALESCE((SELECT sum(CASE WHEN x.kind='item_gross' OR x.kind='platform_reimbursement' AND x.state='matched' THEN x.amount ELSE x.back END) FROM statement_line x JOIN statement s ON s.id=x.statement WHERE x.order_id=v.value AND s.state='current' AND NOT (s.connection=?2 AND s.ext=?3)),0) had FROM json_each(?1) v`, JSON.stringify(called), conn.id, i.ext) : []).map(x => [x.id as string, x]))
      if (called.length) c.guard('STALE', 'NOT EXISTS(SELECT 1 FROM json_each(?) v WHERE (SELECT sum(l.net*l.fulfilled/l.qty) FROM order_line l WHERE l.order_id=v.value->>0)<>v.value->>1)', JSON.stringify([...unsent.values()].map(x => [x.id, x.sent])))
      const gross = new Map<string, number>(), rows: any[][] = [], gaps: any[][] = []; for (const l of i.lines) if (l.kind === 'item_gross') gross.set(l.order, (gross.get(l.order) ?? 0) + l.amount)
      const undo = new Map<string, number>(); for (const [ext, o] of orders) {
        const u = unsent.get(o.order_id); if (!u) continue
        let priced = u.had, refunded = 0; for (const l of i.lines) if (l.order === ext) { if (l.kind === 'item_gross' || l.kind === 'platform_reimbursement' && (gross.get(ext) ?? 0) + l.amount <= o.total) priced += l.amount; if (l.kind === 'refund') refunded -= l.amount }
        undo.set(ext, Math.max(0, Math.min(refunded, priced - u.sent, u.whole - u.sent)))
      }
      i.lines.forEach((l: Row, n: number) => {
        const o = orders.get(l.order), back = l.kind === 'refund' && l.amount < 0 ? Math.min(-l.amount, undo.get(l.order) ?? 0) : 0; let state = 'matched', note = o && paidBefore.has(o.order_id) ? 'late adjustment' : '', acct = feeAccounts[l.kind]
        if (l.kind === 'item_gross') acct = rec
        if (l.kind === 'platform_reimbursement') if (o && (gross.get(l.order) ?? 0) + l.amount <= o.total) acct = rec; else { acct = 'suspense'; state = 'open'; note = 'Subsidy already inside the gross amount' }
        if (!acct) { acct = 'suspense'; state = 'open'; note = 'Unknown line type' } if (!o) { state = 'open'; note ||= 'Order not found' }
        if (back) { undo.set(l.order, undo.get(l.order)! - back); put(rec, back); note = 'Never sent' }
        put(acct, -l.amount - back); rows.push([n + 1, l.order, l.line, l.kind, l.amount, o?.order_id ?? null, state, note, -back]); if (state === 'open') gaps.push([newId('va'), `${conn.id}:${i.ext}:${n + 1}`, l.amount, note])
      })
      // One statement for all lines: a report of a busy month has more of them than one request may send one by one.
      c.add(`INSERT INTO statement_line(statement,n,ext_order,ext_line,kind,amount,order_id,state,note,back) SELECT ?1,${[0, 1, 2, 3, 4, 5, 6, 7, 8].map(k => `json_extract(value,'$[${k}]')`).join(',')} FROM json_each(?2)`, st, JSON.stringify(rows))
      if (gaps.length) c.add("INSERT INTO variance(id,entity,kind,ref,amount,currency,state,note,due,at,day) SELECT json_extract(value,'$[0]'),?1,'statement_line',json_extract(value,'$[1]'),json_extract(value,'$[2]'),?2,'open',json_extract(value,'$[3]'),CAST(?3 AS INTEGER),CAST(?4 AS INTEGER),?5 FROM json_each(?6) WHERE true ON CONFLICT(entity,kind,ref) DO UPDATE SET amount=excluded.amount,state='open',note=excluded.note,day=excluded.day", c.entity, c.actor.currency, c.now + 7 * 86400000, c.now, booked, JSON.stringify(gaps))
      put('clearing:marketplace', net)
      if (prev) {
        // What a person moved while explaining a line goes back too, because the line is judged afresh.
        for (const x of await c.db.all(`SELECT jl.account,sum(jl.amount) n FROM journal j JOIN journal_line jl ON jl.journal=j.id WHERE j.entity=?1 AND (j.ref IN (SELECT 'statement:'||id FROM statement WHERE entity=?1 AND connection=?2 AND ext=?3) OR j.id IN (${explained})) GROUP BY jl.account`, c.entity, conn.id, i.ext)) put(x.account, -x.n)
        const moved = await c.db.one(`SELECT count(*) n FROM (${explained})`, c.entity, conn.id, i.ext); c.guard('STALE', `(SELECT count(*) FROM (${explained}))=?4`, c.entity, conn.id, i.ext, moved!.n)
      }
      post(c, booked, 'statement:' + st, prev ? 'Restated payout difference' : 'Marketplace payout', Object.entries(total), link)
      if (net !== i.declared) variance(c, 'statement_net', `${conn.id}:${i.ext}`, i.declared - net, 'Declared net differs from its lines', booked); else c.add("UPDATE variance SET state='explained',note='Restated' WHERE entity=? AND kind='statement_net' AND ref=?", c.entity, `${conn.id}:${i.ext}`)
      c.object = st; return { id: st, net, difference: i.declared - net, rev: (prev?.rev ?? 0) + 1 }
    }
  },
  'bank.import': {
    roles: ['finance'], wide: true, input: { account: id, rows: list(obj({ reference: s(160), amount: int(-10000000000), day }), 200, 1) },
    // A bank writes the same words on every monthly fee, so a line is the same one only if its day and amount agree too. The first line keeps the plain reference. Others get a hidden tail with their day, amount and count, which is the same each time the file is loaded.
    async run(c, i) {
      // A line stays for good, so a year typed wrong is refused here. A bank may name a day a little ahead.
      const last = new Date(Date.parse(marketDay(c)) + 31 * 86400000).toISOString().slice(0, 10); need(i.rows.every((r: Row) => r.day <= last), 'FUTURE_DAY')
      const had = await c.db.all('SELECT reference,amount,day FROM bank_entry WHERE entity=?1 AND account=?2 AND reference IN (SELECT value FROM json_each(?3))', c.entity, i.account, JSON.stringify(i.rows.map((r: Row) => r.reference))), plain = new Map(had.map(x => [x.reference as string, x.day + TAIL + x.amount])), seen = new Map<string, number>()
      const rows = i.rows.map((r: Row): Row => { need(r.amount, 'AMOUNT', 400); const body = r.day + TAIL + r.amount, line = r.reference + TAIL + body, n = (seen.get(line) ?? 0) + 1; seen.set(line, n); if (!plain.has(r.reference)) plain.set(r.reference, body); return { ...r, reference: n === 1 && plain.get(r.reference) === body ? r.reference : line + TAIL + n } }), all = JSON.stringify(rows)
      const kept = (await c.db.one('SELECT count(*) n FROM bank_entry WHERE entity=?1 AND account=?2 AND reference IN (SELECT value->>\'reference\' FROM json_each(?3))', c.entity, i.account, all))!.n as number
      for (const r of rows) c.add("INSERT INTO bank_entry(id,entity,account,reference,amount,currency,day,state) VALUES(?,?,?,?,?,?,?,'open') ON CONFLICT(entity,account,reference) DO NOTHING", newId('be'), c.entity, i.account, r.reference, r.amount, c.actor.currency, r.day)
      // Someone else loaded another line under the plain reference meanwhile. The next try sees it.
      c.guard('STALE', "NOT EXISTS(SELECT 1 FROM json_each(?3) r LEFT JOIN bank_entry b ON b.entity=?1 AND b.account=?2 AND b.reference=r.value->>'reference' WHERE b.id IS NULL OR b.amount<>r.value->>'amount' OR b.day<>r.value->>'day')", c.entity, i.account, all)
      c.object = i.account; return { added: rows.length - kept, kept }
    }
  },
  'bank.match': {
    roles: ['finance'], wide: true, input: { bank: id, targets: list(obj({ kind: oneOf('statement', 'tender'), id, amount: int(-10000000000) }), 500), fee: opt(int(), 0), note: opt(s(200), '') },
    async run(c, i) {
      const b = await c.db.must('BANK', "SELECT * FROM bank_entry WHERE id=? AND entity=? AND state='open'", i.bank, c.entity), acc: Record<string, number> = {}; let sum = 0
      need(!i.fee || i.note, 'NOTE', 400)
      // Money the bank took has no payment behind it. It is a stated charge, never a guess.
      need(i.targets.length || b.amount < 0, 'TARGET', 400)
      // A day of QRIS sales can stand behind one line, so all payments are read and written together.
      need(new Set(i.targets.map((t: Row) => t.kind + t.id)).size === i.targets.length, 'TWICE', 400); const all = JSON.stringify(i.targets)
      const known = new Map((await c.db.all(`SELECT 'statement' of,s.id,s.net amount,'marketplace' kind FROM json_each(?2) v CROSS JOIN statement s ON s.id=v.value->>'id' WHERE v.value->>'kind'='statement' AND s.entity=?1 AND s.state='current'
        UNION ALL SELECT 'tender',t.id,t.amount,t.kind FROM json_each(?2) v CROSS JOIN tender t ON t.id=v.value->>'id' WHERE v.value->>'kind'='tender' AND t.entity=?1 AND t.state='confirmed' AND t.kind NOT IN ('cash','gift_value')`, c.entity, all)).map(x => [x.of + x.id, x]))
      for (const t of i.targets) { const x = known.get(t.kind + t.id); need(x, 'TARGET', 404); need(t.amount > 0 || t.amount && t.kind === 'statement', 'AMOUNT', 400); t.whole = x.amount; acc['clearing:' + x.kind] = (acc['clearing:' + x.kind] ?? 0) - t.amount; sum += t.amount }
      if (i.targets.length) { c.add("INSERT INTO bank_match(bank,kind,target,amount) SELECT ?1,value->>'kind',value->>'id',value->>'amount' FROM json_each(?2) WHERE value->>'amount'>0", b.id, all); if (i.targets.some((t: Row) => t.amount < 0)) c.add("INSERT INTO bank_offset(bank,target,amount) SELECT ?1,value->>'id',-(value->>'amount') FROM json_each(?2) WHERE value->>'amount'<0", b.id, all); c.guard('OVER_MATCHED', `NOT EXISTS(SELECT 1 FROM json_each(?1) v WHERE CASE WHEN v.value->>'kind'='tender' THEN (SELECT sum(m.amount) FROM bank_match m WHERE m.kind='tender' AND m.target=v.value->>'id')>v.value->>'whole' ELSE EXISTS(SELECT 1 FROM statement s WHERE s.id=v.value->>'id' AND CASE WHEN v.value->>'amount'>0 THEN ${banked}>s.net ELSE ${banked}<s.net END) END)`, JSON.stringify(i.targets)); c.guard('STALE', "NOT EXISTS(SELECT 1 FROM json_each(?1) v JOIN statement s ON s.id=v.value->>'id' WHERE v.value->>'kind'='statement' AND s.state<>'current')", all) }
      const gap = sum - i.fee - b.amount
      // An unexplained gap keeps the bank line open.
      need(!gap, 'BANK_DIFFERENCE', 409, { difference: gap })
      const [day, link] = await bankDay(c, b.day)
      c.guard('BANK', "EXISTS(SELECT 1 FROM bank_entry WHERE id=? AND state='open')", b.id); c.add("UPDATE bank_entry SET state='matched' WHERE id=?", b.id); post(c, day, await bankRef(c, b.id), 'Bank clearance', [['bank', b.amount], ['fees:merchant', i.fee], ...Object.entries(acc)], link); c.object = b.id
    }
  },
  'variance.explain': { roles: ['finance', 'manager'], wide: true, input: { id, note: s(300), account: opt(oneOf('fees:service', 'fees:carrier', 'fees:commission', 'write_off', 'receivable:dispute')) }, async run(c, i) { const v = await c.db.must('VARIANCE', "SELECT * FROM variance WHERE id=? AND entity=? AND state='open'", i.id, c.entity); c.guard('VARIANCE', "EXISTS(SELECT 1 FROM variance WHERE id=? AND state='open' AND amount=?)", v.id, v.amount); c.add("UPDATE variance SET state='explained',owner=?,note=? WHERE id=?", c.actor.person, i.note, v.id); if (v.kind === 'statement_line' && i.account) { need(c.has('finance'), 'FORBIDDEN', 403); const [conn, n] = [v.ref.slice(0, v.ref.indexOf(':')), v.ref.slice(v.ref.lastIndexOf(':') + 1)]
    const l = await c.db.must('VARIANCE', "SELECT l.kind,l.note,n.origin FROM statement s JOIN statement_line l ON l.statement=s.id AND l.n=CAST(?4 AS INTEGER) JOIN connection n ON n.id=s.connection WHERE s.entity=?1 AND s.connection=?2 AND s.ext=?3 AND s.state='current'", c.entity, conn, v.ref.slice(conn.length + 1, -n.length - 1), n), from = seat(l, l.origin)
    // A corrected paper can open the same line again, so one line may be explained more than once.
    if (from !== i.account) post(c, marketDay(c), `explain:${v.id}:${newId('x')}`, 'Reviewed payout line', [[from, v.amount], [i.account, -v.amount]]) } } },
  /** A wrong answer: the difference waits again under its first name, and what the answer moved goes back. In a closed month nothing moves, both then belong to this one. A paper that was corrected since has its own differences. */
  'variance.reopen': {
    roles: ['finance'], wide: true, step: true, input: { id, reason: s() },
    async run(c, i) {
      const v = await c.db.must('VARIANCE', "SELECT id,kind,ref FROM variance WHERE id=? AND entity=? AND state='explained' AND kind IN ('statement_line','statement_net')", i.id, c.entity), cut = v.ref.indexOf(':'), ext = v.ref.slice(cut + 1, v.kind === 'statement_line' ? v.ref.lastIndexOf(':') : undefined)
      const paper = await c.db.must('VARIANCE', "SELECT id FROM statement WHERE entity=? AND connection=? AND ext=? AND state='current'", c.entity, v.ref.slice(0, cut), ext), a = await c.db.must('VARIANCE', answers, c.entity, paper.id, v.id), today = marketDay(c)
      c.guard('VARIANCE', "EXISTS(SELECT 1 FROM variance WHERE id=? AND state='explained' AND amount=?)", v.id, a.amount); c.guard('STALE', "EXISTS(SELECT 1 FROM statement WHERE id=? AND state='current')", paper.id); c.object = v.id
      const [day] = a.day && a.day <= today ? await bankDay(c, a.day) : [a.day || today]; c.add("UPDATE variance SET state='open',owner='',note=?,due=?,day=? WHERE id=?", a.was, c.now + 7 * 86400000, day, v.id)
      if (a.entry) {
        const e = await c.db.all('SELECT j.day,j.original_ym,l.account,l.amount FROM journal j JOIN journal_line l ON l.journal=j.id WHERE j.id=? ORDER BY l.n', a.entry), [on, link] = await bankDay(c, e[0]!.day)
        post(c, on, `explain:${v.id}:${newId('x')}`, 'Payout line opened again', e.map((l): [string, number] => [l.account, -l.amount]), { reverses: a.entry, original: e[0]!.original_ym ?? link.original })
      }
    }
  }
})
export function confirmAllocation(c: Ctx, p: Row, qty: number) {
  // Sales since the intent already lowered target, so the confirmed figure never rises above what was asked for.
  c.add('UPDATE allocation SET confirmed=?,updated=? WHERE entity=? AND sku=? AND location=? AND slice=?', qty, c.now, c.entity, p.sku, p.location, p.slice)
}
/** Apply a staged file one external order at a time. Each order commits alone; failures stay visible on their rows. */
export async function applyImport(env: Ctx['env'], actor: Actor, batch: string, now: number, limit = 3) {
  const c0 = new Ctx(env, actor, now); need(c0.has('channels'), 'FORBIDDEN', 403)
  const b = await c0.db.must('IMPORT', "SELECT * FROM import_batch WHERE id=? AND entity=? AND state='staged'", batch, actor.entity), conn = await connection(c0, b.connection); c0.at(conn.location, 'channels')
  const rows = await c0.db.all("SELECT * FROM import_row WHERE batch=? AND outcome='' ORDER BY n", batch), groups = [...new Set(rows.map(r => r.grp))]
  for (const g of groups.slice(0, limit)) {
    const mine = rows.filter(r => r.grp === g), broken = mine.find(r => !['new', 'duplicate', 'cancel'].includes(r.verdict)), c = new Ctx(env, actor, now); let outcome: string
    if (broken || g === '?') outcome = 'held:' + (broken?.verdict ?? 'IDENTIFIER')
    else {
      const parts = mine.map(r => JSON.parse(r.body)), lines = new Map<string, ExtLine>(); for (const p of parts) { const old = lines.get(p.line.line); if (!old || p.line.revision > old.revision || p.line.status === 'cancelled') lines.set(p.line.line, p.line) }
      try {
        // A colleague can reject the file between two orders. What is left of it stays out.
        c.guard('IMPORT', staged, batch); const r = await ingest(c, conn, { ext: parts[0].ext, origin: conn.origin, currency: parts[0].currency, lines: [...lines.values()] })
        outcome = r.accepted ? (r.short ? 'accepted:oversell' : 'accepted') : r.cancelled ? 'cancelled' : r.stale ? 'stale' : 'duplicate'
        c.add('INSERT INTO audit(id,at,entity,person,op,object,detail) VALUES(?,?,?,?,?,?,?)', newId('a'), now, actor.entity, actor.person, 'import.order', r.id ?? '', JSON.stringify({ batch, outcome }))
        c.add("UPDATE import_row SET outcome=? WHERE batch=? AND grp=?", outcome, batch, g); await c.db.batch(c.stmts); continue
      } catch (e) { if (!(e instanceof Fail) || e.code === 'IMPORT') throw e; outcome = 'held:' + e.code }
    }
    const halt = new Ctx(env, actor, now); halt.guard('IMPORT', staged, batch); await stopWrites(halt, conn, outcome.slice(5))
    if (g !== '?') halt.add("INSERT INTO inbox(connection,event,kind,ref,revision,state,at) VALUES(?,?,'order',?,0,'review',?) ON CONFLICT(connection,event) DO UPDATE SET state='review',at=excluded.at", conn.id, `held:${g.split('/')[2]}:${outcome.slice(5)}`, g.split('/')[2], now)
    await c0.db.batch([...halt.stmts, c0.db.q('UPDATE import_row SET outcome=? WHERE batch=? AND grp=?', outcome, batch, g)])
  }
  const left = groups.length - Math.min(limit, groups.length)
  if (!left) await c0.db.batch([c0.db.q("UPDATE import_batch SET state='applied' WHERE id=? AND state='staged'", batch), c0.db.q('UPDATE connection SET last_try=?,last_ok=? WHERE id=?', now, now, conn.id)])
  return { remaining: left, outcomes: await c0.db.all('SELECT outcome,count(*) n FROM import_row WHERE batch=? GROUP BY outcome', batch) }
}
