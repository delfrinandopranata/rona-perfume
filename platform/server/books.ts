// Stock and money postings shared by every sales path.
import { owing } from './owing.ts'
import { bp, need, newId, sha, mac, DAY, localDay } from './core.ts'
import type { Row } from './core.ts'
import type { Ctx } from './bus.ts'
import { numberSql } from './bus.ts'
import { lotPicker, quoteGuards, releasedGuard } from './policy.ts'
import type { QuoteLine } from './policy.ts'

export function move(c: Ctx, lot: string, qty: number, from: [string, string] | null, to: [string, string], reason: string, ref: string) {
  c.add('INSERT INTO movement(entity,lot,qty,from_loc,from_bucket,to_loc,to_bucket,reason,ref,person,at) VALUES(?,?,?,?,?,?,?,?,?,?,?)', c.entity, lot, qty, from?.[0] ?? null, from?.[1] ?? null, to[0], to[1], reason, ref, c.actor.person, c.now)
}
/** Units in quarantine or recall that belong to an open return. Their cost is still in cogs, so only rma.close may move them. Params: entity, lot, location */
const RETURNS = "COALESCE((SELECT sum(r.qty) FROM rma r WHERE r.entity=? AND r.lot=? AND r.state='received' AND EXISTS(SELECT 1 FROM movement m WHERE m.entity=r.entity AND m.ref=r.id AND m.reason='return' AND m.to_loc=?)),0)"
const TESTERS = "COALESCE((SELECT count(*) FROM tester x WHERE x.entity=? AND x.lot=? AND x.location=? AND x.state='open'),0)"
const HELD = 'COALESCE((SELECT qty FROM stock WHERE entity=? AND lot=? AND location=? AND bucket=?),0)'
/** Run after the movement: what is left must still cover open returns, and in recall the open testers too. */
export function keepSpoken(c: Ctx, lot: string, location: string, bucket: string) {
  if (bucket !== 'quarantine' && bucket !== 'recall') return
  const at = [c.entity, lot, location]
  c.guard('RETURN_OPEN', `${HELD}>=${RETURNS}`, ...at, bucket, ...at)
  if (bucket === 'recall') c.guard('TESTER_OPEN', `${HELD}>=${RETURNS}+${TESTERS}`, ...at, bucket, ...at, ...at)
}
/** Discretionary uses of stock may not eat into units another channel can still sell. Run after the movement. */
export function keepPromised(c: Ctx, sku: string, location: string, own = '') {
  c.guard('ALLOCATED', 'COALESCE((SELECT qty FROM free_stock WHERE entity=?1 AND location=?2 AND sku=?3),0)>=COALESCE((SELECT sum(exposure) FROM allocation WHERE entity=?1 AND location=?2 AND sku=?3 AND slice<>?4),0)', c.entity, location, sku, own)
}
/** How many units of each product may still leave a place, by the same rule. Only products with units kept for a channel are named. */
export const roomAt = async (c: Ctx, location: string) => Object.fromEntries((await c.db.all('SELECT a.sku,max(0,COALESCE((SELECT qty FROM free_stock f WHERE f.entity=a.entity AND f.location=a.location AND f.sku=a.sku),0)-sum(a.exposure)) n FROM allocation a WHERE a.entity=? AND a.location=? AND a.exposure>0 GROUP BY a.sku', c.entity, location)).map(r => [r.sku, r.n])) as Record<string, number>
/** Positive amounts are debits. The unique ref makes every business event post once. */
export function post(c: Ctx, day: string, ref: string, memo: string, lines: [string, number][], link: { reverses?: string; original?: string } = {}) {
  const real = lines.filter(l => l[1] !== 0)
  if (!real.length) return
  need(real.every(l => Number.isSafeInteger(l[1])) && real.reduce((a, l) => a + l[1], 0) === 0, 'UNBALANCED')
  const id = newId('j')
  c.add('INSERT INTO journal(id,entity,day,ref,memo,reverses,original_ym,at) VALUES(?,?,?,?,?,?,?,?)', id, c.entity, day, ref, memo, link.reverses ?? null, link.original ?? null, c.now)
  real.forEach(([a, n], i) => c.add('INSERT INTO journal_line(journal,n,account,amount,currency) VALUES(?,?,?,?,?)', id, i + 1, a, n, c.actor.currency))
}
/** Lots by id in one read, so a long basket stays inside the Free limit on database calls. */
const lotsOf = async (c: Ctx, holds: Row[]) => new Map((await c.db.all('SELECT * FROM lot WHERE entity=? AND id IN (SELECT value FROM json_each(?))', c.entity, JSON.stringify(holds.map(h => h.lot)))).map(l => [l.id as string, l]))
/** What a consignment sale leaves for the supplier: the agreed unit cost, or the sale before tax less Rona's commission. */
export function owed(l: Row, qty: number, net: number) {
  if (!l.commission_bp) return { amount: l.unit_cost * qty, gross: 0, commission: 0 }
  const commission = bp(net, l.commission_bp); return { amount: net - commission, gross: net, commission }
}
/** Consigned goods go back to their owner only inside the agreed window. */
export const returnable = (c: Ctx, l: Row) => need(l.ownership !== 'consignment' || l.return_by === null || l.return_by > c.now, 'RETURN_WINDOW')
/** How long after it was asked for a return can still be brought in. */
export const RETURN_LIFE = 90 * DAY
/** How long after a sale in a store the customer can still ask for its points. */
export const JOIN_LIFE = 30 * DAY
/** The profile that holds a customer's points today, or null once the person had their data erased. */
export async function memberOf(c: Ctx, customer: string) {
  const x = await c.db.one('WITH RECURSIVE m(id,into_id,n) AS (SELECT id,merged_into,0 FROM customer WHERE id=?1 AND entity=?2 UNION ALL SELECT x.id,x.merged_into,n+1 FROM customer x JOIN m ON x.id=m.into_id WHERE x.entity=?2 AND n<20) SELECT m.id,x.state FROM m JOIN customer x ON x.id=m.id ORDER BY m.n DESC LIMIT 1', customer, c.entity)
  if (!x || x.state === 'erased') return null
  // A merge or an erasure at this moment would leave the points where nobody finds them.
  c.guard('STALE', "EXISTS(SELECT 1 FROM customer WHERE id=? AND state='active')", x.id); return x.id as string
}
export async function order(c: Ctx, id: string) { return c.db.must('ORDER', 'SELECT * FROM orders WHERE id=? AND entity=?', id, c.entity) }
/** The store an order belongs to. */
export const orderAt = async (c: Ctx, id: string) => (await c.db.one('SELECT location FROM orders WHERE id=? AND entity=?', id, c.entity))?.location as string | undefined
/** Move an order forward only from the version that was read. */
export function bump(c: Ctx, o: Row, sets: Record<string, any> = {}) {
  const k = Object.keys(sets)
  c.guard('ORDER_CHANGED', 'EXISTS(SELECT 1 FROM orders WHERE id=? AND version=?)', o.id, o.version)
  c.add(`UPDATE orders SET version=version+1${k.map(x => `,${x}=?`).join('')} WHERE id=?`, ...k.map(x => sets[x]), o.id)
  c.revision = o.version + 1
}
export interface NewOrder {
  channel: string; origin: string; location: string; fulfil: 'pickup' | 'delivery' | 'counter' | 'marketplace'; lines: QuoteLine[]; total: number; tax: number; fee: number; pay: 'unpaid' | 'external' | 'paid'
  expires?: number; customer?: string | null; lookup?: string; gift?: Row; exchangeOf?: string; slice: string; allowShort?: boolean; benefit?: Row | null; skipRelease?: boolean; ready?: number
}
/** Reserve exact lots, freeze prices and write the order in one batch. Returns ids; the caller commits. */
export async function placeOrder(c: Ctx, n: NewOrder) {
  const id = newId('or'), loc = await c.location(n.location), out: Row[] = [], holds: Row[] = []
  const pick = await lotPicker(c.db, c.entity, n.lines.map(l => l.sku), n.location, c.now)
  let short = 0
  c.number('R')
  c.add(`INSERT INTO orders(id,entity,number,channel,origin,location,fulfil,day,currency,total,tax,fee,state,pay,customer,lookup_hash,ready_at,expires,gift,person,exchange_of,at) VALUES(?,?,${numberSql('R')},?,?,?,?,?,?,?,?,?,'open',?,?,?,?,?,?,?,?,?)`,
    id, c.entity, c.entity, n.channel, n.origin, n.location, n.fulfil, localDay(loc.tz, c.now), c.actor.currency, n.total, n.tax, n.fee, n.pay, n.customer ?? null, n.lookup ?? null, n.ready ?? null, n.expires ?? null, n.gift ? JSON.stringify(n.gift) : null, c.actor.person, n.exchangeOf ?? null, c.now)
  if (!n.skipRelease) c.stmts.push(...quoteGuards(c.db, c.entity, n.location, n.channel, n.lines, c.now))
  for (const l of n.lines) {
    const line = newId('ol')
    if (!n.skipRelease) c.stmts.push(releasedGuard(c.db, l.sku, c.entity, n.channel, c.actor.market, c.now))
    c.add('INSERT INTO order_line(id,entity,order_id,sku,qty,unit,discount,net,tax,snapshot) VALUES(?,?,?,?,?,?,?,?,?,?)', line, c.entity, id, l.sku, l.qty, l.unit, l.discount + l.credit, l.net, l.tax, JSON.stringify({ code: l.code, name: l.name, price: l.price, taxRule: l.taxRule, parts: l.parts, credit: l.credit }))
    const got = pick(l.sku, l.qty)
    if (got.short && !n.allowShort) need(false, 'SHORT', 409, { sku: l.sku, short: got.short })
    for (const p of got.picks) {
      move(c, p.lot, p.qty, [n.location, 'available'], [n.location, 'reserved'], 'reserve', id)
      c.guard('LOT_HELD', "(SELECT state FROM lot WHERE id=?)='released'", p.lot)
      const h = newId('h'); holds.push({ id: h, line, lot: p.lot, location: n.location, qty: p.qty, state: 'held' })
      c.add("INSERT INTO hold(id,entity,order_id,line,lot,location,qty,state,parcel) VALUES(?,?,?,?,?,?,?,'held',NULL)", h, c.entity, id, line, p.lot, n.location, p.qty)
    }
    const taken = l.qty - got.short
    if (taken) {
      c.add('UPDATE allocation SET target=max(0,target-?1),confirmed=max(0,confirmed-?1),was=CASE WHEN was-?1>max(0,target-?1) THEN CAST(was-?1 AS INTEGER) END,updated=?2 WHERE entity=?3 AND sku=?4 AND location=?5 AND slice=?6', taken, c.now, c.entity, l.sku, n.location, n.slice)
      if (n.fulfil !== 'marketplace') c.guard('ALLOCATED', "COALESCE((SELECT qty FROM free_stock WHERE entity=?1 AND location=?2 AND sku=?3),0)>=COALESCE((SELECT sum(exposure) FROM allocation WHERE entity=?1 AND location=?2 AND sku=?3 AND slice<>?4),0)+CASE WHEN ?4='web' THEN COALESCE((SELECT CAST(value AS INTEGER) FROM setting WHERE entity=?1 AND key='safety_units'),0) ELSE 0 END", c.entity, n.location, l.sku, n.slice)
    }
    if (got.short) { short += got.short; c.add("INSERT INTO oversell(id,entity,sku,location,order_id,qty,state,owner,at) VALUES(?,?,?,?,?,?,'open','',?)", newId('ov'), c.entity, l.sku, n.location, id, got.short, c.now) }
    out.push({ id: line, sku: l.sku, qty: l.qty, net: l.net, tax: l.tax, fulfilled: 0, cancelled: 0, kind: l.kind, hk: l.own ? 'own' : 'partner' })
  }
  if (short) c.add("UPDATE orders SET state='held' WHERE id=?", id)
  if (n.benefit) {
    c.guard('CREDIT_USED', "EXISTS(SELECT 1 FROM benefit WHERE id=? AND entity=? AND state='granted' AND expires>?)", n.benefit.id, c.entity, c.now)
    c.add("UPDATE benefit SET state='redeemed',used_order=? WHERE id=?", id, n.benefit.id).add('INSERT INTO benefit_event(benefit,kind,order_id,at) VALUES(?,?,?,?)', n.benefit.id, 'redeemed', id, c.now)
  }
  c.object = id
  return { id, lines: out, short, holds }
}
export const part = (total: number, qty: number, upto: number) => Math.floor(total * upto / qty)
/** Hand goods over: stock leaves, revenue and cost are recognised once, benefits are granted. */
export async function fulfil(c: Ctx, o: Row, holds: Row[], known?: Row[]) {
  need(holds.length, 'NOTHING_RESERVED')
  need(o.pay === 'paid' || o.pay === 'external', 'UNPAID')
  const lines = known ?? await c.db.all('SELECT l.*,k.kind,h.kind hk FROM order_line l JOIN sku k ON k.id=l.sku JOIN scent s ON s.id=k.scent JOIN house h ON h.id=s.house WHERE l.order_id=?', o.id)
  const day = await c.day(o.location), receivable = o.pay === 'external' ? 'receivable:' + o.origin : 'deposits'
  let revenue = 0, tax = 0, due = 0; const cost: Record<string, number> = {}
  const done = new Map<string, number>(), lots = await lotsOf(c, holds)
  for (const h of holds) {
    const l = lines.find(x => x.id === h.line)!, lot = lots.get(h.lot)!, f = l.fulfilled + (done.get(l.id) ?? 0)
    c.guard('LOT_HELD', "(SELECT state FROM lot WHERE id=?)='released'", h.lot)
    c.guard('PICK_CHANGED', "EXISTS(SELECT 1 FROM hold WHERE id=? AND qty=? AND state IN ('held','picked'))", h.id, h.qty)
    move(c, h.lot, h.qty, [h.location, h.state === 'picked' ? 'picked' : 'reserved'], [h.location, 'sold'], 'fulfil', o.id)
    c.add("UPDATE hold SET state='done' WHERE id=?", h.id).add('UPDATE order_line SET fulfilled=fulfilled+? WHERE id=?', h.qty, l.id)
    const v = part(l.net, l.qty, f + h.qty) - part(l.net, l.qty, f), t = part(l.tax, l.qty, f + h.qty) - part(l.tax, l.qty, f)
    due += v; tax += t; revenue += v - t
    const share = lot.ownership === 'consignment' ? owed(lot, h.qty, v - t) : null, amount = share ? share.amount : lot.unit_cost * h.qty
    cost.cogs = (cost.cogs ?? 0) + amount
    if (share) {
      cost['payable:consignment'] = (cost['payable:consignment'] ?? 0) - amount
      c.add('INSERT INTO consign_item(ref,entity,supplier,lot,amount,gross,commission,at) VALUES(?,?,?,?,?,?,?,?)', h.id, c.entity, lot.supplier, h.lot, amount, share.gross, share.commission, c.now)
    } else cost.inventory = (cost.inventory ?? 0) - amount
    done.set(l.id, (done.get(l.id) ?? 0) + h.qty)
  }
  const finished = lines.every(l => l.fulfilled + l.cancelled + (done.get(l.id) ?? 0) === l.qty)
  const fee = finished ? o.fee : 0
  post(c, day, 'fulfil:' + holds[0].id, 'Goods handed over', [[receivable, due + fee], ['revenue', -revenue], ['tax_payable', -tax], ['shipping_income', -fee], ...Object.entries(cost)])
  bump(c, o, finished ? { state: 'done' } : {})
  if (o.pay !== 'external') for (const l of lines) if (l.kind === 'kit' && l.hk === 'own' && done.get(l.id)) await grantCredit(c, o, l, done.get(l.id)!)
  if (finished) await earn(c, o, lines.map(l => ({ ...l, fulfilled: l.fulfilled + (done.get(l.id) ?? 0) })))
  return finished
}
/** Points count what was handed over, never units that were cancelled on the way. */
export async function earn(c: Ctx, o: Row, lines: Row[]) {
  if (o.customer && o.pay !== 'external') {
    const unit = Number((await c.db.one("SELECT value FROM setting WHERE entity=? AND key='points_unit'", c.entity))?.value ?? 0), n = unit ? Math.floor((lines.reduce((a, l) => a + part(l.net, l.qty, l.fulfilled), 0) + o.fee) / unit) : 0
    const to = n ? await memberOf(c, o.customer) : null; if (to) c.add("INSERT INTO points(entity,customer,delta,kind,ref,at) VALUES(?,?,?,'earned',?,?)", c.entity, to, n, o.id, c.now)
  }
}
/** Cancel some units of a paid order. When nothing is left to send, the order finishes as if the last parcel had gone. */
export async function cancelUnits(c: Ctx, o: Row, line: string, qty: number) {
  const lines = await c.db.all('SELECT * FROM order_line WHERE order_id=?', o.id), l = lines.find(x => x.id === line); need(l, 'LINE', 404)
  need(qty <= l.qty - l.cancelled - l.fulfilled, 'QUANTITY')
  if (lines.every(x => !x.fulfilled) && lines.reduce((a, x) => a + x.qty - x.cancelled, 0) === qty) { await closeOrder(c, o, 'cancelled', 'cancel'); return 'cancelled' }
  await release(c, o, new Map([[line, qty]]), 'cancel units')
  const after = lines.map(x => x.id === line ? { ...x, cancelled: x.cancelled + qty } : x), finished = after.every(x => x.fulfilled + x.cancelled === x.qty)
  bump(c, o, finished ? { state: 'done' } : {}); owing(c, o.id)
  if (finished) { post(c, await c.day(o.location), 'finish:' + o.id, 'Delivery charge earned', [['deposits', o.fee], ['shipping_income', -o.fee]]); await earn(c, o, after) }
  return finished ? 'done' : o.state as string
}
/** How long the credit of a discovery set can be used. A report counts back from its end, so old credits need their own end when this changes. */
export const CREDIT_LIFE = 60 * DAY
async function grantCredit(c: Ctx, o: Row, l: Row, units: number) {
  const value = Number((await c.db.one("SELECT value FROM setting WHERE entity=? AND key='discovery_value'", c.entity))?.value ?? 0)
  if (!value) return
  // A profile that was joined with another since the order shows its credits there.
  const holder = o.customer ? await memberOf(c, o.customer) ?? o.customer : null
  for (let n = l.fulfilled + 1; n <= l.fulfilled + units; n++) {
    const id = newId('bn')
    c.add("INSERT INTO benefit(id,entity,kind,currency,value,code_hash,own_only,source_order,source_line,unit_no,customer,expires,state,used_order) VALUES(?,?,'discovery',?,?,?,1,?,?,?,?,?,'granted',NULL)", id, c.entity, o.currency, value, await sha(await creditCode(c.env, id)), o.id, l.id, n, holder, c.now + CREDIT_LIFE)
    c.add('INSERT INTO benefit_event(benefit,kind,order_id,at) VALUES(?,?,?,?)', id, 'granted', o.id, c.now)
  }
}
/** How long a credit made from points can be used. */
export const REWARD_LIFE = 90 * DAY
/** Points become one credit. The guard comes last, so two requests at the same moment never take more than there is. */
export async function reward(env: Ctx['env'], e: { id: string; currency: string }, customer: string, rule: { points: number; value: number }, now: number) {
  const id = newId('bn')
  return { id, rows: [["INSERT INTO points(entity,customer,delta,kind,ref,at) VALUES(?,?,?,'spent',?,?)", e.id, customer, -rule.points, id, now],
    ["INSERT INTO benefit(id,entity,kind,currency,value,code_hash,own_only,source_order,source_line,unit_no,customer,expires,state,used_order) VALUES(?,?,'reward',?,?,?,0,'points',?,1,?,?,'granted',NULL)", id, e.id, e.currency, rule.value, await sha(await creditCode(env, id)), id, customer, now + REWARD_LIFE]] as [string, ...unknown[]][],
    enough: ['POINTS', '(SELECT sum(delta) FROM points WHERE entity=? AND customer=?)>=0', e.id, customer] as [string, string, ...unknown[]] }
}
/** Codes are recomputed from the key when the holder looks up the order, never stored. */
export const creditCode = async (env: Ctx['env'], id: string) => (await mac(env, 'credit', id)).slice(0, 20).toUpperCase()

/** Free reserved units. Only outstanding quantity can be released. */
export async function release(c: Ctx, o: Row, want: Map<string, number>, reason: string) {
  const holds = await c.db.all("SELECT * FROM hold WHERE order_id=? AND state IN ('held','picked') ORDER BY state,id", o.id), lots = await lotsOf(c, holds)
  for (const [line, qty] of want) {
    let left = qty
    for (const h of holds.filter(x => x.line === line)) {
      if (!left) break
      const n = Math.min(left, h.qty); left -= n
      c.guard('PICK_CHANGED', "EXISTS(SELECT 1 FROM hold WHERE id=? AND qty=? AND state=?)", h.id, h.qty, h.state)
      // Recalled stock never returns to the shelf through a cancellation.
      const lot = lots.get(h.lot)!
      move(c, h.lot, n, [h.location, h.state === 'picked' ? 'picked' : 'reserved'], [h.location, lot.state === 'released' ? 'available' : lot.state === 'recalled' ? 'recall' : 'quarantine'], reason, o.id)
      c.add(`UPDATE hold SET qty=qty-?,state=CASE WHEN qty=? THEN 'released' ELSE state END WHERE id=?`, n, n, h.id)
    }
    c.add('UPDATE order_line SET cancelled=cancelled+? WHERE id=?', qty, line)
    // Another line of the same product may be short as well, so one case is closed: the one of this size.
    if (left) {
      c.guard('PICK_CHANGED', "NOT EXISTS(SELECT 1 FROM hold WHERE line=? AND state IN ('held','picked'))", line)
      c.add("UPDATE oversell SET state='resolved' WHERE id=(SELECT id FROM oversell WHERE order_id=?1 AND sku=(SELECT sku FROM order_line WHERE id=?2) AND state='open' ORDER BY qty<>?3,id LIMIT 1)", o.id, line, left)
    }
  }
}
export async function closeOrder(c: Ctx, o: Row, state: 'cancelled' | 'expired', reason: string) {
  const lines = await c.db.all('SELECT * FROM order_line WHERE order_id=?', o.id)
  need(lines.every(l => l.fulfilled === 0), 'ALREADY_HANDED_OVER')
  await release(c, o, new Map(lines.filter(l => l.qty > l.cancelled).map(l => [l.id, l.qty - l.cancelled])), reason)
  bump(c, o, { state }); if (o.pay !== 'unpaid') owing(c, o.id)
  for (const b of await c.db.all("SELECT * FROM benefit WHERE used_order=? AND state='redeemed'", o.id)) {
    c.add("UPDATE benefit SET state=?,used_order=NULL WHERE id=?", b.expires > c.now ? 'granted' : 'expired', b.id).add('INSERT INTO benefit_event(benefit,kind,order_id,at) VALUES(?,?,?,?)', b.id, b.expires > c.now ? 'reissued' : 'expired', o.id, c.now)
  }
}
export async function audit(c: Ctx, op: string, object: string, reason = '') { c.add('INSERT INTO audit(id,at,entity,person,op,object,reason) VALUES(?,?,?,?,?,?,?)', newId('a'), c.now, c.entity, c.actor.person, op, object, reason) }
