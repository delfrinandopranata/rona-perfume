// Till, payments, orders, dispatch, returns and recall.
import { undone } from '../parcels.ts'
import { owing } from '../owing.ts'
import { expect } from '../uncollected.ts'
import { covered, inside } from '../recalled.ts'
import { cutShares, ofLot } from '../shares.ts'
import { DAY, bool, day, endOf, id, int, list, localDay, mac, need, newId, obj, oneOf, opt, s, seal, sha } from '../core.ts'
import type { Row } from '../core.ts'
import { define } from '../bus.ts'
import type { Ctx } from '../bus.ts'
import { priceQuote, promoCounts } from '../policy.ts'
import { JOIN_LIFE, RETURN_LIFE, bump, cancelUnits, closeOrder, earn, fulfil, memberOf, move, order, orderAt, placeOrder, post, returnable } from '../books.ts'
import { OWED, byCode, enter, needApproval, until } from '../gift-value.ts'
import { handled, leftOpen, unlabelled } from '../today.ts'
import { nextRef, openDay, openIssue, variance } from './shared.ts'
import { lotOf } from './supply.ts'

export const kindsOfTender = oneOf('cash', 'transfer', 'qris', 'duitnow')
export const account = (kind: string) => kind === 'cash' ? 'cash' : kind === 'gift_value' ? OWED : 'clearing:' + kind
export const openShift = (c: Ctx, sid: string) => c.db.must('SHIFT', "SELECT * FROM shift WHERE id=? AND entity=? AND staff=? AND state='open'", sid, c.entity, c.actor.staff)
export const shiftGuard = (c: Ctx, sid: string) => c.guard('SHIFT', "EXISTS(SELECT 1 FROM shift WHERE id=? AND staff=? AND state='open')", sid, c.actor.staff)
const merchant = (c: Ctx, kind: string) => c.db.must('PAYMENT_ROUTE', "SELECT * FROM merchant WHERE entity=? AND kind=? AND state='active'", c.entity, kind)
export async function tender(c: Ctx, o: Row, t: Row, state: 'confirmed' | 'review', d: string, shift: string | null = null, note = '', credit = 'deposits') {
  const m = await merchant(c, t.kind), tid = newId('tn')
  if (t.kind === 'cash') need(shift, 'SHIFT'); else need(t.reference || state === 'review', 'REFERENCE_REQUIRED', 400)
  c.add('INSERT INTO tender(id,entity,order_id,merchant,kind,amount,currency,reference,state,note,shift,day,person,at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?)', tid, c.entity, o.id ?? null, m.id, t.kind, t.amount, c.actor.currency, t.reference ?? null, state, note, shift, d, c.actor.person, c.now)
  if (state === 'confirmed') post(c, d, 'tender:' + tid, 'Payment received', [[account(t.kind), t.amount], [credit, -t.amount]])
  else if (note !== 'unverified') post(c, d, 'tender:' + tid, 'Payment held for review', [[account(t.kind), t.amount], ['unallocated', -t.amount]])
  return tid
}
/** Pays part of a sale with gift value. The liability falls by what is used, and only the sale itself earns revenue. */
async function spend(c: Ctx, o: Row, t: Row, d: string, shift: string) {
  const g = await byCode(c, t.code), tid = newId('tn'); need(!g.expires || g.expires > c.now, 'GIFT_EXPIRED'); need(g.balance >= t.amount, 'GIFT_BALANCE')
  c.add("INSERT INTO tender(id,entity,order_id,merchant,kind,amount,currency,reference,state,note,shift,day,person,at) VALUES(?,?,?,?,'gift_value',?,?,NULL,'confirmed','',?,?,?,?)", tid, c.entity, o.id, g.merchant, t.amount, c.actor.currency, shift, d, c.actor.person, c.now)
  enter(c, g.id, 'used', -t.amount, tid); post(c, d, 'tender:' + tid, 'Gift value used', [[OWED, t.amount], ['deposits', -t.amount]])
}
/** What a consignment supplier is owed now, for a payment on that day. */
async function settling(c: Ctx, i: Row) {
  await openDay(c, i.day); const x = (await c.db.one('SELECT COALESCE(sum(amount),0) n,COALESCE(sum(gross),0) gross,COALESCE(sum(commission),0) commission FROM consign_item WHERE entity=? AND supplier=? AND statement IS NULL', c.entity, i.supplier))!
  need(x.n === i.expect && x.n !== 0, 'AMOUNT_CHANGED', 409, { amount: x.n }); return x
}
/** Cash the drawer should hold. Param: shift */
const EXPECTED = `(SELECT s.float_amount FROM shift s WHERE s.id=?1)
  +COALESCE((SELECT sum(amount) FROM tender WHERE shift=?1 AND kind='cash' AND state='confirmed'),0)
  -COALESCE((SELECT sum(r.amount) FROM refund r JOIN tender t ON t.id=r.tender WHERE r.shift=?1 AND t.kind='cash' AND r.state='confirmed'),0)
  +COALESCE((SELECT sum(CASE kind WHEN 'paid_in' THEN amount ELSE -amount END) FROM cash_move WHERE shift=?1 AND kind<>'late_adjust'),0)`
/** What the drawers of open shifts hold beyond their float, which is the part of it that the cash account knows. A drawer below its float counts as nothing. */
export const IN_TILLS = `(SELECT COALESCE(sum(max(0,${EXPECTED.replaceAll('?1', 'o.id')}-o.float_amount)),0) FROM shift o WHERE o.entity=?1 AND o.state='open')`
const expectedCash = async (c: Ctx, sh: Row) => (await c.db.one(`SELECT ${EXPECTED} n`, sh.id))!.n as number
/** Cash can leave a drawer only while it is in there. */
export const inDrawer = (c: Ctx, shift: string, amount: number) => c.guard('CASH_SHORT', `${EXPECTED}>=?2`, shift, amount)
/** Once a stray payment is settled, the order it blocked goes back to what its confirmed money says. */
async function unblock(c: Ctx, orderId: string | null, tenderId: string) {
  const o = orderId ? await order(c, orderId) : null
  if (o?.pay !== 'review') return
  const x = (await c.db.one("SELECT COALESCE(sum(CASE WHEN state='confirmed' THEN amount END),0) paid,COALESCE(sum(state='review' AND note<>'returned'),0) open FROM tender WHERE order_id=? AND id<>?", o.id, tenderId))!
  if (!x.open) bump(c, o, { pay: x.paid >= o.total ? 'paid' : x.paid ? 'part' : 'unpaid' })
}
/** A product whose market dossier is no longer approved stays in the building, even when it is already paid. */
/** Goods leave with the personal label the customer asked for. A label that nobody wants any more is put away first. */
const labelled = (c: Ctx, orderId: string) => c.guard('LABEL_WAITING', `NOT ${unlabelled('?', '?')}`, c.entity, orderId)
const cleared = (c: Ctx, orderId: string) => c.guard('DOSSIER_BLOCKED', "NOT EXISTS(SELECT 1 FROM order_line x WHERE x.order_id=?1 AND x.cancelled+x.fulfilled<x.qty AND NOT EXISTS(SELECT 1 FROM doc d WHERE d.entity=x.entity AND d.subject=x.sku AND d.kind='dossier.'||?2 AND d.state='approved' AND d.expires>?3))", orderId, c.actor.market, c.now)
/** What a line's returns took so far, as units:value. Param: line */
const OPEN = "(SELECT COALESCE(sum(qty),0)||':'||COALESCE(sum(value),0) FROM rma WHERE line=? AND state<>'refused')"
/** Takes back the points of units that came back. */
async function unearn(c: Ctx, o: Row, member: string, rma: string) {
  const base = Math.max(1, o.fee + (await c.db.one('SELECT COALESCE(sum(net*fulfilled/qty),0) n FROM order_line WHERE order_id=?', o.id))!.n)
  // Whole points only. Each return brings the total taken back up to the share of everything returned so far, so small returns together equal one large one.
  c.add(`INSERT INTO points(entity,customer,delta,kind,ref,at) SELECT entity,?1,-take,'reversed',?2,?3 FROM (SELECT entity,CAST(delta*(SELECT sum(value) FROM rma WHERE order_id=?4 AND state IN ('received','closed'))/CAST(?5 AS INTEGER) AS INTEGER)+COALESCE((SELECT sum(b.delta) FROM points b JOIN rma x ON x.id=b.ref WHERE x.order_id=?4 AND b.kind='reversed'),0) take FROM points WHERE kind='earned' AND ref=?4) WHERE take>0`, member, rma, c.now, o.id, base)
}
/** Units the buyer no longer has: their discovery credits end and their share of the points goes back. */
async function undo(c: Ctx, o: Row, day: string, taken: { line: string; rma: string; qty: number }[]) {
  const left = new Map<string, number>(); for (const x of taken) { c.add('UPDATE order_line SET returned=returned+? WHERE id=?', x.qty, x.line); left.set(x.line, (left.get(x.line) ?? 0) + x.qty) }
  for (const b of await c.db.all("SELECT * FROM benefit WHERE source_line IN (SELECT value FROM json_each(?)) AND state IN ('granted','redeemed') ORDER BY source_line,state,unit_no", JSON.stringify([...left.keys()]))) {
    const n = left.get(b.source_line)!; if (!n) continue; left.set(b.source_line, n - 1)
    if (b.state === 'granted') c.add("UPDATE benefit SET state='void' WHERE id=? AND state='granted'", b.id).add('INSERT INTO benefit_event(benefit,kind,order_id,at) VALUES(?,?,?,?)', b.id, 'void', o.id, c.now); else variance(c, 'credit_spent', b.id, b.value, 'Discovery credit already spent on order ' + b.used_order, day)
  }
  const member = o.customer ? await memberOf(c, o.customer) : null; if (member) await unearn(c, o, member, taken.at(-1)!.rma)
  owing(c, o.id)
}
/** A parcel that was neither given up as lost nor brought back. */
const stillOut = (p = '') => `json_extract(${p}evidence,'$.lost') IS NULL AND json_extract(${p}evidence,'$.back') IS NULL`
/** Writes down each unit of a parcel that never reached its buyer as a return, and answers how many there were. `put` moves the goods and says what the return looks like. */
async function undelivered(c: Ctx, p: Row, why: string, put: (rma: string, h: Row, qty: number) => [seal: string, state: string, disposition: string | null, due: number]) {
  const o = await order(c, p.order_id), day = await c.day(o.location), sent = await c.db.all(`SELECT h.line,h.lot,h.location,sum(h.qty) qty,l.net,l.qty of,l.fulfilled,
    (SELECT COALESCE(sum(qty),0) FROM rma WHERE line=h.line AND state<>'refused') asked,(SELECT COALESCE(sum(value),0) FROM rma WHERE line=h.line AND state<>'refused') given,(SELECT COALESCE(sum(qty),0) FROM rma WHERE line=h.line AND lot=h.lot AND state IN ('received','closed')) back
    FROM hold h JOIN order_line l ON l.id=h.line WHERE h.parcel=? AND h.state='done' GROUP BY h.line,h.lot,h.location ORDER BY h.line,h.lot`, p.id)
  const seen = new Map<string, { qty: number; value: number; was: string }>(), taken: { line: string; rma: string; qty: number }[] = []
  for (const h of sent) {
    const x = seen.get(h.line) ?? { qty: h.asked, value: h.given, was: `${h.asked}:${h.given}` }, n = Math.min(h.qty - h.back, h.fulfilled - x.qty); if (!seen.has(h.line)) c.guard('RETURN', OPEN + '=?', h.line, x.was); seen.set(h.line, x); if (n <= 0) continue
    const r = newId('rm'), value = Math.max(0, Math.floor(h.net * (x.qty + n) / h.of) - x.value), [seal, state, disposition, due] = put(r, h, n)
    c.add('INSERT INTO rma(id,entity,order_id,line,lot,qty,reason,seal,state,disposition,value,due,at,parcel) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?)', r, c.entity, o.id, h.line, h.lot, n, why, seal, state, disposition, value, due, c.now, p.id)
    taken.push({ line: h.line, rma: r, qty: n }); x.qty += n; x.value += value
  }
  // Someone asked for a return of these units before. That request is refused first, or the goods did arrive.
  need(taken.length, 'RETURN_CEILING'); await undo(c, o, day, taken); return taken.reduce((a, x) => a + x.qty, 0)
}
/** Goods inside a live parcel are not on the shelf, so they cannot be freed or swapped. */
const noParcel = (c: Ctx, where: string, arg: string) => c.guard('PARCEL_OPEN', `NOT EXISTS(SELECT 1 FROM hold h JOIN parcel p ON p.id=h.parcel WHERE ${where} AND h.state IN ('held','picked') AND p.state IN ('packed','label_unknown','labelled'))`, arg)
const basketLines = list(obj({ sku: id, qty: int(1, 99) }), 30, 1)

/** Resolve scans in one read. A 12-digit UPC and the same number with a leading zero are one code, because scanners differ. A tester, a held code or an unknown code never becomes a sale line. */
const twin = (code: string) => /^\d{12}$/.test(code) ? '0' + code : /^0\d{12}$/.test(code) ? code.slice(1) : code
export async function scanner(c: Ctx, codes: string[]) {
  const rows = await c.db.all("SELECT a.value,a.state,k.* FROM alias a JOIN sku k ON k.id=a.target WHERE a.entity=? AND a.kind='barcode' AND a.value IN (SELECT value FROM json_each(?)) AND a.state<>'retired'", c.entity, JSON.stringify(codes.flatMap(x => [x, twin(x)])))
  return (code: string) => oneScan([...new Map(rows.filter(r => r.value === code || r.value === twin(code)).map(r => [r.id + r.state, r])).values()])
}
export const resolveScan = async (c: Ctx, code: string) => (await scanner(c, [code]))(code)
function oneScan(rows: Row[]) {
  need(rows.length, 'SCAN_UNKNOWN', 404); need(rows.length === 1 && rows[0].state === 'active', 'SCAN_REVIEW')
  need(rows[0].kind !== 'tester', 'SCAN_TESTER', 409, { action: 'sample' }); need(['bottle', 'partner', 'vial', 'kit'].includes(rows[0].kind), 'KIND_NOT_SELLABLE')
  return rows[0]
}
define({
  'till.save': { roles: ['manager', 'owner'], place: i => i.location, input: { id: opt(id), location: id, name: s(60) }, async run(c, i) { await c.location(i.location); if (i.id) { const was = await c.db.must('TILL', 'SELECT * FROM till WHERE id=? AND entity=? AND location=?', i.id, c.entity, i.location); c.detail = { was: { name: was.name } }; c.add('UPDATE till SET name=? WHERE id=?', i.name, i.id); return { id: i.id } } const t = newId('tl'); c.add('INSERT INTO till(id,entity,location,name) VALUES(?,?,?,?)', t, c.entity, i.location, i.name); return { id: t } } },
  'shift.open': {
    roles: ['cashier', 'manager'], place: async (i, c) => (await c.db.one('SELECT location FROM till WHERE id=? AND entity=?', i.till, c.entity))?.location, input: { till: id, float: int() },
    async run(c, i) { const t = await c.db.must('TILL', 'SELECT * FROM till WHERE id=? AND entity=?', i.till, c.entity), x = newId('sh'); await c.location(t.location); c.add("INSERT INTO shift(id,entity,till,location,staff,state,day,float_amount,opened) VALUES(?,?,?,?,?,'open',?,?,?)", x, c.entity, i.till, t.location, c.actor.staff, await c.day(t.location), i.float, c.now); return { id: x } }
  },
  'shift.cash': { roles: ['cashier', 'manager'], input: { shift: id, kind: oneOf('drop', 'paid_out', 'paid_in'), amount: int(1), reason: s() }, async run(c, i) { const sh = await openShift(c, i.shift); shiftGuard(c, i.shift); if (i.kind !== 'paid_in') inDrawer(c, i.shift, i.amount); const m = newId('cm'); c.add('INSERT INTO cash_move(id,entity,shift,kind,amount,reason,person,at) VALUES(?,?,?,?,?,?,?,?)', m, c.entity, i.shift, i.kind, i.amount, i.reason, c.actor.person, c.now); post(c, sh.day, 'cash:' + m, 'Till ' + i.kind, i.kind === 'drop' ? [['safe', i.amount], ['cash', -i.amount]] : i.kind === 'paid_out' ? [['expense:petty', i.amount], ['cash', -i.amount]] : [['cash', i.amount], ['safe', -i.amount]]) } },
  'shift.close': {
    roles: ['cashier', 'manager'], input: { shift: id, counted: int() },
    async run(c, i) {
      // The cashier counts their own till. One that was left open is counted by a manager of that store, or it would block the till and the month for good.
      const own = await c.db.one("SELECT * FROM shift WHERE id=? AND entity=? AND staff=? AND state='open'", i.shift, c.entity, c.actor.staff), sh = own ?? await c.db.must('SHIFT', "SELECT * FROM shift WHERE id=? AND entity=? AND state='open'", i.shift, c.entity)
      if (!own) need(c.near(sh.location, 'manager') && await c.db.one(`SELECT 1 FROM shift s WHERE s.id=?1 AND ${leftOpen('?2')}`, sh.id, await c.day(sh.location)), 'SHIFT')
      const expected = await expectedCash(c, sh), diff = i.counted - expected
      need(!(await c.db.one("SELECT 1 FROM refund WHERE shift=? AND state='pending'", sh.id)), 'REFUND_PENDING')
      c.guard('SHIFT', "EXISTS(SELECT 1 FROM shift WHERE id=? AND state='open')", sh.id)
      // Sales, refunds and cash movements all have to be the ones that were counted against.
      c.guard('SHIFT_MOVED', `${EXPECTED}=?2`, sh.id, expected)
      c.add('UPDATE shift SET state=?,counted=?,expected=?,closed=?,closer=? WHERE id=?', diff ? 'variance' : 'sealed', i.counted, expected, c.now, c.actor.staff, sh.id)
      if (diff) variance(c, 'till', sh.id, diff, 'Cash count differs', sh.day)
      return { state: diff ? 'variance' : 'sealed' }
    }
  },
  'shift.approve': {
    roles: ['manager', 'finance'], step: true, input: { shift: id, reason: s() },
    async run(c, i) {
      const sh = await c.db.must('SHIFT', "SELECT * FROM shift WHERE id=? AND entity=? AND state='variance'", i.shift, c.entity); need(!await c.db.one(`SELECT 1 FROM shift s WHERE s.id=?1 AND ${handled('?2')}`, sh.id, c.actor.person), 'SELF_APPROVAL', 403); c.at(sh.location, 'manager', 'finance')
      const diff = sh.counted - sh.expected
      c.guard('SHIFT', "EXISTS(SELECT 1 FROM shift WHERE id=? AND state='variance')", sh.id); c.add("UPDATE shift SET state='sealed',note=? WHERE id=?", i.reason, sh.id)
      c.add("UPDATE variance SET state='explained',owner=?,note=? WHERE entity=? AND kind='till' AND ref=?", c.actor.person, i.reason, c.entity, sh.id)
      post(c, await c.day(sh.location), 'till:' + sh.id, 'Till variance', [['cash', diff], ['cash_variance', -diff]], { original: sh.day.slice(0, 7) })
    }
  },
  'shift.adjust': { roles: ['finance'], input: { shift: id, amount: int(-10000000000), reason: s() }, async run(c, i) { const sh = await c.db.must('SHIFT', "SELECT * FROM shift WHERE id=? AND entity=? AND state='sealed'", i.shift, c.entity); c.at(sh.location, 'finance'); need(i.amount, 'AMOUNT', 400); const m = newId('cm'); c.add("INSERT INTO cash_move(id,entity,shift,kind,amount,reason,person,at) VALUES(?,?,?,'late_adjust',?,?,?,?)", m, c.entity, sh.id, i.amount, i.reason, c.actor.person, c.now); post(c, await c.day(sh.location), 'late:' + m, 'Late till adjustment', [['cash', i.amount], ['cash_variance', -i.amount]], { original: sh.day.slice(0, 7) }) } },
  'basket.suspend': { roles: ['cashier', 'manager'], input: { shift: id, lines: basketLines }, async run(c, i) { const sh = await openShift(c, i.shift), b = newId('bk'); shiftGuard(c, i.shift); c.add('INSERT INTO basket(id,entity,shift,location,body,expires) VALUES(?,?,?,?,?,?)', b, c.entity, sh.id, sh.location, JSON.stringify(i.lines), c.now + 30 * 60000); return { id: b, expires: c.now + 30 * 60000 } } },
  'basket.drop': { roles: ['cashier', 'manager'], input: { id }, async run(c, i) { await c.db.must('BASKET', "SELECT 1 FROM basket b JOIN shift s ON s.id=b.shift WHERE b.id=? AND b.entity=? AND s.staff=? AND s.state='open'", i.id, c.entity, c.actor.staff); c.add('DELETE FROM basket WHERE id=? AND entity=?', i.id, c.entity) } },
  'pos.sale': {
    roles: ['cashier', 'manager'],
    input: { shift: id, lines: basketLines, expect: int(), discount: opt(int(), 0), reason: opt(s(), ''), tenders: list(obj({ kind: oneOf('cash', 'transfer', 'qris', 'duitnow', 'gift_value'), amount: int(1), reference: opt(s(80, 4)), code: opt(s(40, 8)) }), 5), credit: opt(s(40)), promo: opt(s(40)), customer: opt(id), exchange: opt(id) },
    // An input that waits for approval is stored as typed, and a gift code is worth money, so the two never mix.
    dual: async (c, i) => { const ask = i.discount && !c.near((await c.db.one('SELECT location FROM shift WHERE id=? AND entity=?', i.shift, c.entity))?.location, 'manager', 'owner'); need(!ask || !i.tenders.some((t: Row) => t.code), 'GIFT_DISCOUNT'); return ask ? ['manager', 'owner'] : null },
    async run(c, i) {
      const sh = await openShift(c, i.shift); shiftGuard(c, i.shift)
      need(!i.discount || i.reason, 'REASON', 400); need(i.tenders.every((t: Row) => (t.kind === 'gift_value') === !!t.code), 'GIFT_CODE', 400); if (i.tenders.some((t: Row) => t.code)) await needApproval(c)
      if (i.exchange) await c.db.must('RETURN', "SELECT 1 FROM rma WHERE id=? AND entity=? AND state<>'refused'", i.exchange, c.entity), c.guard('EXCHANGED', 'NOT EXISTS(SELECT 1 FROM orders WHERE entity=? AND exchange_of=?)', c.entity, i.exchange)
      if (i.customer) await c.db.must('CUSTOMER', "SELECT 1 FROM customer WHERE id=? AND entity=? AND state='active'", i.customer, c.entity)
      const benefit = i.credit ? await c.db.must('CREDIT', "SELECT * FROM benefit WHERE entity=? AND code_hash=? AND state='granted' AND expires>?", c.entity, await sha(i.credit.trim().toUpperCase()), c.now) : null
      const d = await c.day(sh.location)
      const q = await priceQuote(c.db, { entity: c.entity, market: c.actor.market, currency: c.actor.currency, location: sh.location, channel: 'pos', lines: i.lines as any, benefit, promo: i.promo, counterDiscount: i.discount, now: c.now, day: d })
      if (i.promo) await promoCounts(c.db, c.entity, i.promo, q.lines)
      need(q.total === i.expect, 'PRICE_CHANGED', 409, { total: q.total }); need(i.tenders.reduce((a: number, t: Row) => a + t.amount, 0) === q.total, 'TENDER_TOTAL', 400)
      const placed = await placeOrder(c, { channel: 'pos', origin: 'pos', location: sh.location, fulfil: 'counter', lines: q.lines, total: q.total, tax: q.tax, fee: 0, pay: 'paid', slice: 'pos', benefit, customer: i.customer, exchangeOf: i.exchange })
      for (const t of i.tenders) await (t.code ? spend(c, placed, t, d, sh.id) : tender(c, placed, t, 'confirmed', d, sh.id))
      await fulfil(c, { id: placed.id, location: sh.location, pay: 'paid', origin: 'pos', fee: 0, total: q.total, currency: c.actor.currency, customer: i.customer, version: 1 }, placed.holds, placed.lines)
      return { id: placed.id, total: q.total }
    }
  },
  'receipt.reprint': { roles: ['cashier', 'manager'], input: { id }, async run(c, i) { const o = await order(c, i.id); c.at(o.location, 'cashier', 'manager') } },

  'tender.record': {
    roles: ['cashier', 'manager', 'finance'], place: i => i.order ? undefined : i.location, input: { order: opt(id), kind: kindsOfTender, amount: int(1), reference: opt(s(80, 4)), evidence: oneOf('provider_confirmed', 'cash_counted', 'screenshot'), shift: opt(id), location: opt(id) },
    async run(c, i) {
      const o: Row = i.order ? await order(c, i.order) : {}; if (o.id) c.at(o.location, 'cashier', 'manager', 'finance')
      if (i.kind === 'cash') { need(i.evidence === 'cash_counted' && i.shift, 'SHIFT', 400); await openShift(c, i.shift); shiftGuard(c, i.shift) } else need(i.evidence !== 'cash_counted', 'EVIDENCE', 400)
      const loc = o.location ?? i.location; need(loc, 'LOCATION', 400); const d = await c.day(loc)
      if (i.evidence === 'screenshot') { const t = await tender(c, o, { ...i, reference: null }, 'review', d, null, 'unverified'); return { id: t, state: 'review' } }
      const got = o.id ? await c.db.one("SELECT COALESCE(sum(CASE WHEN state='confirmed' THEN amount END),0) paid,sum(state='review' AND note<>'returned') review FROM tender WHERE order_id=?", o.id) : null
      // A cash sale at the counter is refused outright. Money that already moved is recorded and reviewed.
      if (got?.review) need(false, 'PAYMENT_UNRESOLVED')
      const fits = o.id && ['open'].includes(o.state) && (!o.expires || o.expires > c.now) && o.pay !== 'external' && got!.paid + i.amount <= o.total
      if (!fits) {
        need(i.kind !== 'cash', 'ORDER_CLOSED')
        const t = await tender(c, o, i, 'review', d, null, o.id ? 'late or excess' : 'unidentified'); if (o.id) bump(c, o, { pay: 'review' }); await openIssue(c, 'Payment needs matching', 'tender:' + t); return { id: t, state: 'review' }
      }
      bump(c, o, { pay: got!.paid + i.amount === o.total ? 'paid' : 'part' }); c.object = o.id
      return { id: await tender(c, o, i, 'confirmed', d, i.shift ?? null), state: 'confirmed' }
    }
  },
  'tender.match': {
    roles: ['finance'], place: (i, c) => orderAt(c, i.order), step: true, input: { id, order: id, reference: opt(s(80, 4)), reason: s() },
    async run(c, i) {
      const t = await c.db.must('TENDER', "SELECT * FROM tender WHERE id=? AND entity=? AND state='review' AND note<>'returned'", i.id, c.entity), o = await order(c, i.order)
      need(o.state === 'open' && o.pay !== 'external', 'ORDER_CLOSED'); need(t.reference || i.reference, 'REFERENCE_REQUIRED', 400); need(t.person !== c.actor.person, 'SELF_APPROVAL', 403)
      const paid = (await c.db.one("SELECT COALESCE(sum(amount),0) n FROM tender WHERE order_id=? AND state='confirmed'", o.id))!.n; need(paid + t.amount <= o.total, 'OVERPAID')
      bump(c, o, { pay: paid + t.amount === o.total ? 'paid' : 'part' }); c.object = t.id
      c.guard('TENDER', "EXISTS(SELECT 1 FROM tender WHERE id=? AND state='review' AND note<>'returned')", t.id)
      if (t.order_id !== o.id) await unblock(c, t.order_id, t.id)
      c.add("UPDATE tender SET state='confirmed',order_id=?,reference=COALESCE(reference,?),note='matched' WHERE id=?", o.id, i.reference ?? null, t.id)
      post(c, await c.day(o.location), await nextRef(c, 'match:' + t.id), 'Payment matched', [[t.note === 'unverified' ? account(t.kind) : 'unallocated', t.amount], ['deposits', -t.amount]])
    }
  },
  /** A payment that was put on the wrong order waits for its own one again. The wrong order asks for its money once more, and keeps its goods for at least a day. Once goods, units or money have moved, a refund is the way. */
  'tender.release': {
    roles: ['finance'], place: async (i, c) => orderAt(c, (await c.db.one('SELECT order_id FROM tender WHERE id=? AND entity=?', i.id, c.entity))?.order_id ?? ''), step: true, input: { id, reason: s() },
    async run(c, i) {
      const t = await c.db.must('TENDER', "SELECT * FROM tender WHERE id=? AND entity=? AND state='confirmed' AND order_id IS NOT NULL", i.id, c.entity), o = await order(c, t.order_id)
      const moved = "(EXISTS(SELECT 1 FROM order_line WHERE order_id=?1 AND (fulfilled>0 OR cancelled>0 AND ?3)) OR EXISTS(SELECT 1 FROM refund WHERE tender=?2 AND state<>'failed'))", live = ['open', 'held'].includes(o.state)
      need(!['cash', 'gift_value'].includes(t.kind) && !(await c.db.one(`SELECT ${moved} x`, o.id, t.id, live ? 1 : 0))!.x, 'TENDER_KEPT')
      const x = (await c.db.one("SELECT COALESCE(sum(CASE WHEN state='confirmed' THEN amount END),0) paid,COALESCE(sum(state='review' AND note<>'returned'),0) open FROM tender WHERE order_id=? AND id<>?", o.id, t.id))!
      noParcel(c, 'h.order_id=?', o.id); c.guard('TENDER_KEPT', 'NOT ' + moved, o.id, t.id, live ? 1 : 0); c.guard('TENDER', "EXISTS(SELECT 1 FROM tender WHERE id=? AND state='confirmed' AND order_id=?)", t.id, o.id)
      bump(c, o, { pay: x.open ? 'review' : x.paid >= o.total ? 'paid' : x.paid ? 'part' : 'unpaid', ...(live && o.expires ? { expires: Math.max(o.expires, c.now + DAY) } : {}) }); c.object = t.id
      c.add("UPDATE tender SET state='review',note='released',order_id=NULL WHERE id=?", t.id); owing(c, o.id)
      post(c, await c.day(o.location), await nextRef(c, 'release:' + t.id), 'Payment taken off an order', [['deposits', t.amount], ['unallocated', -t.amount]])
    }
  },
  'tender.dismiss': { roles: ['finance'], wide: true, input: { id, reason: s() }, async run(c, i) { const t = await c.db.must('TENDER', "SELECT * FROM tender WHERE id=? AND entity=? AND state='review' AND note='unverified'", i.id, c.entity); c.guard('TENDER', "EXISTS(SELECT 1 FROM tender WHERE id=? AND state='review' AND note='unverified')", t.id); await unblock(c, t.order_id, t.id); c.object = t.id; c.add('DELETE FROM tender WHERE id=?', t.id) } },
  // Money that arrived late, twice or without an order goes back where it came from.
  'tender.return': {
    roles: ['finance'], wide: true, dual: () => ['finance', 'owner'], input: { id, reference: s(80, 4), reason: s() },
    async run(c, i) {
      const t = await c.db.must('TENDER', "SELECT * FROM tender WHERE id=? AND entity=? AND state='review' AND note NOT IN ('unverified','returned')", i.id, c.entity)
      c.guard('TENDER', "EXISTS(SELECT 1 FROM tender WHERE id=? AND state='review' AND note=?)", t.id, t.note)
      await unblock(c, t.order_id, t.id); c.object = t.id
      c.add("UPDATE tender SET note='returned' WHERE id=?", t.id)
      post(c, localDay(c.actor.market === 'ID' ? 'Asia/Jakarta' : 'Asia/Kuala_Lumpur', c.now), 'payback:' + t.id, 'Payment sent back ' + i.reference, [['unallocated', t.amount], [account(t.kind), -t.amount]])
      return { id: t.id, state: 'returned' }
    }
  },
  'refund.request': {
    roles: ['cashier', 'manager', 'finance', 'care'], place: async (i, c) => (await c.db.one('SELECT location FROM orders WHERE id=? AND entity=?', i.order, c.entity))?.location, dual: () => ['finance', 'manager', 'owner'], input: { order: id, tender: id, amount: int(1), rma: opt(id), shift: opt(id), reason: s() },
    async run(c, i) {
      const o = await order(c, i.order), t = await c.db.must('TENDER', "SELECT * FROM tender WHERE id=? AND entity=? AND order_id=? AND state='confirmed'", i.tender, c.entity, o.id), r = newId('rf')
      let ceiling: number
      if (i.rma) { const x = await c.db.must('RETURN', "SELECT * FROM rma WHERE id=? AND entity=? AND order_id=? AND state IN ('received','closed')", i.rma, c.entity, o.id); ceiling = x.value }
      else {
        // Without a return, only goods that never left can be refunded.
        const l = await c.db.all('SELECT * FROM order_line WHERE order_id=?', o.id)
        ceiling = ['cancelled', 'expired'].includes(o.state) ? o.total : l.reduce((a, x) => a + x.net - Math.floor(x.net * (x.qty - x.cancelled) / x.qty), 0)
      }
      c.object = r
      c.add("INSERT INTO refund(id,entity,order_id,tender,rma,amount,state,reference,reason,shift,day,at) VALUES(?,?,?,?,?,?,'pending',NULL,?,?,?,?)", r, c.entity, o.id, t.id, i.rma ?? null, i.amount, i.reason, i.shift ?? null, await c.day(o.location), c.now)
      c.guard('REFUND_CEILING', "(SELECT COALESCE(sum(amount),0) FROM refund WHERE order_id=? AND rma IS ? AND state<>'failed')<=?", o.id, i.rma ?? null, ceiling); owing(c, o.id)
      return { id: r, state: 'pending' }
    }
  },
  'refund.confirm': {
    roles: ['finance', 'manager', 'cashier'], input: { id, outcome: oneOf('confirmed', 'failed'), reference: opt(s(80, 4)), shift: opt(id), reason: opt(s(), '') },
    async run(c, i) {
      const r = await c.db.must('REFUND', "SELECT r.*,t.kind,o.location FROM refund r JOIN tender t ON t.id=r.tender JOIN orders o ON o.id=r.order_id WHERE r.id=? AND r.entity=? AND r.state='pending'", i.id, c.entity)
      c.guard('REFUND', "EXISTS(SELECT 1 FROM refund WHERE id=? AND state='pending')", r.id)
      // Cash leaves the caller's own till. Everything else belongs to the store that sold the goods.
      if (r.kind !== 'cash' || i.outcome === 'failed') c.at(r.location, 'finance', 'manager', 'cashier')
      if (i.outcome === 'failed') { need(i.reason, 'REASON', 400); c.add("UPDATE refund SET state='failed' WHERE id=?", r.id); owing(c, r.order_id); return }
      if (r.kind === 'cash') { need(i.shift, 'SHIFT', 400); await openShift(c, i.shift); shiftGuard(c, i.shift); inDrawer(c, i.shift, r.amount) } else { need(i.reference || r.kind === 'gift_value', 'REFERENCE_REQUIRED', 400); need(c.has('finance', 'manager'), 'FORBIDDEN', 403) }
      // The day it was paid counts, in the books as in every report. It may have been asked for a month earlier.
      const day = await c.day(r.location); c.add("UPDATE refund SET state='confirmed',reference=?,shift=?,day=? WHERE id=?", i.reference ?? null, i.shift ?? null, day, r.id)
      if (r.kind === 'gift_value') {
        // Back to the same gift. An ended one opens again for the approved term, so the holder can use what was returned.
        const g = await c.db.must('GIFT_CODE', "SELECT g.id,json_extract(d.data,'$.valid_days') days FROM gift_value_entry e JOIN gift_value g ON g.id=e.gift JOIN doc d ON d.id=g.approval WHERE e.kind='used' AND e.ref=? AND g.entity=?", r.tender, c.entity)
        enter(c, g.id, 'returned', r.amount, r.id); if (g.days) c.add('UPDATE gift_value SET expires=max(expires,?) WHERE id=?', until(c.now, g.days), g.id)
      }
      let tax = 0
      if (r.rma) {
        // Tax follows the running total of the line, so several part refunds give back all of it and no more.
        const PAID = "(SELECT COALESCE(sum(f.amount),0) FROM refund f JOIN rma x ON x.id=f.rma WHERE x.line=? AND f.state='confirmed' AND f.id<>?)", l = await c.db.must('LINE', 'SELECT l.id,l.net,l.tax FROM rma x JOIN order_line l ON l.id=x.line WHERE x.id=?', r.rma), before = (await c.db.one(`SELECT ${PAID} n`, l.id, r.id))!.n
        const upto = (n: number) => l.net ? Math.round(n * l.tax / l.net) : 0
        c.guard('REFUND', PAID + '=?', l.id, r.id, before); tax = upto(before + r.amount) - upto(before)
      }
      post(c, day, 'refund:' + r.id, 'Refund', r.rma ? [['sales_returns', r.amount - tax], ['tax_payable', tax], [account(r.kind), -r.amount]] : [['deposits', r.amount], [account(r.kind), -r.amount]])
    }
  },

  'order.cancel': { roles: ['manager', 'care', 'cashier'], input: { id, reason: s() }, async run(c, i) { const o = await order(c, i.id); c.at(o.location, 'manager', 'care', 'cashier'); need(['open', 'held'].includes(o.state), 'ORDER_CLOSED'); need(o.pay !== 'external', 'MARKETPLACE_SOURCE'); noParcel(c, 'h.order_id=?', o.id); await closeOrder(c, o, 'cancelled', 'cancel') } },
  'order.cancel_units': {
    roles: ['manager', 'care', 'cashier'], input: { id, line: id, qty: int(1, 500), reason: s() },
    async run(c, i) {
      const o = await order(c, i.id); c.at(o.location, 'manager', 'care', 'cashier'); need(['open', 'held'].includes(o.state), 'ORDER_CLOSED'); need(o.pay !== 'external', 'MARKETPLACE_SOURCE')
      // An unpaid order still shows one total to pay, so it is cancelled whole and placed again.
      need(o.pay === 'paid', 'UNPAID'); noParcel(c, 'h.line=?', i.line)
      return { state: await cancelUnits(c, o, i.line, i.qty) }
    }
  },
  'pick.confirm': {
    roles: ['warehouse', 'cashier', 'manager', 'adviser'], input: { order: id, items: list(obj({ hold: id, barcode: s(64), lot_code: s(64), seal_ok: bool, leak_ok: bool }), 60, 1) },
    async run(c, i) {
      const o = await order(c, i.order); c.at(o.location, 'warehouse', 'cashier', 'manager', 'adviser'); need(o.state === 'open', 'ORDER_HELD'); need(['paid', 'external', 'unpaid', 'part'].includes(o.pay), 'PAYMENT_UNRESOLVED')
      const holds = await c.db.all("SELECT h.*,l.code,l.state ls,x.sku FROM hold h JOIN lot l ON l.id=h.lot JOIN order_line x ON x.id=h.line WHERE h.order_id=? AND h.state='held'", o.id)
      need(holds.length, 'NOTHING_RESERVED'); cleared(c, o.id)
      const scan = await scanner(c, i.items.map((x: Row) => x.barcode))
      for (const it of i.items) {
        const h = holds.find(x => x.id === it.hold); need(h, 'PICK_CHANGED')
        need(h.ls === 'released', 'LOT_HELD'); need(it.lot_code === h.code, 'WRONG_LOT'); need(scan(it.barcode).id === h.sku, 'WRONG_PACK'); need(it.seal_ok && it.leak_ok, 'PACK_CONDITION')
        c.guard('PICK_CHANGED', "EXISTS(SELECT 1 FROM hold WHERE id=? AND state='held' AND lot=? AND qty=?)", h.id, h.lot, h.qty); c.guard('LOT_HELD', "(SELECT state FROM lot WHERE id=?)='released'", h.lot)
        move(c, h.lot, h.qty, [h.location, 'reserved'], [h.location, 'picked'], 'pick', o.id); c.add("UPDATE hold SET state='picked' WHERE id=?", h.id)
      }
      const ready = holds.length === i.items.length
      bump(c, o, ready ? { ready_at: c.now } : {})
      if (ready && o.fulfil === 'pickup') c.add('INSERT INTO pickup(order_id,entity,hash) VALUES(?,?,?) ON CONFLICT DO NOTHING', o.id, c.entity, await sha(await pickupCode(c.env, o.id)))
      c.object = o.id; return { ready }
    }
  },
  // `qty` replaces only some of the units. `damaged` sets those that come out aside, so they are never sold, and then the same lot may replace them.
  'pick.swap': {
    roles: ['manager', 'warehouse'], input: { hold: id, lot: id, reason: s(), qty: opt(int(1, 500)), damaged: opt(bool, false) },
    async run(c, i) {
      const h = await c.db.must('HOLD', "SELECT h.*,x.sku FROM hold h JOIN order_line x ON x.id=h.line WHERE h.id=? AND h.entity=? AND h.state IN ('held','picked')", i.hold, c.entity), n = await lotOf(c, i.lot), old = await lotOf(c, h.lot), o = await order(c, h.order_id)
      c.at(h.location, 'manager', 'warehouse'); noParcel(c, 'h.id=?', h.id)
      need(n.sku === h.sku, 'WRONG_PACK'); need(n.state === 'released', 'LOT_HELD'); need(!n.expiry || n.expiry > c.now + 30 * DAY, 'LIFE_DATE')
      c.guard('PICK_CHANGED', 'EXISTS(SELECT 1 FROM hold WHERE id=? AND lot=? AND qty=?)', h.id, h.lot, h.qty); c.guard('LOT_HELD', "(SELECT state FROM lot WHERE id=?)='released'", n.id)
      const k = i.qty ?? h.qty, rest = h.qty - k, from = h.state === 'picked' ? 'picked' : 'reserved'; need(rest >= 0, 'QUANTITY')
      move(c, h.lot, k, [h.location, from], [h.location, old.state === 'released' ? i.damaged ? 'damaged' : 'available' : old.state === 'recalled' ? 'recall' : 'quarantine'], 'swap', o.id)
      move(c, n.id, k, [h.location, 'available'], [h.location, 'reserved'], 'swap', o.id); if (old.state !== 'released' || i.damaged) cutShares(c, ofLot, n.id)
      if (rest && n.id !== h.lot) {
        // The other units stay as they are, and the new ones are picked by themselves.
        c.add('UPDATE hold SET qty=? WHERE id=?', rest, h.id).add("INSERT INTO hold(id,entity,order_id,line,lot,location,qty,state,parcel) VALUES(?,?,?,?,?,?,?,'held',NULL)", newId('ho'), c.entity, o.id, h.line, n.id, h.location, k)
      } else {
        if (rest && from === 'picked') move(c, h.lot, rest, [h.location, 'picked'], [h.location, 'reserved'], 'swap', o.id)
        c.add("UPDATE hold SET lot=?,state='held' WHERE id=?", n.id, h.id)
      }
      bump(c, o, { ready_at: null }); c.add('DELETE FROM pickup WHERE order_id=? AND used=0', o.id)
    }
  },
  'order.unhold': { roles: ['manager', 'warehouse'], input: { id, reason: s() }, async run(c, i) { const o = await order(c, i.id); c.at(o.location, 'manager', 'warehouse'); need(o.state === 'held', 'ORDER_STATE'); c.guard('STILL_BLOCKED', "NOT EXISTS(SELECT 1 FROM oversell WHERE order_id=?1 AND state='open') AND NOT EXISTS(SELECT 1 FROM hold h JOIN lot l ON l.id=h.lot WHERE h.order_id=?1 AND h.state IN ('held','picked') AND l.state<>'released')", o.id); bump(c, o, { state: 'open' }) } },
  'order.collect': {
    roles: ['cashier', 'manager', 'adviser'], input: { code: opt(s(40)), order: opt(id), exception: opt(s()) },
    async run(c, i) {
      let p: Row
      if (i.code) p = await c.db.must('PICKUP_CODE', 'SELECT * FROM pickup WHERE hash=? AND entity=?', await sha(i.code.toUpperCase()), c.entity)
      else { need(i.order && i.exception, 'PICKUP_CODE', 400); p = await c.db.must('PICKUP_CODE', 'SELECT * FROM pickup WHERE order_id=? AND entity=?', i.order, c.entity) }
      need(!p.used, 'PICKUP_USED'); const o = await order(c, p.order_id); if (i.code) c.at(o.location, 'cashier', 'manager', 'adviser'); else need(c.near(o.location, 'manager'), 'FORBIDDEN', 403); need(o.state === 'open', 'ORDER_HELD'); cleared(c, o.id); labelled(c, o.id)
      c.guard('PICKUP_USED', 'EXISTS(SELECT 1 FROM pickup WHERE order_id=? AND used=0)', o.id)
      c.add('UPDATE pickup SET used=1,method=?,note=? WHERE order_id=?', i.code ? 'token' : 'manual', i.exception ?? '', o.id)
      const holds = await c.db.all("SELECT * FROM hold WHERE order_id=? AND state IN ('held','picked')", o.id); need(holds.every(h => h.state === 'picked'), 'NOT_READY')
      await fulfil(c, o, holds); c.object = o.id; return { id: o.id }
    }
  },
  'order.expect': expect,
  // The address itself is added to the answer after this is recorded, so it never reaches the log.
  'order.address': { roles: ['warehouse', 'manager'], input: { order: id, reason: opt(s(), 'Packing') }, async run(c, i) { const o = await order(c, i.order); c.at(o.location, 'warehouse', 'manager'); need(o.state === 'open' && o.fulfil === 'delivery', 'ORDER_STATE'); c.object = o.id; return { id: o.id } } },
  // The customer thought of the membership only after paying. Points and set credits end up where they would be if the till had known.
  'order.member': {
    roles: ['cashier', 'manager'], input: { order: id, customer: id }, place: async (i, c) => (await order(c, i.order)).location,
    async run(c, i) {
      const o = await order(c, i.order); need(o.channel === 'pos' && o.state === 'done' && !o.customer, 'ORDER_STATE'); need(o.at > c.now - JOIN_LIFE, 'JOIN_LATE'); c.object = o.id
      await c.db.must('CUSTOMER', "SELECT 1 FROM customer WHERE id=? AND entity=? AND state='active'", i.customer, c.entity); c.guard('CUSTOMER', "EXISTS(SELECT 1 FROM customer WHERE id=? AND state='active')", i.customer)
      const mine = { ...o, customer: i.customer }, back = await c.db.one("SELECT id FROM rma WHERE order_id=? AND state IN ('received','closed') ORDER BY at DESC,id LIMIT 1", o.id)
      bump(c, o, { customer: i.customer }); await earn(c, mine, await c.db.all('SELECT net,qty,fulfilled FROM order_line WHERE order_id=?', o.id)); if (back) await unearn(c, mine, i.customer, back.id)
      c.add("UPDATE benefit SET customer=? WHERE source_order=? AND customer IS NULL AND state='granted'", i.customer, o.id); return { id: o.id }
    }
  },
  // For the next shift and for whoever packs. It can name a person, so the trail only says that a note was written.
  'order.note': {
    roles: ['cashier', 'adviser', 'warehouse', 'manager', 'care', 'finance', 'owner'], input: { order: id, words: s(300) }, quiet: ['words'], place: async (i, c) => (await order(c, i.order)).location,
    async run(c, i) { const n = newId('on'); c.object = i.order; c.guard('ORDER_NOTES', '(SELECT count(*) FROM order_note WHERE order_id=?)<20', i.order).add('INSERT INTO order_note(id,entity,order_id,text,staff,at) VALUES(?,?,?,?,?,?)', n, c.entity, i.order, i.words.trim(), c.actor.staff, c.now); return { id: n } }
  },
  'order.unnote': {
    roles: ['cashier', 'adviser', 'warehouse', 'manager', 'care', 'finance', 'owner'], input: { id },
    async run(c, i) { const n = await c.db.must('NOTE_GONE', 'SELECT n.staff,n.order_id,o.location FROM order_note n JOIN orders o ON o.id=n.order_id WHERE n.id=? AND n.entity=?', i.id, c.entity); need(n.staff === c.actor.staff || c.near(n.location, 'manager', 'owner'), 'FORBIDDEN', 403); c.object = n.order_id; c.add('DELETE FROM order_note WHERE id=?', i.id) }
  },
  // The customer moved or made a typing mistake. The way of delivery and its fee stay as they were paid.
  'order.readdress': {
    roles: ['care', 'manager'], input: { order: id, address: s(400, 12), name: opt(s(80)), reason: s() },
    async run(c, i) {
      const o = await order(c, i.order); c.at(o.location, 'care', 'manager'); need(['open', 'held'].includes(o.state) && o.fulfil === 'delivery', 'ORDER_STATE'); c.object = o.id
      c.guard('ORDER_STATE', "EXISTS(SELECT 1 FROM orders WHERE id=? AND state IN ('open','held'))", o.id).guard('PARCEL_PACKED', "NOT EXISTS(SELECT 1 FROM parcel WHERE order_id=? AND state<>'cancelled')", o.id)
      c.add("UPDATE orders SET gift=json_set(COALESCE(gift,'{}'),'$.address',?,'$.moved',?) WHERE id=?", await seal(c.env, 'address', i.address), c.now, o.id)
      if (i.name) c.add("UPDATE orders SET gift=json_set(gift,'$.to',?) WHERE id=?", await seal(c.env, 'contact', i.name), o.id)
      return { id: o.id }
    }
  },
  'parcel.pack': {
    roles: ['warehouse', 'manager'], input: { order: id, holds: list(id, 60, 1), lane: opt(id), documents: opt(s(200), '') },
    async run(c, i) {
      const o = await order(c, i.order); c.at(o.location, 'warehouse', 'manager'); need(o.state === 'open' && ['delivery', 'marketplace'].includes(o.fulfil), 'ORDER_STATE'); need(['paid', 'external'].includes(o.pay), 'UNPAID')
      if (o.fulfil === 'delivery') {
        need(i.lane, 'LANE', 400); need(i.documents.trim(), 'PARCEL_DOCUMENTS', 400)
        c.guard('LANE_NOT_ACCEPTED', "EXISTS(SELECT 1 FROM doc WHERE id=? AND entity=? AND kind='lane' AND state='approved' AND expires>? AND json_extract(data,'$.direction')='outward')", i.lane, c.entity, c.now)
        // The carrier accepted a bottle size and a number of units. The quote kept to them, and another lane may be tighter.
        c.guard('LANE_LIMIT', "EXISTS(SELECT 1 FROM doc d WHERE d.id=?1 AND json_extract(d.data,'$.max_units')>=(SELECT sum(qty) FROM hold WHERE id IN (SELECT value FROM json_each(?2))) AND json_extract(d.data,'$.max_ml')*1000>=(SELECT max(k.volume_ul) FROM hold h JOIN order_line x ON x.id=h.line JOIN sku k ON k.id=x.sku WHERE h.id IN (SELECT value FROM json_each(?2))))", i.lane, JSON.stringify(i.holds))
      }
      need(o.fulfil !== 'delivery' || !JSON.parse(o.gift ?? '{}').ask_address || JSON.parse(o.gift).address, 'ADDRESS_WAITING')
      cleared(c, o.id); labelled(c, o.id)
      const p = newId('pa'); c.add("INSERT INTO parcel(id,entity,order_id,lane,state,evidence,at,moved_at) VALUES(?,?,?,?,'packed',?,?,?)", p, c.entity, o.id, i.lane ?? null, JSON.stringify({ documents: i.documents }), c.now, c.now)
      for (const h of i.holds) { c.guard('PICK_CHANGED', "EXISTS(SELECT 1 FROM hold h JOIN lot l ON l.id=h.lot WHERE h.id=? AND h.order_id=? AND h.state='picked' AND h.parcel IS NULL AND l.state='released')", h, o.id); c.add('UPDATE hold SET parcel=? WHERE id=?', p, h) }
      bump(c, o); c.object = p; return { id: p }
    }
  },
  'parcel.update': {
    roles: ['warehouse', 'manager'], input: { id, to: oneOf('label_unknown', 'labelled', 'accepted', 'delivered', 'failed', 'claim', 'cancelled'), tracking: opt(s(80)), evidence: s(300) },
    async run(c, i) {
      const p = await c.db.must('PARCEL', `SELECT p.*,o.location,${undone} undo FROM parcel p JOIN orders o ON o.id=p.order_id WHERE p.id=? AND p.entity=?`, i.id, c.entity); c.at(p.location, 'warehouse', 'manager')
      const next: Record<string, string[]> = { packed: ['label_unknown', 'labelled', 'cancelled'], label_unknown: ['labelled', 'cancelled'], labelled: ['accepted', 'cancelled'], accepted: ['delivered', 'failed', 'claim'], failed: ['delivered', 'claim'], delivered: ['claim'], claim: ['delivered'], cancelled: [] }
      // A claimed parcel can still turn up. Once it was given up as lost or came back, its buyer may have the money back already.
      need(next[p.state].includes(i.to) && !JSON.parse(p.evidence).lost && !JSON.parse(p.evidence).back, 'TRANSITION'); c.guard('PARCEL', `EXISTS(SELECT 1 FROM parcel WHERE id=? AND state=? AND ${stillOut()})`, p.id, p.state)
      // The marketplace cancelled what is in it. Those goods come out first, and what the buyer still wants is packed again.
      if (['label_unknown', 'labelled', 'accepted'].includes(i.to)) need(!p.undo, 'SOURCE_CANCELLED'), c.guard('SOURCE_CANCELLED', `NOT EXISTS(SELECT 1 FROM parcel p WHERE p.id=? AND ${undone})`, p.id)
      c.add('UPDATE parcel SET state=?,moved_at=?,tracking=COALESCE(?,tracking),evidence=? WHERE id=?', i.to, c.now, i.tracking ?? null, JSON.stringify({ ...JSON.parse(p.evidence), [i.to]: i.evidence }), p.id)
      // Goods count as dispatched only when the carrier has accepted them.
      if (i.to === 'accepted') { need(i.tracking || p.tracking, 'TRACKING', 400); await fulfil(c, await order(c, p.order_id), await c.db.all("SELECT * FROM hold WHERE parcel=? AND state='picked'", p.id)) }
      if (i.to === 'cancelled') c.add('UPDATE hold SET parcel=NULL WHERE parcel=?', p.id)
      if (i.to === 'claim') await openIssue(c, 'Carrier claim', 'claim:' + p.id)
      return { state: i.to }
    }
  },
  // The carrier lost it. Nothing comes back, so each unit is written down as a return without goods, and the buyer can be paid back like after any other return. The cost stays a cost.
  'parcel.lost': {
    roles: ['manager'], input: { id, evidence: s(300) },
    async run(c, i) {
      const p = await c.db.must('PARCEL', `SELECT p.*,o.location FROM parcel p JOIN orders o ON o.id=p.order_id WHERE p.id=? AND p.entity=? AND p.state='claim' AND ${stillOut('p.')}`, i.id, c.entity); c.at(p.location, 'manager')
      c.guard('PARCEL', `EXISTS(SELECT 1 FROM parcel WHERE id=? AND state='claim' AND ${stillOut()})`, p.id)
      const units = await undelivered(c, p, i.evidence, (r, h, n) => { move(c, h.lot, n, [h.location, 'sold'], [h.location, 'disposed'], 'parcel lost', r); return ['unknown', 'closed', 'lost', c.now] })
      c.add("UPDATE parcel SET evidence=json_set(evidence,'$.lost',?) WHERE id=?", i.evidence, p.id); c.object = p.id; return { id: p.id, units }
    }
  },
  // The carrier could not hand it over and brought it back. The goods wait to be checked like any other return, and the buyer can be paid back.
  'parcel.back': {
    roles: ['warehouse', 'manager'], input: { id, location: id, seal: oneOf('sealed', 'opened', 'unknown'), evidence: s(300) },
    async run(c, i) {
      const p = await c.db.must('PARCEL', `SELECT p.*,o.location FROM parcel p JOIN orders o ON o.id=p.order_id WHERE p.id=? AND p.entity=? AND p.state IN ('failed','claim') AND ${stillOut('p.')}`, i.id, c.entity); c.at(p.location, 'warehouse', 'manager'); await c.location(i.location)
      c.guard('PARCEL', `EXISTS(SELECT 1 FROM parcel WHERE id=? AND state=? AND ${stillOut()})`, p.id, p.state)
      const recalled = new Set((await c.db.all("SELECT DISTINCT l.id FROM hold h JOIN lot l ON l.id=h.lot WHERE h.parcel=? AND l.state='recalled'", p.id)).map(l => l.id))
      const units = await undelivered(c, p, i.evidence, (r, h, n) => { move(c, h.lot, n, [h.location, 'sold'], [i.location, recalled.has(h.lot) ? 'recall' : 'quarantine'], 'return', r); return [i.seal, 'received', null, c.now + 14 * DAY] })
      c.add("UPDATE parcel SET evidence=json_set(evidence,'$.back',?) WHERE id=?", i.evidence, p.id); c.object = p.id; return { id: p.id, units }
    }
  },
  // Customers may bring goods back to any store. Turning them away is for the store that sold them.
  'rma.open': {
    roles: ['cashier', 'manager', 'care'], input: { order: id, line: id, qty: int(1, 500), reason: s(), seal: oneOf('sealed', 'opened', 'unknown'), window_days: opt(int(1, 90), 14) },
    async run(c, i) {
      const o = await order(c, i.order), l = await c.db.must('LINE', 'SELECT * FROM order_line WHERE id=? AND order_id=?', i.line, o.id)
      // Each return is worth what is still missing from the line's share, so all returns together never pass what was paid.
      const seen = (await c.db.one(`SELECT ${OPEN} v`, l.id))!.v as string, [qty, given] = seen.split(':').map(Number)
      const r = newId('rm'), value = Math.max(0, Math.floor(l.net * (qty + i.qty) / l.qty) - given)
      c.guard('RETURN', OPEN + '=?', l.id, seen)
      c.add("INSERT INTO rma(id,entity,order_id,line,lot,qty,reason,seal,state,disposition,value,due,at) VALUES(?,?,?,?,NULL,?,?,?,'requested',NULL,?,?,?)", r, c.entity, o.id, l.id, i.qty, i.reason, i.seal, value, c.now + i.window_days * DAY, c.now); c.object = r; return { id: r, value }
    }
  },
  'rma.receive': {
    roles: ['cashier', 'manager', 'warehouse'], input: { id, lot: id, location: id, seal: oneOf('sealed', 'opened', 'unknown'), qty: opt(int(1, 500)) }, place: i => i.location,
    // `qty` takes in part of a return, for a customer who brings fewer units or units of two lots. The others wait under a request of their own.
    async run(c, i) {
      const r = await c.db.must('RETURN', "SELECT * FROM rma WHERE id=? AND entity=? AND state='requested'", i.id, c.entity), l = await c.db.must('LINE', 'SELECT * FROM order_line WHERE id=?', r.line)
      const n = i.qty ?? r.qty, over = r.qty - n; need(over >= 0, 'QUANTITY')
      const h = await c.db.must('LOT_NOT_SOLD', "SELECT * FROM hold WHERE line=? AND lot=? AND state='done' AND qty>=?", r.line, i.lot, n); await c.location(i.location)
      c.guard('RETURN', "EXISTS(SELECT 1 FROM rma WHERE id=? AND state='requested' AND qty=?)", r.id, r.qty)
      const value = over ? Math.floor(r.value * n / r.qty) : r.value, rest = over ? newId('rm') : undefined
      c.add("UPDATE rma SET state='received',lot=?,seal=?,qty=?,value=? WHERE id=?", i.lot, i.seal, n, value, r.id)
      if (rest) {
        // An exchange was worked out with the whole value.
        c.guard('EXCHANGED', 'NOT EXISTS(SELECT 1 FROM orders WHERE entity=? AND exchange_of=?)', c.entity, r.id)
        c.add("INSERT INTO rma(id,entity,order_id,line,lot,qty,reason,seal,state,disposition,value,due,at) VALUES(?,?,?,?,NULL,?,?,?,'requested',NULL,?,?,?)", rest, c.entity, r.order_id, r.line, over, r.reason, r.seal, r.value - value, r.due, r.at); c.detail = { rest }
      }
      c.guard('LOT_NOT_SOLD', "(SELECT sum(qty) FROM rma WHERE line=?1 AND lot=?2 AND state IN ('received','closed'))<=(SELECT sum(qty) FROM hold WHERE line=?1 AND lot=?2 AND state='done')", r.line, i.lot)
      // Every return waits in quarantine, whatever a marketplace has already refunded. A recalled lot goes straight to recall.
      move(c, i.lot, n, [h.location, 'sold'], [i.location, (await lotOf(c, i.lot)).state === 'recalled' ? 'recall' : 'quarantine'], 'return', r.id)
      await undo(c, await order(c, r.order_id), await c.day(i.location), [{ line: l.id, rma: r.id, qty: n }]); return rest ? { id: r.id, rest, waiting: over } : { id: r.id }
    }
  },
  'rma.close': {
    roles: ['manager', 'safety'], input: { id, disposition: oneOf('restock', 'dispose', 'supplier'), location: id, reason: s() }, place: i => i.location,
    async run(c, i) {
      const r = await c.db.must('RETURN', "SELECT * FROM rma WHERE id=? AND entity=? AND state='received'", i.id, c.entity), l = await lotOf(c, r.lot), d = await c.day(i.location), cost = l.unit_cost * r.qty
      if (i.disposition === 'restock') { need(r.seal === 'sealed', 'OPENED_BOTTLE'); need(l.state === 'released', 'LOT_HELD') }
      if (i.disposition === 'supplier') { need(l.ownership !== 'own', 'OWNERSHIP'); returnable(c, l) }
      c.guard('RETURN_LOCATION', "EXISTS(SELECT 1 FROM movement WHERE entity=? AND ref=? AND reason='return' AND to_loc=?)", c.entity, r.id, i.location)
      c.guard('RETURN', "EXISTS(SELECT 1 FROM rma WHERE id=? AND state='received')", r.id); c.add("UPDATE rma SET state='closed',disposition=? WHERE id=?", i.disposition, r.id)
      move(c, r.lot, r.qty, [i.location, l.state === 'recalled' ? 'recall' : 'quarantine'], [i.location, i.disposition === 'restock' ? 'available' : i.disposition === 'dispose' ? 'disposed' : 'supplier_return'], 'return ' + i.disposition, r.id)
      if (l.ownership === 'consignment') {
        if (i.disposition === 'dispose') return
        // Paid supplier history stays as it was. The correction points at the statement it adjusts.
        const src = (await c.db.one('SELECT max(i.statement) statement,sum(h.qty) qty,sum(i.amount) amount,sum(i.gross) gross FROM consign_item i JOIN hold h ON h.id=i.ref WHERE h.line=? AND h.lot=?', r.line, r.lot))!
        // Only what this sale left owing is taken back, in shares that add up however many returns it takes.
        const BACK = "(SELECT COALESCE(sum(qty),0) FROM rma WHERE line=? AND lot=? AND id<>? AND state='closed' AND disposition<>'dispose')", before = (await c.db.one(`SELECT ${BACK} n`, r.line, r.lot, r.id))!.n
        const back = (n: number) => Math.floor(n * (before + r.qty) / src.qty) - Math.floor(n * before / src.qty), amount = back(src.amount), gross = back(src.gross)
        c.guard('RETURN', BACK + '=?', r.line, r.lot, r.id, before)
        c.add('INSERT INTO consign_item(ref,entity,supplier,lot,amount,gross,commission,adjusts,at) VALUES(?,?,?,?,?,?,?,?,?)', r.id, c.entity, l.supplier, l.id, -amount, -gross, src.gross ? amount - gross : 0, src.statement, c.now)
        post(c, d, 'return:' + r.id, 'Consignment return', [['payable:consignment', amount], ['cogs', -amount]])
      } else if (i.disposition === 'restock') post(c, d, 'return:' + r.id, 'Return to stock', [['inventory', cost], ['cogs', -cost]])
      else if (i.disposition === 'supplier') post(c, d, 'return:' + r.id, 'Return to supplier', [['payable:supplier', cost], ['cogs', -cost]])
    }
  },
  // The customer can't come in time. The order page shows the day too, so both know it. A marketplace keeps its own deadline.
  'rma.extend': {
    roles: ['manager', 'care'], input: { id, day, reason: s() },
    async run(c, i) {
      const r = await c.db.must('RETURN', "SELECT x.due,x.at,o.location,l.tz FROM rma x JOIN orders o ON o.id=x.order_id JOIN location l ON l.id=o.location WHERE x.id=? AND x.entity=? AND x.state='requested' AND o.pay<>'external'", i.id, c.entity); c.at(r.location, 'manager', 'care')
      const due = endOf(r.tz, i.day); need(due > Math.max(r.due, c.now) && i.day <= localDay(r.tz, r.at + RETURN_LIFE), 'RETURN_DAY'); c.object = i.id
      c.guard('RETURN', "EXISTS(SELECT 1 FROM rma WHERE id=? AND state='requested' AND due=?)", i.id, r.due).add('UPDATE rma SET due=? WHERE id=?', due, i.id); return { id: i.id, day: i.day }
    }
  },
  'rma.refuse': { roles: ['manager'], input: { id, reason: s() }, async run(c, i) { const r = await c.db.must('RETURN', "SELECT o.location FROM rma x JOIN orders o ON o.id=x.order_id WHERE x.id=? AND x.entity=? AND x.state='requested'", i.id, c.entity); c.at(r.location, 'manager'); c.guard('RETURN', "EXISTS(SELECT 1 FROM rma WHERE id=? AND state='requested')", i.id); c.add("UPDATE rma SET state='refused' WHERE id=?", i.id) } },
  'consign.settle': {
    // A request that could never be booked is refused before anyone is asked to agree to it.
    roles: ['finance'], wide: true, dual: async (c, i) => { await settling(c, i); return ['finance', 'owner'] }, input: { supplier: id, day, expect: int(-10000000000) },
    async run(c, i) {
      const { n, gross, commission } = await settling(c, i), st = newId('cs')
      c.add("INSERT INTO consign_statement(id,entity,supplier,amount,gross,commission,state,day,at) VALUES(?,?,?,?,?,?,'paid',?,?)", st, c.entity, i.supplier, n, gross, commission, i.day, c.now)
      c.guard('AMOUNT_CHANGED', '(SELECT sum(amount) FROM consign_item WHERE entity=? AND supplier=? AND statement IS NULL)=?', c.entity, i.supplier, n)
      c.add('UPDATE consign_item SET statement=? WHERE entity=? AND supplier=? AND statement IS NULL', st, c.entity, i.supplier); post(c, i.day, 'consign:' + st, 'Consignment settlement', [['payable:consignment', n], ['bank', -n]]); return { id: st, amount: n, gross, commission }
    }
  },

  'recall.open': {
    roles: ['safety', 'owner', 'manager'], input: { lot: id, reason: s() },
    async run(c, i) {
      await lotOf(c, i.lot)
      // Worked out inside every write, so a set assembled a moment ago is recalled with its vial.
      const IN = covered('?')
      const js = i.lot as string, r = newId('rc'), lots = (await c.db.one(`SELECT count(*) n FROM lot WHERE id IN ${IN}`, js))!.n as number
      c.guard('RECALLED', `NOT EXISTS(SELECT 1 FROM recall WHERE entity=? AND state='open' AND lot IN ${inside('?')})`, c.entity, js)
      c.add("INSERT INTO recall(id,entity,lot,reason,state,affected,at) VALUES(?,?,?,?,'open',0,?)", r, c.entity, i.lot, i.reason, c.now)
      c.add(`UPDATE lot SET state='recalled',rev=rev+1 WHERE entity=? AND id IN ${IN}`, c.entity, js)
      c.add(`INSERT INTO recall_item(recall,kind,target,qty,state) SELECT ?,'lot',s.lot||'@'||s.location||'#'||s.bucket,s.qty,'open' FROM stock s WHERE s.entity=? AND s.qty>0 AND s.bucket NOT IN ('sold','consumed','disposed') AND s.lot IN ${IN}`, r, c.entity, js)
      c.add(`INSERT INTO recall_item(recall,kind,target,qty,state) SELECT ?,'order',h.order_id,sum(h.qty),'open' FROM hold h WHERE h.entity=? AND h.state IN ('held','picked') AND h.lot IN ${IN} GROUP BY h.order_id`, r, c.entity, js)
      c.add(`INSERT INTO recall_item(recall,kind,target,qty,state) SELECT ?,'contact',h.order_id,sum(h.qty),CASE WHEN o.customer IS NULL AND o.lookup_hash IS NULL THEN 'unreachable' ELSE 'open' END FROM hold h JOIN orders o ON o.id=h.order_id WHERE h.entity=? AND h.state='done' AND h.lot IN ${IN} GROUP BY h.order_id`, r, c.entity, js)
      // Samples, refills and trade parcels carry the lot to people without an order line.
      c.add(`INSERT INTO recall_item(recall,kind,target,qty,state) SELECT ?,'contact','sample:'||id,1,'open' FROM sample_event WHERE entity=? AND lot IN ${IN}`, r, c.entity, js)
      c.add(`INSERT INTO recall_item(recall,kind,target,qty,state) SELECT ?,'contact','refill:'||ref,sum(qty),'open' FROM movement WHERE entity=? AND reason='refill' AND lot IN ${IN} GROUP BY ref`, r, c.entity, js)
      c.add(`INSERT INTO recall_item(recall,kind,target,qty,state) SELECT ?,CASE state WHEN 'reserved' THEN 'order' ELSE 'contact' END,'trade:'||id,qty-back,CASE state WHEN 'purged' THEN 'unreachable' ELSE 'open' END FROM trade_parcel WHERE entity=? AND state IN ('reserved','sent','purged') AND problem<>'RELEASED' AND qty>back AND lot IN ${IN}`, r, c.entity, js)
      c.add(`INSERT INTO recall_item(recall,kind,target,qty,state) SELECT ?,'transfer',id,sent,'open' FROM transfer WHERE entity=? AND state='sent' AND lot IN ${IN}`, r, c.entity, js)
      c.add(`INSERT INTO recall_item(recall,kind,target,qty,state) SELECT DISTINCT ?,'listing',g.connection||'/'||g.item||'/'||g.variation,0,'open' FROM listing g JOIN lot l ON l.sku=g.sku WHERE g.entity=? AND g.state='mapped' AND l.id IN ${IN}`, r, c.entity, js)
      c.add(`UPDATE orders SET state='held',version=version+1 WHERE state='open' AND id IN (SELECT order_id FROM hold WHERE entity=? AND state IN ('held','picked') AND lot IN ${IN})`, c.entity, js)
      c.add(`INSERT INTO movement(entity,lot,qty,from_loc,from_bucket,to_loc,to_bucket,reason,ref,person,at) SELECT entity,lot,qty,location,bucket,location,'recall','recall',?,?,? FROM stock WHERE entity=? AND qty>0 AND bucket IN ('available','quarantine','tester') AND lot IN ${IN}`, r, c.actor.person, c.now, c.entity, js)
      cutShares(c, `SELECT sku FROM lot WHERE id IN ${covered('?2')}`, js)
      c.add('UPDATE recall SET affected=(SELECT count(*) FROM recall_item WHERE recall=?1) WHERE id=?1', r)
      c.object = r; return { id: r, lots }
    }
  },
  'recall.resolve': { roles: ['safety'], input: { recall: id, kind: oneOf('lot', 'order', 'transfer', 'listing', 'contact'), target: s(200), decision: s(300), state: oneOf('resolved', 'unreachable') }, async run(c, i) { await c.db.must('RECALL', "SELECT 1 FROM recall r JOIN recall_item x ON x.recall=r.id WHERE r.id=? AND r.entity=? AND r.state='open' AND x.kind=? AND x.target=?", i.recall, c.entity, i.kind, i.target); need(i.kind === 'contact' || i.state === 'resolved', 'DECISION', 400); c.object = i.recall; c.add('UPDATE recall_item SET state=?,decision=?,person=? WHERE recall=? AND kind=? AND target=?', i.state, i.decision, c.actor.person, i.recall, i.kind, i.target) } },
  'recall.close': { roles: ['safety'], dual: () => ['owner', 'safety'], input: { id, preventive: s(400) }, async run(c, i) { await c.db.must('RECALL', "SELECT 1 FROM recall WHERE id=? AND entity=? AND state='open'", i.id, c.entity); c.guard('RECALL_OPEN_ITEMS', "NOT EXISTS(SELECT 1 FROM recall_item WHERE recall=? AND (state='open' OR decision=''))", i.id); c.add("UPDATE recall SET state='closed' WHERE id=?", i.id) } }
})
export const pickupCode = async (env: Ctx['env'], orderId: string) => (await mac(env, 'pickup', orderId)).slice(0, 10).toUpperCase()
