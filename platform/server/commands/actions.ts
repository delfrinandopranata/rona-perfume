// What leaves for a marketplace besides stock: packing and handover, labels, prices and names. And what comes back: returns.
// Every step needs its own right on a connection in limited or monitored mode. The order's own shop is always read before and after a change.
import { Fail, id, int, need, newId, oneOf, opt, s, sha } from '../core.ts'
import type { Market, Row } from '../core.ts'
import { Ctx, define, registry } from '../bus.ts'
import { Busy, Timeout, routes, transport } from '../adapters.ts'
import type { Bundle, ExtReturn, Label, Package, VendorTransport } from '../adapters.ts'
import { claimProblem } from '../kinds.ts'
import { connection, shopAt } from './channels.ts'

const writes = ['limited', 'monitored'], reads = ['read', 'shadow', ...writes]
/** The right each queued step needs. */
export const rightOf: Record<string, string> = { publishAllocation: 'stock', arrange: 'pack', ready: 'pack', price: 'price', title: 'offer' }
export const permitted = (c: Ctx, x: Row, right: string, modes = writes) => modes.includes(x.mode) && x.grant_state === 'verified' && x.grant_expires > c.now && JSON.parse(x.ops).includes(right)
/** Vendor silence becomes a plain answer on screen. */
const ask = async <T>(f: () => Promise<T>) => { try { return await f() } catch (e) { if (e instanceof Busy) throw new Fail('VENDOR_BUSY', 503); if (e instanceof Timeout) throw new Fail('VENDOR_UNKNOWN', 503); throw e } }
const of = (c: Ctx, x: Row) => transport(x.provider, c, routes[x.route].market as Market)
const open = ['packed', 'label_unknown', 'labelled']

/** Our parcel in the vendor's own numbers. Only whole, uncancelled lines of one shop order can travel. */
export async function bundle(c: Ctx, parcel: string, tracking = '') {
  const p = await c.db.must('PARCEL', 'SELECT p.*,o.location,o.state order_state FROM parcel p JOIN orders o ON o.id=p.order_id WHERE p.id=? AND p.entity=?', parcel, c.entity)
  const rows = await c.db.all('SELECT e.connection,e.ext_order,e.ext_line,e.fingerprint,e.state,sum(h.qty) n,l.qty,l.cancelled FROM hold h JOIN order_line l ON l.id=h.line LEFT JOIN ext_line e ON e.line=h.line AND e.order_id=h.order_id WHERE h.parcel=? GROUP BY h.line', p.id)
  need(rows.length && rows.every(r => r.connection), 'NOT_MARKETPLACE'); need(new Set(rows.map(r => r.connection + '/' + r.ext_order)).size === 1, 'PACKAGE_REVIEW')
  const b: Bundle = { ext: rows[0].ext_order, tracking: tracking || p.tracking || '', lines: rows.map(r => { const [, item, variation, units] = JSON.parse(r.fingerprint); return { line: r.ext_line, item, variation, units } }) }
  return { p, b, x: await connection(c, rows[0].connection), whole: rows.every(r => r.n === r.qty), cancelled: p.order_state !== 'open' || rows.some(r => r.state !== 'accepted' || r.cancelled > 0) }
}
/** Writes down what the vendor has. A label counts only once there is a tracking number. */
export function record(c: Ctx, p: Row, k: Package) {
  const to = k.tracking ? 'labelled' : p.state === 'packed' ? 'label_unknown' : p.state
  c.guard('PARCEL', 'EXISTS(SELECT 1 FROM parcel WHERE id=? AND state=?)', p.id, p.state)
  c.add('UPDATE parcel SET moved_at=CASE WHEN state=? THEN moved_at ELSE ? END,state=?,ext_package=?,tracking=COALESCE(?,tracking),evidence=json_set(evidence,?,?) WHERE id=?', to, c.now, to, k.id || p.ext_package, k.tracking || null, '$.' + to, 'marketplace', p.id)
}
const rank = { open: 0, arranged: 1, ready: 2, gone: 3 } as Record<string, number>
/** One queued packing or handover step. Returns the receipt, or throws: Fail means refused, Timeout means not known. */
export async function ship(c: Ctx, t: VendorTransport, op: string, payload: Row): Promise<string> {
  const { p, b, x, whole, cancelled } = await bundle(c, payload.parcel, payload.tracking), goal = op === 'arrange' ? 1 : 2, act = op === 'arrange' ? t.arrange && (() => t.arrange!(x.id, b, payload.way, c)) : t.ready && (() => t.ready!(x.id, b, c))
  need(t.parcel && act, 'OPERATION_NOT_GRANTED'); need(open.includes(p.state), 'PARCEL'); need(!cancelled, 'SOURCE_CANCELLED'); need(whole, 'WHOLE_LINE')
  let k = await t.parcel(x.id, b, c); const check = () => { need(k.state !== 'cancelled', 'SOURCE_CANCELLED'); need(k.state !== 'unknown', 'PACKAGE_REVIEW') }; check()
  if (rank[k.state] < goal) {
    need(op === 'arrange' || k.state === 'arranged', 'PACK_FIRST')
    let no: Fail | null = null; try { await act() } catch (e) { if (!(e instanceof Fail)) throw e; no = e }
    // "Already shipped" is a refusal too, so the vendor's record decides, not its answer.
    k = await t.parcel(x.id, b, c); if (no && rank[k.state] !== undefined && rank[k.state] < goal) throw no
    check(); if (rank[k.state] < goal) throw new Timeout('not visible yet')
  }
  record(c, p, k); return k.tracking ? 'vendor' : 'NO_TRACKING_YET'
}
/** One queued price or name. Both are absolute, so sending the same value twice changes nothing. */
export async function offer(c: Ctx, t: VendorTransport, x: Row, op: string, p: Row): Promise<string> {
  need(t.offer && (op === 'price' ? t.publishPrice : t.publishTitle), 'OPERATION_NOT_GRANTED')
  const was = await t.offer(x.id, p.item, p.variation, c), same = (o: { price: number; title: string }) => op === 'price' ? o.price === p.price : o.title === p.title
  if (!same(was)) {
    if (op === 'price') { need(!was.locked, 'PRICE_LOCKED'); await t.publishPrice!(x.id, p.item, p.variation, p.price, c); if (!same(await t.offer(x.id, p.item, p.variation, c))) throw new Timeout('not visible yet') }
    // Vendors look at a new name before buyers see it.
    else await t.publishTitle!(x.id, p.item, p.title, c)
  }
  settled(c, x.id, op, p); return op === 'title' && !same(was) ? 'sent for review' : 'vendor'
}
export const settled = (c: Ctx, conn: string, op: string, p: Row) => op === 'price' ? c.add('UPDATE listing SET price=?,remote_at=? WHERE connection=? AND item=? AND variation=?', p.price, c.now, conn, p.item, p.variation) : c.add('UPDATE listing SET title=?,remote_at=? WHERE connection=? AND item=?', p.title, c.now, conn, p.item)

/** True when someone has since asked for another quantity, price or name for the same thing. */
export const stale = async (c: Ctx, b: Row, p: Row) => b.op === 'publishAllocation' ? !!(await c.db.one("SELECT 1 FROM outbox WHERE entity=? AND op=? AND at>? AND json_extract(payload,'$.slice')=? AND json_extract(payload,'$.sku')=? AND json_extract(payload,'$.location')=?", c.entity, b.op, b.at, p.slice, p.sku, p.location))
  : ['price', 'title'].includes(b.op) && !!(await c.db.one("SELECT 1 FROM outbox WHERE connection=?1 AND op=?2 AND at>?3 AND json_extract(payload,'$.item')=?4 AND (?2='title' OR json_extract(payload,'$.variation')=?5)", b.connection, b.op, b.at, p.item, p.variation))

/** The label holds the buyer's address. It goes to the person who packs and is kept nowhere. */
export async function label(c: Ctx, parcel: string): Promise<Label> { const { b, x, cancelled } = await bundle(c, parcel); need(!cancelled, 'SOURCE_CANCELLED'); return ask(() => of(c, x).label!(x.id, b, c)) }
/** What the packer can do now, read from the shop itself. */
export async function shipment(c: Ctx, parcel: string) {
  const { p, b, x, whole, cancelled } = await bundle(c, parcel); c.at(p.location, 'warehouse', 'manager')
  const jobs = await c.db.all("SELECT op,state,receipt,at FROM outbox WHERE entity=? AND connection=? AND ref=? AND op IN ('arrange','ready')", c.entity, x.id, p.id), base = { ext: b.ext, route: x.route, shop: x.shop, jobs, label: permitted(c, x, 'label') && !cancelled }
  if (!permitted(c, x, 'pack')) return { ...base, allowed: false, package: null, ways: [] }
  need(!cancelled, 'SOURCE_CANCELLED'); need(whole, 'WHOLE_LINE'); const t = of(c, x); need(t.parcel && t.ways, 'OPERATION_NOT_GRANTED')
  const k = await ask(() => t.parcel!(x.id, b, c)); return { ...base, allowed: true, handover: !!t.ready, own_carrier: x.provider === 'blibli', package: k, ways: k.state === 'open' && open.includes(p.state) ? await ask(() => t.ways!(x.id, b, c)) : [] }
}

/** Store what a vendor says about returns. No buyer details, and never a change of money or stock. */
export async function keepReturns(c: Ctx, x: Row, list: ExtReturn[]) {
  if (!list.length) return
  const rows = await Promise.all(list.map(async r => ({ id: 'sr_' + (await sha(x.id + '/' + r.ext)).slice(0, 32), subject: x.id + ':' + r.ext, state: r.ended ? 'closed' : 'open', data: { ext: r.ext, order: r.order, status: r.status, ended: r.ended, goods: r.goods, at: r.at, lines: r.lines } })))
  // A return that ends after we opened our own comes back to a person.
  c.add(`INSERT INTO doc(id,entity,kind,subject,state,rev,live_rev,data,expires,editor,reviewer,updated) SELECT json_extract(value,'$.id'),?,'shopreturn',json_extract(value,'$.subject'),json_extract(value,'$.state'),1,NULL,json_extract(value,'$.data'),NULL,'system',NULL,? FROM json_each(?) WHERE true
    ON CONFLICT(id) DO UPDATE SET data=json_patch(doc.data,excluded.data),state=CASE WHEN excluded.state='open' THEN doc.state WHEN json_extract(doc.data,'$.rma') IS NULL THEN 'closed' ELSE 'open' END,rev=doc.rev+1,updated=excluded.updated WHERE json_extract(doc.data,'$.status')<>json_extract(excluded.data,'$.status') OR json_extract(doc.data,'$.ended')<>json_extract(excluded.data,'$.ended')`, c.entity, c.now, JSON.stringify(rows))
}

const queue = (c: Ctx, conn: string, op: string, ref: string, payload: Row, state = 'queued') => { const n = newId('ob'); c.add('INSERT INTO outbox(id,entity,connection,op,ref,payload,state,next_at,at) VALUES(?,?,?,?,?,?,?,?,?)', n, c.entity, conn, op, ref, JSON.stringify(payload), state, c.now, c.now); return n }
const seat = async (i: Row, c: Ctx) => (await c.db.must('PARCEL', 'SELECT o.location FROM parcel p JOIN orders o ON o.id=p.order_id WHERE p.id=? AND p.entity=?', i.parcel, c.entity)).location as string
const mapped = (c: Ctx, i: Row) => c.db.must('LISTING_NOT_FOUND', 'SELECT * FROM listing WHERE connection=? AND item=? AND variation=? AND entity=?', i.connection, i.item, i.variation, c.entity)

define({
  'shipment.send': {
    roles: ['warehouse', 'manager'], place: seat, input: { parcel: id, step: oneOf('arrange', 'ready'), way: opt(s(200), ''), tracking: opt(s(80), '') },
    async run(c, i) {
      const { p, x, whole, cancelled } = await bundle(c, i.parcel); c.object = p.id
      need(permitted(c, x, 'pack'), 'OPERATION_NOT_GRANTED'); need(open.includes(p.state), 'PARCEL'); need(!cancelled, 'SOURCE_CANCELLED'); need(whole, 'WHOLE_LINE'); need(i.step === 'ready' || i.way, 'SHIP_METHOD', 400); need(!i.tracking || /^[A-Za-z0-9._-]+$/.test(i.tracking), 'TRACKING', 400)
      c.guard('ALREADY_SENT', "NOT EXISTS(SELECT 1 FROM outbox WHERE connection=? AND op=? AND ref=? AND state NOT IN ('blocked','dead'))", x.id, i.step, p.id)
      c.add('DELETE FROM outbox WHERE connection=? AND op=? AND ref=?', x.id, i.step, p.id)
      return { id: queue(c, x.id, i.step, p.id, { parcel: p.id, order: p.order_id, way: i.way, tracking: i.tracking }), state: 'queued' }
    }
  },
  'shipment.check': {
    roles: ['warehouse', 'manager'], place: seat, input: { parcel: id },
    async run(c, i) {
      const { p, b, x } = await bundle(c, i.parcel); c.object = p.id; need(permitted(c, x, 'pack'), 'OPERATION_NOT_GRANTED'); const t = of(c, x); need(t.parcel, 'OPERATION_NOT_GRANTED')
      const k = await ask(() => t.parcel!(x.id, b, c)); if (open.includes(p.state) && rank[k.state] > 0) record(c, p, k)
      return { state: k.state, tracking: k.tracking }
    }
  },
  // The label itself is added to the answer after this is recorded, so it never reaches the log.
  'shipment.label': { roles: ['warehouse', 'manager'], place: seat, input: { parcel: id }, async run(c, i) { const { p, x, cancelled } = await bundle(c, i.parcel); c.object = p.id; need(permitted(c, x, 'label') && of(c, x).label, 'OPERATION_NOT_GRANTED'); need(open.includes(p.state), 'PARCEL'); need(!cancelled, 'SOURCE_CANCELLED'); return { id: p.id } } },

  'offer.check': {
    roles: ['channels', 'manager'], place: (i, c) => shopAt(c, i.connection), input: { connection: id, item: s(64), variation: opt(s(64), '') },
    async run(c, i) {
      const x = await connection(c, i.connection); await mapped(c, i); c.object = x.id; need(permitted(c, x, 'offer', reads), 'OPERATION_NOT_GRANTED'); const t = of(c, x); need(t.offer, 'OPERATION_NOT_GRANTED')
      const o = await ask(() => t.offer!(x.id, i.item, i.variation, c)); c.add('UPDATE listing SET title=?,price=?,locked=?,remote_at=? WHERE connection=? AND item=? AND variation=?', o.title.slice(0, 200), o.price, o.locked ? 1 : 0, c.now, x.id, i.item, i.variation); return { ...o }
    }
  },
  'offer.send': {
    roles: ['channels'], place: (i, c) => shopAt(c, i.connection), dual: () => ['owner', 'manager'], input: { connection: id, item: s(64), variation: opt(s(64), ''), what: oneOf('price', 'title'), price: opt(int(1, 10000000000)), title: opt(s(255)), reason: s() },
    async run(c, i) {
      const x = await connection(c, i.connection), g = await mapped(c, i), t = of(c, x), right = rightOf[i.what]; c.object = x.id
      need(g.state === 'mapped', 'UNMAPPED'); need(!['disabled', 'paused'].includes(x.mode), 'CONNECTION_PAUSED')
      if (i.what === 'price') { need(i.price, 'PRICE', 400); need(!g.locked, 'PRICE_LOCKED') } else { need(i.title, 'TITLE', 400); need(!claimProblem(i.title), 'CLAIM_REFUSED') }
      const live = permitted(c, x, right) && !!(i.what === 'price' ? t.publishPrice : t.publishTitle), payload = { item: i.item, variation: i.variation, ...(i.what === 'price' ? { price: i.price } : { title: i.title }) }
      c.add("UPDATE outbox SET state='dead',receipt='superseded' WHERE connection=?1 AND op=?2 AND state IN ('queued','manual','unknown','blocked','dead') AND json_extract(payload,'$.item')=?3 AND (?2='title' OR json_extract(payload,'$.variation')=?4)", x.id, i.what, i.item, i.variation)
      return { id: queue(c, x.id, i.what, newId('q'), payload, live ? 'queued' : 'manual'), state: live ? 'queued' : 'manual' }
    }
  },

  'shopreturn.open': {
    roles: ['manager', 'care'], input: { id, reason: s() },
    async run(c, i) {
      const d = await c.db.must('RETURN', "SELECT * FROM doc WHERE id=? AND entity=? AND kind='shopreturn'", i.id, c.entity), r = JSON.parse(d.data), x = await connection(c, d.subject.split(':')[0]); c.object = d.id
      need(d.state === 'open' && !r.rma && !r.ended, 'RETURN'); need(r.goods, 'NO_GOODS')
      const mine = await c.db.all("SELECT e.ext_line,e.fingerprint,e.order_id,e.line,l.fulfilled,l.returned,o.location FROM ext_line e JOIN order_line l ON l.id=e.line JOIN orders o ON o.id=e.order_id WHERE e.entity=?1 AND e.namespace=?2 AND e.shop=?3 AND e.ext_order=COALESCE((SELECT canonical FROM order_alias WHERE entity=?1 AND namespace=?2 AND shop=?3 AND alias=?4 AND state='verified'),?4)", c.entity, x.namespace, x.shop, r.order); need(mine.length, 'ORDER_NOT_FOUND', 404)
      const units = new Map<Row, number>()
      for (const l of r.lines as Row[]) {
        const hit = mine.filter(m => { const [, item, variation] = JSON.parse(m.fingerprint); return l.line ? m.ext_line === l.line : item === l.item && variation === l.variation }); need(hit.length === 1, 'LINE_AMBIGUOUS'); units.set(hit[0], (units.get(hit[0]) ?? 0) + l.units)
      }
      const out: string[] = []; for (const [m, n] of units) { c.at(m.location, 'manager', 'care'); need(m.fulfilled >= n, 'RETURN_CEILING'); out.push((await registry['rma.open'].run(c, { order: m.order_id, line: m.line, qty: n, reason: i.reason, seal: 'unknown', window_days: 14 }))!.id) } c.object = d.id
      c.guard('RETURN', "EXISTS(SELECT 1 FROM doc WHERE id=? AND rev=? AND state='open')", d.id, d.rev); c.add("UPDATE doc SET state='closed',rev=rev+1,data=json_set(data,'$.rma',json(?)),editor=?,updated=? WHERE id=?", JSON.stringify(out), c.actor.person, c.now, d.id); return { id: d.id, opened: out.length }
    }
  },
  'shopreturn.close': { roles: ['manager', 'care', 'channels'], place: async (i, c) => shopAt(c, String((await c.db.one("SELECT subject FROM doc WHERE id=? AND entity=? AND kind='shopreturn'", i.id, c.entity))?.subject ?? '').split(':')[0]), input: { id, reason: s() }, async run(c, i) { const d = await c.db.must('RETURN', "SELECT * FROM doc WHERE id=? AND entity=? AND kind='shopreturn' AND state='open'", i.id, c.entity); c.object = d.id; c.guard('RETURN', "EXISTS(SELECT 1 FROM doc WHERE id=? AND rev=? AND state='open')", d.id, d.rev); c.add("UPDATE doc SET state='closed',rev=rev+1,data=json_set(data,'$.outcome',?),editor=?,updated=? WHERE id=?", i.reason, c.actor.person, c.now, d.id) } }
})
