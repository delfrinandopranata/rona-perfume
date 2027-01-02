// Business accounts: accepted quotes, deposits, per-recipient reservations and dispatch.
import { DAY, day, id, int, list, need, newId, obj, oneOf, opt, s, seal } from '../core.ts'
import type { Row } from '../core.ts'
import { define } from '../bus.ts'
import type { Ctx, Role } from '../bus.ts'
import { move, post, owed } from '../books.ts'
import { released, releasedOf } from '../policy.ts'
import { lotOf } from './supply.ts'

const floor: Role[] = ['manager', 'warehouse']
/** Parcels that still count against a quote. A released parcel gives its units back. */
const COUNTED = "NOT (p.state='purged' AND p.problem='RELEASED')"
const goodAddress = (a: string) => a.trim().length >= 12
export const quoteLines = (data: Row) => (data.lines as string[]).map(l => { const [sku, qty, unit] = l.split('|'); return { sku, qty: +qty, unit: +unit } })
/** The unit price once this many units of a product are taken. Without a tier it is the price of the line. */
export const unitAt = (data: Row, sku: string, units: number) => { const line = quoteLines(data).find(l => l.sku === sku)?.unit ?? 0; return ((data.tiers ?? []) as string[]).map(t => t.split('|')).filter(t => t[0] === sku && +t[1] <= units).reduce((a, t) => Math.min(a, +t[2]), line) }
/** The tax rule in force for each tax class on a day. */
export const taxRules = async (c: Ctx, d: string) => { const m = new Map<string, number>(); for (const t of await c.db.all("SELECT json_extract(data,'$.tax_class') k,json_extract(data,'$.rate_bp') bp FROM doc WHERE entity=? AND kind='tax' AND state='approved' AND json_extract(data,'$.starts')<=? ORDER BY json_extract(data,'$.starts')", c.entity, d)) m.set(t.k, t.bp); return m }
/** Quoted unit prices include tax. */
export const taxIn = (value: number, bp: number) => value - Math.round(value * 10000 / (10000 + bp))
const balanceSql = "(SELECT COALESCE(sum(amount),0) FROM running WHERE entity=? AND kind='ledger' AND key=?)"
const balance = async (c: Ctx, account: string) => (await c.db.one(`SELECT ${balanceSql} n`, c.entity, account))!.n as number

async function quoteOf(c: Ctx, quote: string, ...states: string[]) {
  const q = await c.db.must('QUOTE', "SELECT * FROM doc WHERE id=? AND entity=? AND kind='trade_quote' AND state IN (SELECT value FROM json_each(?))", quote, c.entity, JSON.stringify(states))
  return { q, j: JSON.parse(q.data) as Row }
}
async function accountOf(c: Ctx, account: string) {
  const a = await c.db.must('TRADE_ACCOUNT', "SELECT * FROM doc WHERE id=? AND entity=? AND kind='trade_account' AND state='approved' AND expires>?", account, c.entity, c.now), j = JSON.parse(a.data)
  need(j.territories.includes(c.actor.market), 'TERRITORY')
  return j as Row
}
/** Older parcels carry no price of their own. */
const priceOf = (p: Row, data: Row): number => p.unit ?? quoteLines(data).find(l => l.sku === p.sku)?.unit ?? 0
/** Parcels not sent yet follow the tier of all units now taken. Sent parcels are invoiced and keep their price. */
const reprice = (c: Ctx, quote: string, sku: string, unit: number) => c.add("UPDATE trade_parcel SET unit=? WHERE quote=? AND sku=? AND state IN ('held','reserved')", unit, quote, sku)
/** What an account owes, has prepaid, and has reserved but not yet received. */
export const standing = async (c: Ctx, account: string) => (await standings(c, [account]))(account)
/** The same for many accounts in two reads, because a list of buyers has to fit the 50 reads of the free plan. */
export async function standings(c: Ctx, accounts: string[]) {
  const ids = JSON.stringify(accounts), [sums, open] = await Promise.all([
    c.db.all("SELECT r.key,sum(r.amount) n FROM json_each(?2) v CROSS JOIN running r ON r.entity=?1 AND r.kind='ledger' AND r.key IN ('receivable:trade:'||v.value,'deposits:trade:'||v.value) GROUP BY r.key", c.entity, ids),
    c.db.all("SELECT p.sku,p.qty,p.unit,d.data,json_extract(d.data,'$.account') account FROM trade_parcel p JOIN doc d ON d.id=p.quote WHERE p.entity=?1 AND p.state IN ('held','reserved') AND json_extract(d.data,'$.account') IN (SELECT value FROM json_each(?2))", c.entity, ids)])
  const sum = new Map(sums.map(r => [r.key as string, r.n as number])), parcels = new Map<string, number>(), reserved = new Map<string, number>()
  for (const p of open) { parcels.set(p.account, (parcels.get(p.account) ?? 0) + 1); reserved.set(p.account, (reserved.get(p.account) ?? 0) + p.qty * priceOf(p, JSON.parse(p.data))) }
  return (id: string) => ({ owed: sum.get('receivable:trade:' + id) ?? 0, prepaid: 0 - (sum.get('deposits:trade:' + id) ?? 0), reserved: reserved.get(id) ?? 0, parcels: parcels.get(id) ?? 0 })
}
/** Where units go that do not leave after all. */
const shelf = (l: Row) => l.state === 'released' ? 'available' : l.state === 'recalled' ? 'recall' : 'quarantine'
/** What a buyer paid on one quote, less what was given back. */
const PAID = "((SELECT COALESCE(sum(amount),0) FROM tender WHERE entity=?1 AND note='trade:'||?2 AND state='confirmed')-(SELECT COALESCE(sum(amount),0) FROM trade_refund WHERE entity=?1 AND quote=?2))"
const paidOn = async (c: Ctx, quote: string) => (await c.db.one(`SELECT ${PAID} n`, c.entity, quote))!.n as number
async function lotFor(c: Ctx, sku: string, location: string, not = '') {
  return (await lotsFor(c, [sku], location, not))(sku)
}
/** Every product of an order in one read. */
async function lotsFor(c: Ctx, skus: string[], location: string, not = '') {
  const rows = await c.db.all("SELECT l.sku,s.lot,s.qty FROM lot l CROSS JOIN stock s ON s.entity=l.entity AND s.lot=l.id WHERE l.entity=? AND s.location=? AND s.bucket='available' AND l.sku IN (SELECT value FROM json_each(?)) AND l.state='released' AND (l.expiry IS NULL OR l.expiry>?) AND l.id<>? ORDER BY l.expiry IS NULL,l.expiry,l.received_at", c.entity, location, JSON.stringify(skus), c.now + 30 * DAY, not), used = new Map<string, number>()
  // One lot when one holds them all, else the lots that run out first, one after the other.
  return (sku: string) => ({ take: (n: number): Part[] => {
    const here = rows.map(x => ({ lot: x.lot as string, qty: x.sku === sku ? x.qty - (used.get(x.lot) ?? 0) : 0 })).filter(x => x.qty > 0), one = here.find(x => x.qty >= n), out: Part[] = []; let left = n
    for (const x of one ? [one] : here) { const qty = Math.min(left, x.qty); if (qty) out.push({ lot: x.lot, qty }); left -= qty }
    need(!left, 'SHORT', 409, { sku }); for (const x of out) used.set(x.lot, (used.get(x.lot) ?? 0) + x.qty); return out
  } })
}
/** Units of one product from one lot. A parcel holds one of these, so a recall and a return always know the lot. */
interface Part { lot: string; qty: number }
/** Gives a parcel (p) the first part and makes a parcel with the same address and price for each of the others. */
function spread(c: Ctx, p: Row, parts: Part[], why: string) {
  parts.forEach(({ lot, qty }, n) => {
    const to = n ? newId('tp') : p.id; move(c, lot, qty, [p.location, 'available'], [p.location, 'reserved'], why, to); c.guard('LOT_HELD', "(SELECT state FROM lot WHERE id=?)='released'", lot)
    if (n) c.add("INSERT INTO trade_parcel(id,entity,quote,recipient_enc,sku,qty,state,problem,lot,location,purge_at,unit) SELECT ?,entity,quote,recipient_enc,sku,CAST(? AS INTEGER),'reserved','',?,location,purge_at,unit FROM trade_parcel WHERE id=?", to, qty, lot, p.id)
    else c.add('UPDATE trade_parcel SET lot=?,qty=CAST(? AS INTEGER) WHERE id=?', lot, qty, p.id)
  })
}
/** Units promised to other channels stay theirs. */
const keepAllocated = (c: Ctx, sku: string, location: string) => c.guard('ALLOCATED', 'COALESCE((SELECT qty FROM free_stock WHERE entity=?1 AND location=?2 AND sku=?3),0)>=COALESCE((SELECT sum(exposure) FROM allocation WHERE entity=?1 AND location=?2 AND sku=?3),0)', c.entity, location, sku)
const parcelOf = async (c: Ctx, parcel: string, ...states: string[]) => {
  const p = await c.db.must('PARCEL', `SELECT * FROM trade_parcel WHERE id=? AND entity=? AND state IN (${states.map(() => '?').join(',')})`, parcel, c.entity, ...states)
  c.at(p.location, ...floor); c.guard('PARCEL', 'EXISTS(SELECT 1 FROM trade_parcel WHERE id=? AND state=?)', p.id, p.state); c.object = p.id
  return p
}

define({
  'trade.accept': {
    roles: ['buyer', 'manager'], input: { quote: id, rev: int(1), artwork: s(80), evidence: s(200) },
    // The buyer signs one artwork edition of one revision. Anything else needs a new approval.
    async run(c, i) {
      const { q, j } = await quoteOf(c, i.quote, 'approved'); need(q.rev === i.rev, 'STALE'); need(q.expires > c.now, 'QUOTE_EXPIRED')
      need(i.artwork === j.artwork, 'ARTWORK_APPROVAL', 409, { edition: j.artwork }); await accountOf(c, j.account); c.at(j.location, 'buyer', 'manager'); await c.location(j.location)
      const data = JSON.stringify({ ...j, artwork_ok: i.artwork }); c.object = q.id; c.revision = q.rev
      c.guard('STALE', "EXISTS(SELECT 1 FROM doc WHERE id=? AND rev=? AND state='approved')", q.id, q.rev)
      c.add("UPDATE doc SET state='accepted',data=?,updated=? WHERE id=?", data, c.now, q.id)
      c.add("INSERT INTO doc_rev(id,rev,state,data,person,note,at) VALUES(?,?,'accepted',?,?,?,?)", q.id, q.rev, data, c.actor.person, i.evidence, c.now)
      return { id: q.id, state: 'accepted' }
    }
  },
  // An accepted order that needs more time keeps its prices, so a second person agrees. Once its last day has passed it needs a new price, and so a new quote.
  'trade.extend': {
    roles: ['buyer', 'manager'], place: async (i, c) => (await c.db.one("SELECT json_extract(data,'$.location') at FROM doc WHERE id=? AND entity=? AND kind='trade_quote'", i.quote, c.entity))?.at, dual: () => ['finance', 'owner'], input: { quote: id, until: day, reason: s() },
    async run(c, i) {
      const { q, j } = await quoteOf(c, i.quote, 'accepted'); need(q.expires > c.now, 'QUOTE_EXPIRED'); await accountOf(c, j.account)
      const ends = Date.parse(i.until + 'T00:00:00Z') + DAY, data = JSON.stringify({ ...j, expires: i.until }); need(ends > q.expires, 'QUOTE_UNTIL'); c.object = q.id; c.revision = q.rev; c.detail = { was: { expires: j.expires } }
      c.guard('STALE', "EXISTS(SELECT 1 FROM doc WHERE id=? AND rev=? AND state='accepted' AND expires=?)", q.id, q.rev, q.expires)
      c.add('UPDATE doc SET data=?,expires=?,updated=? WHERE id=?', data, ends, c.now, q.id)
      c.add("INSERT INTO doc_rev(id,rev,state,data,person,note,at) VALUES(?,?,'accepted',?,?,?,?)", q.id, q.rev, data, c.actor.person, i.reason, c.now)
      return { id: q.id, until: i.until }
    }
  },
  'trade.payment': {
    roles: ['finance'], input: { quote: id, kind: oneOf('transfer', 'qris', 'duitnow'), amount: int(1), reference: s(80, 4) },
    // Money for goods already sent clears the invoice. The rest is a deposit and stays a liability until dispatch.
    // A quote is often closed once everything is sent, and the buyer pays weeks later.
    async run(c, i) {
      const { q, j } = await quoteOf(c, i.quote, 'accepted', 'closed'); c.at(j.location, 'finance')
      const m = await c.db.must('PAYMENT_ROUTE', "SELECT id FROM merchant WHERE entity=? AND kind=? AND state='active'", c.entity, i.kind)
      const receivable = 'receivable:trade:' + j.account, owed = await balance(c, receivable), clears = Math.max(0, Math.min(owed, i.amount)), t = newId('tn'), d = await c.day(j.location)
      c.guard('BALANCE_CHANGED', balanceSql + '=?', c.entity, receivable, owed)
      c.add("INSERT INTO tender(id,entity,order_id,merchant,kind,amount,currency,reference,state,note,shift,day,person,at) VALUES(?,?,NULL,?,?,?,?,?,'confirmed',?,NULL,?,?,?)", t, c.entity, m.id, i.kind, i.amount, c.actor.currency, i.reference, 'trade:' + q.id, d, c.actor.person, c.now)
      post(c, d, 'tender:' + t, 'Trade payment', [['clearing:' + i.kind, i.amount], [receivable, -clears], ['deposits:trade:' + j.account, clears - i.amount]])
      c.object = q.id; return { id: t, cleared: clears, deposit: i.amount - clears }
    }
  },
  'trade.reserve': {
    roles: floor, input: { quote: id, recipients: list(obj({ address: s(400, 0), sku: id, qty: int(1, 10000) }), 100, 1), keep_days: int(1, 90) },
    async run(c, i) {
      const { q, j } = await quoteOf(c, i.quote, 'accepted'); need(q.expires > c.now, 'QUOTE_EXPIRED'); c.at(j.location, ...floor)
      const account = await accountOf(c, j.account), lines = quoteLines(j), want = new Map<string, number>()
      const bad = i.recipients.filter((r: Row) => !goodAddress(r.address)); need(!bad.length || j.partial, 'ADDRESS', 409, { bad: bad.length })
      for (const r of i.recipients) want.set(r.sku, (want.get(r.sku) ?? 0) + r.qty)
      const before = await c.db.all(`SELECT p.sku,p.qty-p.back qty,p.unit,p.state FROM trade_parcel p WHERE p.quote=? AND ${COUNTED}`, q.id), earlier = new Map<string, number>(); for (const p of before) earlier.set(p.sku, (earlier.get(p.sku) ?? 0) + p.qty)
      const units = new Map([...want].map(([k, n]) => [k, unitAt(j, k, (earlier.get(k) ?? 0) + n)]))
      for (const [k, n] of want) need((earlier.get(k) ?? 0) + n <= (lines.find(l => l.sku === k)?.qty ?? 0), 'OVER_QUOTE', 409, { sku: k })
      if (j.deposit) { const paid = await paidOn(c, q.id); need(paid >= j.deposit, 'DEPOSIT_DUE', 409, { due: j.deposit - paid }) }
      const now = await standing(c, j.account), waiting = before.filter(p => ['held', 'reserved'].includes(p.state) && units.has(p.sku)), value = [...want].reduce((a, [k, n]) => a + n * units.get(k)!, 0) + waiting.reduce((a, p) => a + p.qty * (units.get(p.sku)! - priceOf(p, j)), 0), room = account.credit_limit + now.prepaid - now.owed - now.reserved
      need(value <= room, 'CREDIT_LIMIT', 409, { room })
      c.guard('TRADE_CHANGED', "(SELECT count(*) FROM trade_parcel p JOIN doc d ON d.id=p.quote WHERE p.entity=? AND p.state IN ('held','reserved') AND json_extract(d.data,'$.account')=?)=?", c.entity, j.account, now.parcels)
      const skus = [...want.keys()], may = await releasedOf(c.db, skus, c.entity, 'trade', c.actor.market, c.now), lots = await lotsFor(c, skus, j.location)
      for (const k of skus) need(may.has(k), 'NOT_RELEASED', 409, { sku: k }); let made = 0
      for (const r of i.recipients) {
        const ok = goodAddress(r.address), to = await seal(c.env, 'address', r.address)
        for (const { lot, qty } of ok ? lots(r.sku).take(r.qty) : [{ lot: null, qty: r.qty as number }]) {
          const p = newId('tp'); if (lot) { move(c, lot, qty, [j.location, 'available'], [j.location, 'reserved'], 'trade', p); made++ }
          c.add('INSERT INTO trade_parcel(id,entity,quote,recipient_enc,sku,qty,state,problem,lot,location,purge_at,unit) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)', p, c.entity, q.id, to, r.sku, qty, ok ? 'reserved' : 'held', ok ? '' : 'ADDRESS', lot, j.location, c.now + i.keep_days * DAY, units.get(r.sku)!)
        }
      }
      for (const [k, unit] of units) { keepAllocated(c, k, j.location); reprice(c, q.id, k, unit) }
      c.object = q.id; return { held: bad.length, reserved: made, ...(made > i.recipients.length - bad.length ? { split: true } : {}) }
    }
  },
  'trade.readdress': {
    roles: floor, input: { parcel: id, address: s(400, 12), keep_days: int(1, 90) },
    // Corrects one parcel. The others in the order are not touched.
    async run(c, i) {
      const p = await parcelOf(c, i.parcel, 'held', 'reserved'); let split = false
      c.add("UPDATE trade_parcel SET recipient_enc=?,state='reserved',problem='',purge_at=? WHERE id=?", await seal(c.env, 'address', i.address), c.now + i.keep_days * DAY, p.id)
      if (p.state === 'held') {
        need(await released(c.db, p.sku, c.entity, 'trade', c.actor.market, c.now), 'NOT_RELEASED')
        const parts = (await lotFor(c, p.sku, p.location)).take(p.qty); split = parts.length > 1; spread(c, p, parts, 'trade'); keepAllocated(c, p.sku, p.location)
      }
      return { id: p.id, state: 'reserved', ...(split ? { split } : {}) }
    }
  },
  'trade.release': {
    roles: floor, input: { parcel: id, reason: s() },
    async run(c, i) {
      const p = await parcelOf(c, i.parcel, 'held', 'reserved')
      if (p.lot) move(c, p.lot, p.qty, [p.location, 'reserved'], [p.location, shelf(await lotOf(c, p.lot))], 'trade release', p.id)
      const j = JSON.parse((await c.db.must('QUOTE', 'SELECT data FROM doc WHERE id=? AND entity=?', p.quote, c.entity)).data), taken = `(SELECT COALESCE(sum(p.qty-p.back),0) FROM trade_parcel p WHERE p.quote=? AND p.sku=? AND ${COUNTED})`, n = (await c.db.one(`SELECT ${taken} n`, p.quote, p.sku))!.n
      c.guard('TRADE_CHANGED', taken + '=?', p.quote, p.sku, n)
      c.add("UPDATE trade_parcel SET state='purged',problem='RELEASED',recipient_enc=NULL WHERE id=?", p.id); reprice(c, p.quote, p.sku, unitAt(j, p.sku, n - p.qty))
    }
  },
  'trade.swap': {
    roles: floor, input: { parcel: id },
    // The lot was stopped or is running out while the parcel waited. As many units come from another lot, or from several, each with its own parcel. The address and price stay.
    async run(c, i) {
      const p = await parcelOf(c, i.parcel, 'reserved'), old = await lotOf(c, p.lot), parts = (await lotFor(c, p.sku, p.location, old.id)).take(p.qty)
      c.guard('PARCEL', 'EXISTS(SELECT 1 FROM trade_parcel WHERE id=? AND lot=?)', p.id, old.id); c.guard('LOT_STATE', 'EXISTS(SELECT 1 FROM lot WHERE id=? AND rev=?)', old.id, old.rev)
      move(c, old.id, p.qty, [p.location, 'reserved'], [p.location, shelf(old)], 'trade swap', p.id); spread(c, p, parts, 'trade swap'); keepAllocated(c, p.sku, p.location)
      const codes = await c.db.all('SELECT l.code FROM json_each(?) v CROSS JOIN lot l ON l.id=v.value ORDER BY v.key', JSON.stringify(parts.map(x => x.lot))); return { id: p.id, lot: codes.map(x => x.code).join(', '), ...(parts.length > 1 ? { split: true } : {}) }
    }
  },
  'trade.return': {
    roles: floor, input: { parcel: id, qty: int(1, 10000), goods: oneOf('sealed', 'opened', 'lost'), note: s(200), location: opt(id, '') },
    // Units that came back or never arrived leave the invoice at the price they were sent at. Sealed ones wait in quarantine until a second person puts them back, at another place when the one they left from has closed. The cost of the others stays.
    async run(c, i) {
      const p = await parcelOf(c, i.parcel, 'sent', 'purged'); need(p.problem !== 'RELEASED', 'PARCEL'); need(p.back + i.qty <= p.qty, 'RETURN_CEILING'); const at = i.goods === 'sealed' && i.location || p.location; if (i.goods === 'sealed') { c.at(at, ...floor); await c.location(at) }
      const q = JSON.parse((await c.db.must('QUOTE', 'SELECT data FROM doc WHERE id=? AND entity=?', p.quote, c.entity)).data), l = await lotOf(c, p.lot), d = await c.day(p.location), b = newId('tb'), sealed = i.goods === 'sealed', receivable = 'receivable:trade:' + q.account
      const sent = await c.db.one("SELECT COALESCE(-sum(CASE WHEN l.account='tax_payable' THEN l.amount ELSE 0 END),0) tax,COALESCE(sum(CASE WHEN l.account='cogs' THEN l.amount ELSE 0 END),0) cost FROM journal j JOIN journal_line l ON l.journal=j.id WHERE j.entity=? AND j.ref=?", c.entity, 'trade:' + p.id) as Row
      // Shares that add up however many returns it takes.
      const share = (n: number) => Math.floor(n * (p.back + i.qty) / p.qty) - Math.floor(n * p.back / p.qty), value = priceOf(p, q) * i.qty, tax = share(sent.tax), due = await balance(c, receivable), clears = Math.max(0, Math.min(due, value))
      c.guard('PARCEL', 'EXISTS(SELECT 1 FROM trade_parcel WHERE id=? AND back=?)', p.id, p.back); c.guard('BALANCE_CHANGED', balanceSql + '=?', c.entity, receivable, due); c.guard('LOT_STATE', 'EXISTS(SELECT 1 FROM lot WHERE id=? AND rev=?)', l.id, l.rev)
      c.add('UPDATE trade_parcel SET back=back+? WHERE id=?', i.qty, p.id); c.add('INSERT INTO trade_back(id,entity,parcel,lot,qty,state,note,day,person,at) VALUES(?,?,?,?,?,?,?,?,?,?)', b, c.entity, p.id, l.id, i.qty, i.goods, i.note, d, c.actor.person, c.now)
      move(c, l.id, i.qty, [p.location, 'sold'], [at, !sealed ? 'disposed' : l.state === 'recalled' ? 'recall' : 'quarantine'], 'trade return', b)
      let cost = sealed ? l.unit_cost * i.qty : 0
      if (sealed && l.ownership === 'consignment') {
        // Paid supplier history stays as it was. The correction points at the statement it adjusts.
        const src = await c.db.must('RETURN', 'SELECT statement,amount,gross,commission FROM consign_item WHERE ref=?', p.id), done = (await c.db.one('SELECT COALESCE(sum(qty),0) n FROM trade_back WHERE parcel=? AND state=?', p.id, 'sealed'))!.n, part = (n: number) => Math.floor(n * (done + i.qty) / p.qty) - Math.floor(n * done / p.qty), gross = part(src.gross); cost = part(src.amount)
        c.add('INSERT INTO consign_item(ref,entity,supplier,lot,amount,gross,commission,adjusts,at) VALUES(?,?,?,?,?,?,?,?,?)', b, c.entity, l.supplier, l.id, -cost, -gross, src.gross ? cost - gross : 0, src.statement, c.now)
      }
      post(c, d, 'tradeback:' + b, 'Trade return', [['revenue:trade', value - tax], ['tax_payable', tax], [receivable, -clears], ['deposits:trade:' + q.account, clears - value], ['cogs', -cost], [l.ownership === 'consignment' ? 'payable:consignment' : 'inventory', cost]])
      return { id: b, credited: value, cleared: clears, deposit: value - clears, waits: sealed && l.state !== 'recalled' }
    }
  },
  'trade.refund': {
    roles: ['finance'], place: async (i, c) => (await c.db.one("SELECT json_extract(data,'$.location') at FROM doc WHERE id=? AND entity=? AND kind='trade_quote'", i.quote, c.entity))?.at, dual: () => ['finance', 'owner'], input: { quote: id, amount: int(1), reason: s() },
    // A buyer who paid more than was taken in the end. The money is sent by bank once a second person agrees, and the bank line settles it.
    async run(c, i) {
      const { q, j } = await quoteOf(c, i.quote, 'accepted', 'closed'); c.at(j.location, 'finance')
      const deposits = 'deposits:trade:' + j.account, now = await standing(c, j.account), limit = JSON.parse((await c.db.must('TRADE_ACCOUNT', 'SELECT data FROM doc WHERE id=? AND entity=?', j.account, c.entity)).data).credit_limit as number, r = newId('tf'), d = await c.day(j.location)
      need(i.amount <= Math.min(now.prepaid, await paidOn(c, q.id)), 'REFUND_CEILING')
      const room = limit + now.prepaid - now.owed - now.reserved; need(!now.reserved || i.amount <= room, 'CREDIT_LIMIT', 409, { room })
      c.guard('TRADE_CHANGED', "(SELECT count(*) FROM trade_parcel p JOIN doc d ON d.id=p.quote WHERE p.entity=? AND p.state IN ('held','reserved') AND json_extract(d.data,'$.account')=?)=?", c.entity, j.account, now.parcels)
      c.guard('BALANCE_CHANGED', balanceSql + '=?', c.entity, deposits, 0 - now.prepaid)
      c.add('INSERT INTO trade_refund(id,entity,quote,amount,reason,day,person,at) VALUES(?,?,?,?,?,?,?,?)', r, c.entity, q.id, i.amount, i.reason, d, c.actor.person, c.now)
      post(c, d, 'traderefund:' + r, 'Trade deposit given back', [[deposits, i.amount], ['clearing:transfer', -i.amount]]); c.object = q.id; return { id: r, amount: i.amount }
    }
  },
  'trade.dispatch': {
    roles: floor, input: { parcel: id, evidence: s(200) },
    async run(c, i) {
      const p = await parcelOf(c, i.parcel, 'reserved'); need(p.recipient_enc, 'ADDRESS_EXPIRED')
      const q = JSON.parse((await c.db.must('QUOTE', 'SELECT data FROM doc WHERE id=? AND entity=?', p.quote, c.entity)).data), l = await lotOf(c, p.lot), value = priceOf(p, q) * p.qty, d = await c.day(p.location)
      need(!l.expiry || l.expiry > c.now, 'LIFE_DATE')
      const k = await c.db.must('SKU', 'SELECT tax_class FROM sku WHERE id=?', p.sku), rate = (await taxRules(c, d)).get(k.tax_class); need(rate !== undefined, 'TAX_REVIEW')
      const tax = taxIn(value, rate), deposits = 'deposits:trade:' + q.account, held = await balance(c, deposits), use = Math.max(0, Math.min(-held, value))
      c.guard('TRADE_CHANGED', 'EXISTS(SELECT 1 FROM trade_parcel WHERE id=? AND unit IS ?)', p.id, p.unit)
      c.guard('LOT_HELD', "(SELECT state FROM lot WHERE id=?)='released'", l.id); c.guard('BALANCE_CHANGED', balanceSql + '=?', c.entity, deposits, held)
      move(c, l.id, p.qty, [p.location, 'reserved'], [p.location, 'sold'], 'trade', p.id); c.add("UPDATE trade_parcel SET state='sent' WHERE id=?", p.id)
      const share = l.ownership === 'consignment' ? owed(l, p.qty, value - tax) : null, cost = share ? share.amount : l.unit_cost * p.qty; if (share) c.add('INSERT INTO consign_item(ref,entity,supplier,lot,amount,gross,commission,at) VALUES(?,?,?,?,?,?,?,?)', p.id, c.entity, l.supplier, l.id, cost, share.gross, share.commission, c.now)
      post(c, d, 'trade:' + p.id, 'Trade dispatch', [['receivable:trade:' + q.account, value - use], [deposits, use], ['revenue:trade', tax - value], ['tax_payable', -tax], ['cogs', cost], [l.ownership === 'consignment' ? 'payable:consignment' : 'inventory', -cost]])
      return { id: p.id, invoiced: value, deposit_used: use }
    }
  },
  'trade.deliver': {
    roles: floor, input: { parcel: id, evidence: s(200) },
    async run(c, i) {
      const p = await parcelOf(c, i.parcel, 'sent', 'purged'); need(p.problem !== 'RELEASED', 'PARCEL'); need(!p.delivered, 'ALREADY_DELIVERED')
      c.guard('ALREADY_DELIVERED', 'EXISTS(SELECT 1 FROM trade_parcel WHERE id=? AND delivered IS NULL)', p.id); c.add('UPDATE trade_parcel SET delivered=?,delivered_at=? WHERE id=?', i.evidence, c.now, p.id)
    }
  },
  'trade.address': { roles: floor, input: { parcel: id, reason: opt(s(), '') }, async run(c, i) { const p = await parcelOf(c, i.parcel, 'held', 'reserved'); need(p.recipient_enc && p.purge_at > c.now, 'ADDRESS_EXPIRED') } }
})
