// Reads for trade, books, reports, customer care, membership and launch.
import { sameHand } from './same-hand.ts'
import { DAY, RANGE, cut, ground, many, need, skipped } from './core.ts'
import { whyBack } from './whyback.ts'
import type { Row } from './core.ts'
import type { Ctx, Role } from './bus.ts'
import { banked } from './commands/shared.ts'
import { AT_COST, accountsOf, closeBlockers, isMonth, marketDay, monthReport } from './commands/finance.ts'
import { rehearse } from './commands/launch.ts'
import { monthPath } from './month.ts'
import { cash } from './cash.ts'
import { brandReport } from './brand-report.ts'
import { buyers } from './buyers.ts'
import { costs } from './costs.ts'
import { profit } from './profit.ts'
import { sets } from './sets.ts'
import { fresh } from './fresh.ts'
import { stores } from './stores.ts'
import { cover } from './cover.ts'
import { earns } from './earns.ts'
import { restock } from './restock.ts'
import { uncounted } from './uncounted.ts'
import { unpaid } from './unpaid.ts'
import { cameFor } from './came-for.ts'
import { kept } from './kept.ts'
import { leaves } from './leaves.ts'
import { marketPrice } from './market-price.ts'
import { payCost } from './pay-cost.ts'
import { priceDid } from './price-did.ts'
import { tryPrice } from './try-price.ts'
import { promoLeaves } from './promo-leaves.ts'
import { budget } from './budget.ts'
import { sentRoles, tradeSent } from './trade-sent.ts'
import { consignPaper } from './consign-paper.ts'
import { gatherRoles, tradeGather } from './trade-gather.ts'
import { stockThen } from './stock-then.ts'
import { onTheRoad, roadNote, roadRoles } from './on-the-road.ts'
import { backNote, backRoles, sentBack } from './sent-back.ts'
import { usualCosts } from './usual-costs.ts'
import { monthPage } from './month-page.ts'
import { orderPaper } from './order-paper.ts'
import { supplierAccount } from './supplier-account.ts'
import { quoteFate } from './quote-fate.ts'
import { quoteLeaves } from './quote-leaves.ts'
import { quotePaper } from './quote-paper.ts'
import { quoteStock } from './quote-stock.ts'
import { reaction } from './reaction.ts'
import { owed, statement } from './owed.ts'
import { setup } from './setup.ts'
import { quoteLines, standings, taxIn, taxRules, unitAt } from './commands/trade.ts'
import { asTable, markOf, pastEntries, plan, status, withPast } from './archive.ts'
import { packet } from './filing.ts'
import { asksOf } from './asks.ts'
import { withSubjects } from './entries.ts'
import type { Packet } from './filing.ts'
import { costOf, earned, feesOf, sold } from './channel-views.ts'
import { approvedValue, giftSums } from './gift-value.ts'
import { limits, modeFor } from './usage.ts'
import { betters } from './kinds.ts'

interface View { /** Company figures: a role that is limited to named stores does not open them. */ wide?: boolean; roles: Role[]; run: (c: Ctx, p: Record<string, string>) => Promise<any> }
const money: Role[] = ['finance', 'owner', 'buyer', 'studio'], reports: Role[] = ['finance', 'owner', 'manager', 'marketing'], carers: Role[] = ['care', 'adviser', 'manager']
/** Limits a read to the outlets a role covers. The parameter is always bound, so positions never shift. */
const within = (c: Ctx, roles: Role[], col: string) => { const p = c.places(...roles); return { sql: `(? IS NULL OR ${col} IN (SELECT value FROM json_each(?)))`, args: p === null ? [null, '[]'] : ['x', JSON.stringify(p)] } }
/** How many hours a store's clock is ahead of UTC. The zones of both countries are whole hours and never change their clocks. */
const aheadBy = (now: number, tz: string) => Math.round((Date.parse(new Date(now).toLocaleString('sv-SE', { timeZone: tz }).replace(' ', 'T') + 'Z') - now) / 3600000)
const counters: Role[] = ['manager', 'finance', 'owner']
const isDay = (v?: string) => /^\d{4}-\d\d-\d\d$/.test(v ?? '')
function span(c: Ctx, p: Record<string, string>) {
  const to = isDay(p.to) ? p.to : marketDay(c), from = isDay(p.from) ? p.from : new Date(Date.parse(to) - 29 * 86400000).toISOString().slice(0, 10)
  need(from <= to, 'INPUT', 400, { field: 'from' }); return { from, to }
}
/** How far one search goes: names read from the index for each typed word, and profiles opened. Staff of one store may open more, because most of what is found is not theirs. Beyond it the page asks for more of the name. */
const NAMES = 5000, PROFILES = 1000
/** A name as the index splits it, the same as in migration 0031. */
export const cleanName = (column: string) => [9, 10, 13, 160, 8239, 12288].reduce((x, n) => `replace(${x},char(${n}),' ')`, `lower(${column})`)
/** The ways one typed word can stand in the index. SQLite lowers plain letters only, and an accent is one sign with its letter or a sign of its own. */
function spellings(word: string) {
  const plain = (x: string) => x.replace(/[A-Z]/g, c => c.toLowerCase()), big = (x: string) => x.replace(/[^\x00-\x7f]/gu, c => { const u = c.toUpperCase(); return u.length === c.length ? u : c })
  return [...new Set(['NFC', 'NFD'].flatMap(f => { const x = word.normalize(f), low = x.toLowerCase(), [head = '', ...rest] = low; return [plain(x), low, big(low), big(head) + rest.join('')] }))]
}
/** A profile is visible to an outlet that served it. */
const served = (c: Ctx) => { const w = within(c, carers, 'v.location'); return { sql: `(? IS NULL OR EXISTS(SELECT 1 FROM orders v WHERE v.customer=c.id AND v.location IN (SELECT value FROM json_each(?))))`, args: w.args } }

/** The colour a scent is known by on every screen. Partner brands share one neutral ground. */
const field = "CASE h.kind WHEN 'own' THEN s.family ELSE 'house' END"
const tradeSales = `SELECT h.name house,p.quote,p.id parcel,p.ref,p.sku,s.name,k.code,p.qty,j.day,-sum(CASE WHEN l.account IN ('revenue:trade','tax_payable') THEN l.amount ELSE 0 END) sales,-sum(CASE WHEN l.account='tax_payable' THEN l.amount ELSE 0 END) tax,sum(CASE WHEN l.account='cogs' THEN l.amount ELSE 0 END) cost
 FROM (SELECT id,entity,quote,sku,location,qty,'trade:'||id ref FROM trade_parcel UNION ALL SELECT p.id,p.entity,p.quote,p.sku,p.location,-b.qty,'tradeback:'||b.id FROM trade_back b JOIN trade_parcel p ON p.id=b.parcel) p JOIN journal j ON j.entity=p.entity AND j.ref=p.ref JOIN journal_line l ON l.journal=j.id JOIN sku k ON k.id=p.sku JOIN scent s ON s.id=k.scent JOIN house h ON h.id=s.house WHERE p.entity=? AND j.day BETWEEN ? AND ? AND `

/** What an entry of the trail is about, by the name people use. Only the looked-up kind is read. Customers and their messages stay without a name. */
const orderOf = (table: string) => `(SELECT o.number FROM ${table} x JOIN orders o ON o.id=x.order_id WHERE x.id=v AND o.entity=?1)`, lotOf = (table: string) => `(SELECT l.code FROM ${table} x JOIN lot l ON l.id=x.lot WHERE x.id=v AND x.entity=?1)`
const titles: Record<string, string> = {
  or: '(SELECT number FROM orders WHERE id=v AND entity=?1)', po: '(SELECT number FROM po WHERE id=v AND entity=?1)', lt: '(SELECT code FROM lot WHERE id=v AND entity=?1)', sk: '(SELECT code FROM sku WHERE id=v AND entity=?1)', al: '(SELECT value FROM alias WHERE id=v AND entity=?1)',
  ...Object.fromEntries([['sc', 'scent'], ['ho', 'house'], ['lc', 'location'], ['tl', 'till'], ['st', 'staff']].map(([k, table]) => [k, `(SELECT name FROM ${table} WHERE id=v AND entity=?1)`])),
  ...Object.fromEntries([['rm', 'rma'], ['pa', 'parcel'], ['rf', 'refund'], ['tn', 'tender']].map(([k, table]) => [k, orderOf(table)])), ...Object.fromEntries([['tr', 'transfer'], ['ct', 'stock_count'], ['ts', 'tester']].map(([k, table]) => [k, lotOf(table)])),
  sh: "(SELECT t.name||' · '||x.day FROM shift x JOIN till t ON t.id=x.till WHERE x.id=v AND x.entity=?1)", sl: '(SELECT l.name FROM slot x JOIN location l ON l.id=x.location WHERE x.id=v AND x.entity=?1)', pr: '(SELECT k.code FROM price x JOIN sku k ON k.id=x.sku WHERE x.id=v AND x.entity=?1)', cn: '(SELECT route FROM connection WHERE id=v AND entity=?1)', sm: '(SELECT ext FROM statement WHERE id=v AND entity=?1)',
  dc: "(SELECT COALESCE((SELECT code FROM lot WHERE id=d.subject AND entity=d.entity),(SELECT code FROM sku WHERE id=d.subject AND entity=d.entity),(SELECT name FROM scent WHERE id=d.subject AND entity=d.entity),(SELECT name FROM house WHERE id=d.subject AND entity=d.entity)) FROM doc d WHERE d.id=v AND d.entity=?1)"
}
const nameSql = `SELECT v id,CASE substr(v,1,instr(v,'_')-1) ${Object.entries(titles).map(([k, q]) => `WHEN '${k}' THEN ${q}`).join(' ')} END name,CASE WHEN v LIKE 'dc!_%' ESCAPE '!' THEN (SELECT kind FROM doc WHERE id=v AND entity=?1) END kind FROM (SELECT DISTINCT value v FROM json_each(?2))`
async function namesIn(c: Ctx, rows: Row[]) {
  const ids = [...new Set(rows.flatMap(r => [r.object ?? '', r.detail ?? ''].join(' ').match(/\b[a-z]{1,2}_[0-9a-f]{18}\b/g) ?? []))].slice(0, 400)
  return ids.length ? Object.fromEntries((await c.db.all(nameSql, c.entity, JSON.stringify(ids))).filter(r => r.name || r.kind).map(r => [r.id, { name: r.name, kind: r.kind }])) : {}
}
/** The records a typed code stands for, or the text itself. */
async function named(c: Ctx, typed: string) {
  const found = await c.db.all('SELECT id FROM orders WHERE entity=?1 AND number=?2 UNION ALL SELECT id FROM lot WHERE entity=?1 AND code=?2 UNION ALL SELECT id FROM sku WHERE entity=?1 AND code=?2 UNION ALL SELECT id FROM po WHERE entity=?1 AND number=?2 LIMIT 20', c.entity, typed)
  return found.length ? found.map(r => r.id as string) : [typed]
}
/** Whether an audit entry (a) is about something that belongs to one of the stores in the last parameter. Each test is a lookup by key. */
const ofStores = `EXISTS(SELECT 1 FROM (SELECT value v FROM json_each(?)) q WHERE ${['orders', 'shift', 'stock_count', 'tester', 'slot', 'trade_parcel'].map(x => `EXISTS(SELECT 1 FROM ${x} x WHERE x.id=a.object AND x.location=q.v)`).join(' OR ')} OR ${['rma', 'parcel', 'tender', 'refund'].map(x => `EXISTS(SELECT 1 FROM ${x} x JOIN orders o ON o.id=x.order_id WHERE x.id=a.object AND o.location=q.v)`).join(' OR ')} OR EXISTS(SELECT 1 FROM transfer x WHERE x.id=a.object AND q.v IN (x.from_loc,x.to_loc)) OR EXISTS(SELECT 1 FROM doc x WHERE x.id=a.object AND json_extract(x.data,'$.location')=q.v))`
/** The parts of the business by which the audit trail is narrowed, and the acts that belong to each. */
export const auditAreas: Record<string, string[]> = {
  sell: ['attend', 'chore', 'dayoff', 'door', 'errand', 'fault', 'found', 'helper', 'hours', 'inspect', 'queue', 'roster', 'supplies', 'wish', 'order', 'basket', 'wanted', 'goal', 'receipt', 'pos', 'pick', 'parcel', 'shipment', 'rma'], stock: ['lot', 'lots', 'count', 'transfer', 'stock', 'tester', 'kit', 'recall', 'sample', 'refill', 'po', 'consign'],
  products: ['sku', 'scent', 'house', 'alias', 'price', 'recipe'], channels: ['connection', 'listing', 'offer', 'allocation', 'outbox', 'oversell', 'import', 'shopreturn'], customers: ['customer', 'care', 'review', 'points', 'reminder', 'campaign', 'booking', 'slot', 'label', 'trade'],
  finance: ['tender', 'refund', 'bank', 'period', 'journal', 'statement', 'variance', 'budget', 'shift', 'till', 'filing', 'gift_value', 'merchant'], settings: ['note', 'guide', 'staff', 'session', 'setting', 'location', 'onboard', 'switch', 'shop', 'audit', 'data', 'push', 'ops', 'archive', 'entity'], records: ['doc', 'approval']
}
/** A search by person, work or day has no index, so each step looks through this many entries and says how far back it got. */
const auditStep = 5000
export const office: Record<string, View> = {
  trade: {
    roles: ['manager', 'warehouse', 'buyer', 'finance', 'owner'], async run(c, p) {
      const w = within(c, ['manager', 'warehouse', 'buyer', 'finance', 'owner'], 'p.location'), rich = c.covers(['buyer', 'finance', 'owner', 'manager'], ['manager', 'warehouse', 'buyer', 'finance', 'owner'])
      const [parcels, quotes, skus] = await Promise.all([
        c.db.all(`SELECT p.id,p.quote,p.sku,k.code,s.name,${field} field,p.qty,p.unit,p.state,p.problem,p.location,p.purge_at,p.delivered,p.delivered_at,p.back,o.state lot_state,o.code lot_code,p.recipient_enc IS NOT NULL addressed FROM trade_parcel p LEFT JOIN lot o ON o.id=p.lot JOIN sku k ON k.id=p.sku JOIN scent s ON s.id=k.scent JOIN house h ON h.id=s.house WHERE p.entity=? AND (?='' OR p.quote=?) AND ${w.sql} ORDER BY CASE p.state WHEN 'held' THEN 0 WHEN 'reserved' THEN 1 ELSE 2 END,p.purge_at DESC LIMIT 200`, c.entity, p.quote ?? '', p.quote ?? '', ...w.args),
        c.db.all("SELECT * FROM doc WHERE entity=? AND kind='trade_quote' AND state<>'retired' ORDER BY id=? DESC,state='closed',updated DESC LIMIT 200", c.entity, p.quote ?? ''),
        c.db.all(`SELECT k.id,k.code,s.name,${field} field FROM sku k JOIN scent s ON s.id=k.scent JOIN house h ON h.id=s.house WHERE k.entity=? AND k.kind IN ('bottle','partner','vial','kit') AND k.state='active' ORDER BY s.name,k.code LIMIT ${RANGE}`, c.entity)])
      // An account that ended stays in sight while a quote names it or money is open.
      const accounts = await c.db.all("SELECT * FROM doc d WHERE entity=?1 AND kind='trade_account' AND (state<>'retired' OR id IN (SELECT value FROM json_each(?2)) OR EXISTS(SELECT 1 FROM running r WHERE r.entity=?1 AND r.kind='ledger' AND r.key IN ('receivable:trade:'||d.id,'deposits:trade:'||d.id) AND r.amount<>0)) ORDER BY state='retired',updated DESC LIMIT 500", c.entity, JSON.stringify([...new Set(quotes.map(q => JSON.parse(q.data).account))]))
      const used = await c.db.all("SELECT quote,sku,sum(CASE WHEN state='held' THEN qty ELSE 0 END) held,sum(CASE WHEN state='reserved' THEN qty ELSE 0 END) reserved,sum(CASE WHEN state IN ('sent','purged') THEN qty-back ELSE 0 END) sent,sum(CASE WHEN state IN ('sent','purged') THEN (qty-back)*unit ELSE 0 END) sent_value,sum(CASE WHEN state IN ('sent','purged') AND unit IS NULL THEN qty-back ELSE 0 END) sent_plain,sum(CASE WHEN state IN ('held','reserved') THEN qty*unit ELSE 0 END) open_value,sum(CASE WHEN state IN ('held','reserved') AND unit IS NULL THEN qty ELSE 0 END) open_plain FROM trade_parcel p WHERE entity=? AND NOT (state='purged' AND problem='RELEASED') GROUP BY quote,sku", c.entity)
      const paid = await c.db.all("SELECT quote,sum(n) n FROM (SELECT substr(note,7) quote,amount n FROM tender WHERE entity=?1 AND substr(note,1,6)='trade:' AND state='confirmed' UNION ALL SELECT quote,-amount FROM trade_refund WHERE entity=?1) GROUP BY quote", c.entity)
      // Tax comes from the approved rules in force today. A product without one leaves the tax open instead of guessing.
      const rules = rich ? await taxRules(c, marketDay(c)) : new Map<string, number>(), sums = (q: Row, j: Row) => {
        // Sent units keep the price of their day, also when later ones reach a cheaper tier. Once a quote is over, it comes to what was taken. Older parcels carry no price of their own.
        const over = q.state === 'closed' || q.state === 'accepted' && q.expires <= c.now, value = (l: { sku: string; qty: number; unit: number }) => { const u = used.find(x => x.quote === q.id && x.sku === l.sku), sent = u ? u.sent_value + u.sent_plain * l.unit : 0; return sent + (over ? u ? u.open_value + u.open_plain * l.unit : 0 : (l.qty - (u?.sent ?? 0)) * unitAt(j, l.sku, l.qty)) }
        const lines = quoteLines(j).map(l => ({ value: value(l), bp: rules.get(classes.get(l.sku) ?? '') })); return { total: lines.reduce((a, l) => a + l.value, 0), tax: lines.some(l => l.bp === undefined) ? null : lines.reduce((a, l) => a + taxIn(l.value, l.bp!), 0) } }
      const quoted = [...new Set(quotes.flatMap(q => quoteLines(JSON.parse(q.data)).map(l => l.sku)))], named = await c.db.all(`SELECT k.id,k.code,k.tax_class,s.name,${field} field FROM json_each(?2) v CROSS JOIN sku k ON k.id=v.value JOIN scent s ON s.id=k.scent JOIN house h ON h.id=s.house WHERE k.entity=?1`, c.entity, JSON.stringify(quoted)), classes = new Map(named.map(k => [k.id as string, k.tax_class as string]))
      const names = new Map(accounts.map(a => [a.id, JSON.parse(a.data).legal_name])), label = new Map(named.map(k => [k.id, k.name + ' · ' + k.code])), places = c.places('manager', 'warehouse', 'buyer', 'finance', 'owner'), stand = rich ? await standings(c, accounts.map(a => a.id)) : null
      return {
        parcels: parcels.map(({ unit, ...x }): Row => rich ? { ...x, unit } : x), skus, accounts: rich ? accounts.map(a => { const j = JSON.parse(a.data), n = stand!(a.id); return { id: a.id, state: a.state, expired: !!a.expires && a.expires <= c.now, expires: a.expires, legal_name: j.legal_name, territories: j.territories, rights: j.rights, credit_limit: j.credit_limit, contact: j.contact, addresses: j.addresses ?? [], ...n, room: j.credit_limit + n.prepaid - n.owed - n.reserved } }) : [],
        quotes: quotes.map(q => ({ q, j: JSON.parse(q.data) as Row })).filter(({ q, j }) => (rich || q.state === 'accepted') && (!places || places.includes(j.location))).map(({ q, j }) => ({
          id: q.id, rev: q.rev, state: q.state, expires: q.expires, expired: !!q.expires && q.expires <= c.now, account: j.account, account_name: names.get(j.account) ?? j.account, location: j.location, partial: j.partial, lead_days: j.lead_days, min_units: j.min_units, sample_allowance: j.sample_allowance, artwork: j.artwork, artwork_ok: j.artwork_ok,
          // The warehouse sees no amounts, only whether goods may be set aside already.
          unpaid: j.deposit > (paid.find(x => x.quote === q.id)?.n ?? 0),
          ...(rich ? { deposit: j.deposit, paid: paid.find(x => x.quote === q.id)?.n ?? 0, ...sums(q, j) } : {}),
          lines: quoteLines(j).map(l => { const u = used.find(x => x.quote === q.id && x.sku === l.sku); return { sku: l.sku, label: label.get(l.sku) ?? l.sku, field: named.find(k => k.id === l.sku)?.field, qty: l.qty, held: u?.held ?? 0, reserved: u?.reserved ?? 0, sent: u?.sent ?? 0, ...(rich ? { unit: l.unit, tax_bp: rules.get(classes.get(l.sku) ?? '') ?? null, tiers: ((j.tiers ?? []) as string[]).map(x => x.split('|')).filter(x => x[0] === l.sku).map(x => ({ from: +x[1], unit: +x[2] })).sort((a, b) => a.from - b.from) } : {}) } })
        }))
      }
    }
  },
  report: {
    roles: reports, async run(c, p) {
      const { from, to } = span(c, p), w = within(c, reports, 'o.location'), wp = within(c, reports, 'p.location'), ws = within(c, reports, 'q.location'), cost = c.covers(money, reports), wide = c.places(...reports) === null
      const [sales, back, trade, refunds, slow, tester, kits, ageing, outs, payout, statements, routes] = await Promise.all([
        c.db.all(`SELECT o.origin channel,h.name house,count(DISTINCT o.id) orders,sum(l.fulfilled) units,sum(l.net*l.fulfilled/l.qty) sales,sum(l.tax*l.fulfilled/l.qty) tax,sum(${costOf}) cost FROM order_line l JOIN orders o ON o.id=l.order_id JOIN sku k ON k.id=l.sku JOIN scent s ON s.id=k.scent JOIN house h ON h.id=s.house WHERE o.entity=? AND o.day BETWEEN ? AND ? AND ${w.sql} GROUP BY 1,2 HAVING units>0 ORDER BY sales DESC`, c.entity, from, to, ...w.args),
        c.db.all(`SELECT o.origin channel,h.name house,sum(r.amount) n FROM refund r JOIN orders o ON o.id=r.order_id JOIN rma x ON x.id=r.rma JOIN order_line l ON l.id=x.line JOIN sku k ON k.id=l.sku JOIN scent s ON s.id=k.scent JOIN house h ON h.id=s.house WHERE r.entity=? AND r.state='confirmed' AND r.day BETWEEN ? AND ? AND ${w.sql} GROUP BY 1,2`, c.entity, from, to, ...w.args),
        c.db.all(`SELECT house,count(DISTINCT quote) orders,sum(qty) units,sum(sales) sales,sum(tax) tax,sum(cost) cost FROM (${tradeSales}${wp.sql} GROUP BY p.ref) GROUP BY house`, c.entity, from, to, ...wp.args),
        c.db.one(`SELECT COALESCE(sum(r.amount),0) n FROM refund r JOIN orders o ON o.id=r.order_id WHERE r.entity=? AND r.state='confirmed' AND r.day BETWEEN ? AND ? AND ${w.sql}`, c.entity, from, to, ...w.args),
        c.db.all(`SELECT l.id,l.code lot,s.name,${field} field,sum(q.qty) qty,CAST((?-l.received_at)/86400000 AS INTEGER) days,sum(q.qty)*l.unit_cost cost FROM location p CROSS JOIN stock q INDEXED BY stock_place ON q.entity=p.entity AND q.location=p.id JOIN lot l ON l.id=q.lot JOIN sku k ON k.id=l.sku JOIN scent s ON s.id=k.scent JOIN house h ON h.id=s.house WHERE p.entity=? AND q.bucket='available' AND q.qty>0 AND l.received_at<? AND ${ws.sql} GROUP BY l.id ORDER BY days DESC LIMIT 20`, c.now, c.entity, c.now - 60 * 86400000, ...ws.args),
        c.db.one("SELECT COALESCE(sum(l.amount),0) n FROM journal_line l CROSS JOIN journal j ON j.id=l.journal WHERE j.entity=? AND l.account='sampling' AND j.day BETWEEN ? AND ?", c.entity, from, to),
        // A kit converts once however many bottles follow, and a returned bottle reverses it.
        c.db.one("SELECT (SELECT COALESCE(sum(n),0) FROM running WHERE entity=?1 AND kind='benefit' AND key LIKE 'discovery:%' AND key<>'discovery:void') delivered,(SELECT count(DISTINCT b.source_line||b.unit_no) FROM benefit b JOIN order_line l ON l.order_id=b.used_order WHERE b.entity=?1 AND b.kind='discovery' AND b.state='redeemed' AND l.fulfilled>l.returned AND l.discount>0) converted", c.entity),
        c.db.all(`SELECT o.id,o.number,o.origin,o.total,o.state,CAST((?-o.at)/86400000 AS INTEGER) days FROM orders o INDEXED BY orders_open WHERE o.entity=? AND o.state IN ('open','held') AND ${w.sql} ORDER BY o.at LIMIT 20`, c.now, c.entity, ...w.args),
        c.db.one("SELECT count(*) n,sum(state='open') open FROM oversell WHERE entity=?", c.entity),
        c.db.all(`SELECT * FROM (SELECT s.id,s.ext,s.day,s.net-${banked} waiting,CAST(julianday(?)-julianday(s.day) AS INTEGER) days FROM statement s WHERE s.entity=? AND s.state='current') WHERE waiting>0 ORDER BY day LIMIT 40`, marketDay(c), c.entity),
        c.db.all("SELECT n.origin channel,max(s.day) last FROM statement s JOIN connection n ON n.id=s.connection WHERE s.entity=? AND s.state='current' GROUP BY 1", c.entity), c.db.all('SELECT origin channel,mode,last_ok FROM connection WHERE entity=? ORDER BY route', c.entity)])
      const lines = [...sales, ...trade.map((x): Row => ({ ...x, channel: 'trade' }))].map(({ cost: k, ...r }): Row => { const returned = back.find(b => b.channel === r.channel && b.house === r.house)?.n ?? 0; return { ...r, returned, ...(cost ? { cost: k, contribution: r.sales - r.tax - k } : {}) } })
      const channels = [...new Set([...routes.map(r => r.channel), ...lines.map(l => l.channel)])]
      return {
        currency: c.actor.currency, from, to, lines, refunds: refunds!.n, slow: slow.map(({ cost: k, ...r }) => ({ ...r, ...(cost ? { cost: k } : {}) })), samplingCost: cost && wide ? tester!.n : null, conversion: { ...kits, rate: kits!.delivered ? kits!.converted / kits!.delivered : null }, ageing, stockouts: outs!.n, stockouts_open: outs!.open ?? 0, payoutsWaiting: wide ? payout : [],
        coverage: channels.map(channel => { const own = !routes.some(r => r.channel === channel), r = routes.find(x => x.channel === channel); return { channel, source: own ? 'own' : r!.mode === 'fixture' || r!.mode === 'disabled' ? 'files' : 'connection', last: own ? c.now : r!.last_ok, fees_to: statements.find(x => x.channel === channel)?.last ?? null } }), scope: wide ? 'entity' : 'outlets'
      }
    }
  },
  /** Sales by day and by product in the chosen days, beside the same number of days just before. Beyond a year there is nothing to compare with. The figures add up as in the report. */
  trend: {
    roles: reports, async run(c, p) {
      const { from, to } = span(c, p), n = Math.round((Date.parse(to) - Date.parse(from)) / DAY) + 1, day = (at: number) => new Date(at).toISOString().slice(0, 10), before = n <= 366 ? { from: day(Date.parse(from) - n * DAY), to: day(Date.parse(from) - DAY) } : null, start = before?.from ?? from, w = within(c, reports, 'o.location'), wp = within(c, reports, 'p.location')
      const rows = await c.db.all(`WITH x AS MATERIALIZED (SELECT o.day,l.sku,sum(l.fulfilled) units,sum(l.net*l.fulfilled/l.qty) sales FROM orders o INDEXED BY orders_day CROSS JOIN order_line l ON l.order_id=o.id WHERE o.entity=? AND o.day BETWEEN ? AND ? AND l.fulfilled>0 AND ${w.sql} GROUP BY 1,2 UNION ALL SELECT day,sku,sum(qty),sum(sales) FROM (${tradeSales}${wp.sql} GROUP BY p.ref) GROUP BY 1,2)
        SELECT 'day' of,day key,sum(units) units,sum(sales) sales,0 units_before,0 sales_before FROM x WHERE day>=? GROUP BY day UNION ALL SELECT 'sku',sku,sum(CASE WHEN day>=? THEN units ELSE 0 END),sum(CASE WHEN day>=? THEN sales ELSE 0 END),sum(CASE WHEN day<? THEN units ELSE 0 END),sum(CASE WHEN day<? THEN sales ELSE 0 END) FROM x GROUP BY sku`, c.entity, start, to, ...w.args, c.entity, start, to, ...wp.args, from, from, from, from, from)
      const sold = new Map(rows.filter(r => r.of === 'day').map(r => [r.key as string, r])), items = rows.filter(r => r.of === 'sku'), sum = (k: string) => items.reduce((a, r) => a + r[k], 0), lost = (r: Row) => r.sales - r.sales_before
      const best = [...items].filter(r => r.sales > 0).sort((a, b) => b.sales - a.sales).slice(0, 20), fell = before ? [...items].filter(r => lost(r) < 0).sort((a, b) => lost(a) - lost(b)).slice(0, 20) : [], names = new Map((await c.db.all(`SELECT k.id,k.code,k.kind,k.volume_ul,s.name,${field} field FROM sku k JOIN scent s ON s.id=k.scent JOIN house h ON h.id=s.house WHERE k.id IN (SELECT value FROM json_each(?))`, JSON.stringify([...new Set([...best, ...fell].map(r => r.key))]))).map(k => [k.id, k]))
      const line = ({ of, key, ...r }: Row): Row => ({ ...names.get(key), ...r })
      return { currency: c.actor.currency, from, to, before, open: to >= marketDay(c), units: sum('units'), sales: sum('sales'), units_before: sum('units_before'), sales_before: sum('sales_before'), days: n <= 366 ? Array.from({ length: n }, (_, i) => day(Date.parse(from) + i * DAY)).map(d => ({ day: d, units: sold.get(d)?.units ?? 0, sales: sold.get(d)?.sales ?? 0 })) : [], best: best.map(line), fell: fell.map(line) }
    }
  },
  /** Receipts at the tills by day of the week and hour, on the store's own clock, over eight whole weeks. */
  busy: {
    roles: reports, async run(c, p) {
      const { to } = span(c, { to: p.to ?? '' }), from = new Date(Date.parse(to) - 55 * 86400000).toISOString().slice(0, 10), w = within(c, reports, 'l.id')
      const [places, rows] = await Promise.all([
        c.db.all(`SELECT l.id,l.name,l.tz FROM location l WHERE l.entity=? AND l.kind='store' AND l.state='active' AND ${w.sql} ORDER BY l.name,l.id`, c.entity, ...w.args),
        // Counted by hour since 1970 modulo a week, so the database hands back 168 rows for each store at most.
        c.db.all("SELECT o.location,o.at/3600000%168 h,count(*) n FROM orders o INDEXED BY orders_day WHERE o.entity=? AND o.day BETWEEN ? AND ? AND o.origin='pos' AND EXISTS(SELECT 1 FROM order_line l WHERE l.order_id=o.id AND l.fulfilled>0) GROUP BY 1,2", c.entity, from, to)])
      // The first of January 1970 was a Thursday.
      return { from, to, items: places.map(l => { const off = aheadBy(c.now, l.tz); return { id: l.id, name: l.name, hours: rows.filter(r => r.location === l.id).map(r => { const h = (r.h + off) % 168; return { day: (Math.floor(h / 24) + 3) % 7, hour: h % 24, n: r.n } }) } }) }
    }
  },
  /** Scents that customers bought and kept in the same order in the chosen days. One order alone says nothing, so a pair needs two. Samples, kits and testers are left out. */
  pairs: {
    roles: reports, async run(c, p) {
      const { from, to } = span(c, p), w = within(c, reports, 'o.location')
      const rows = await c.db.all(`WITH x AS MATERIALIZED (SELECT DISTINCT l.order_id o,k.scent s FROM orders o INDEXED BY orders_day CROSS JOIN order_line l ON l.order_id=o.id JOIN sku k ON k.id=l.sku WHERE o.entity=? AND o.day BETWEEN ? AND ? AND l.fulfilled>l.returned AND k.kind IN ('bottle','partner') AND ${w.sql}),
        y AS MATERIALIZED (SELECT o,s FROM x WHERE o IN (SELECT o FROM x GROUP BY o HAVING count(*)>1))
        SELECT 'all' of,'' a,'' b,(SELECT count(DISTINCT o) FROM x) n,(SELECT count(DISTINCT o) FROM y) several UNION ALL SELECT 'one',s,'',count(*),0 FROM x GROUP BY s UNION ALL SELECT * FROM (SELECT 'two',a.s,b.s,count(*) n,0 FROM y a JOIN y b ON b.o=a.o AND b.s>a.s GROUP BY a.s,b.s HAVING n>1 ORDER BY n DESC,a.s,b.s LIMIT 10)`, c.entity, from, to, ...w.args)
      const all = rows.find(r => r.of === 'all')!, orders = new Map(rows.filter(r => r.of === 'one').map(r => [r.a as string, r.n as number])), two = rows.filter(r => r.of === 'two')
      const names = new Map((await c.db.all(`SELECT s.id,s.name,${field} field FROM scent s JOIN house h ON h.id=s.house WHERE s.id IN (SELECT value FROM json_each(?))`, JSON.stringify([...new Set(two.flatMap(r => [r.a, r.b]))]))).map(s => [s.id as string, s])), one = (id: string): Row => ({ ...names.get(id), orders: orders.get(id) })
      // The scent with fewer orders comes first: of those orders, the larger share holds the other one too.
      return { from, to, orders: all.n, several: all.several, items: two.map(r => { const [a, b] = [one(r.a), one(r.b)].sort((x, y) => x.orders - y.orders); return { a, b, n: r.n } }) }
    }
  },
  /** Units sold in the chosen days that customers brought back, by product. A parcel that got lost or came back undelivered was never with the customer, so it is not counted. */
  broughtback: {
    roles: reports, async run(c, p) {
      const { from, to } = span(c, p), w = within(c, reports, 'o.location')
      const rows = await c.db.all(`WITH r AS MATERIALIZED (SELECT r.line,sum(r.qty) back,sum(CASE WHEN r.seal='opened' THEN r.qty ELSE 0 END) opened FROM orders o INDEXED BY orders_day CROSS JOIN order_line l ON l.order_id=o.id CROSS JOIN rma r ON r.line=l.id WHERE o.entity=?1 AND o.day BETWEEN ?2 AND ?3 AND l.returned>0 AND r.state IN ('received','closed') AND COALESCE(r.disposition,'')<>'lost' AND r.parcel IS NULL GROUP BY r.line)
        SELECT l.sku id,sum(l.fulfilled) units,COALESCE(sum(r.back),0) back,COALESCE(sum(r.opened),0) opened FROM orders o INDEXED BY orders_day CROSS JOIN order_line l ON l.order_id=o.id LEFT JOIN r ON r.line=l.id WHERE o.entity=?1 AND o.day BETWEEN ?2 AND ?3 AND l.fulfilled>0 AND ${w.sql.replace('?', '?4')} GROUP BY 1`, c.entity, from, to, ...w.args)
      const most = rows.filter(r => r.back).sort((a, b) => b.back - a.back || a.units - b.units).slice(0, 10), sum = (k: string) => rows.reduce((a, r) => a + r[k], 0)
      const names = new Map((await c.db.all(`SELECT k.id,k.kind,k.volume_ul,s.name,${field} field FROM sku k JOIN scent s ON s.id=k.scent JOIN house h ON h.id=s.house WHERE k.id IN (SELECT value FROM json_each(?))`, JSON.stringify(most.map(r => r.id)))).map(k => [k.id, k]))
      // Why they came back, and how many were exchanged. Read only when something did.
      const told = sum('back') ? await c.db.all(`SELECT l.sku,r.reason,sum(r.qty) n,sum(CASE WHEN EXISTS(SELECT 1 FROM orders x INDEXED BY orders_exchange WHERE x.exchange_of=r.id AND x.entity=r.entity AND x.state<>'cancelled') THEN r.qty ELSE 0 END) swapped FROM orders o INDEXED BY orders_day CROSS JOIN order_line l ON l.order_id=o.id CROSS JOIN rma r ON r.line=l.id
        WHERE o.entity=?1 AND o.day BETWEEN ?2 AND ?3 AND l.returned>0 AND r.state IN ('received','closed') AND COALESCE(r.disposition,'')<>'lost' AND r.parcel IS NULL AND ${w.sql.replace('?', '?4')} GROUP BY 1,2`, c.entity, from, to, ...w.args) : []
      const count = (rows: Row[]) => { const m = new Map<string, number>(); for (const r of rows) { const k = whyBack(r.reason); m.set(k, (m.get(k) ?? 0) + r.n) } return [...m].map(([id, n]) => ({ id, n })).sort((a, b) => b.n - a.n || +(a.id === 'else') - +(b.id === 'else') || (a.id < b.id ? -1 : 1)) }
      return { from, to, units: sum('units'), back: sum('back'), swapped: told.reduce((a, r) => a + r.swapped, 0), why: count(told), items: most.map(r => ({ ...names.get(r.id), ...r, why: count(told.filter(x => x.sku === r.id)) })) }
    }
  },
  /** How the orders of the chosen days were paid, by method and by store. An order paid in two ways counts in both. A marketplace collects the money itself, so its orders stand apart. Trade payments belong to a quote, not to a store. */
  paidby: {
    roles: reports, async run(c, p) {
      const { from, to } = span(c, p), w = within(c, reports, 'o.location'), when = `o.entity=?1 AND o.day BETWEEN ?2 AND ?3 AND ${w.sql.replace('?', '?4')}`
      const rows = (await Promise.all([
        c.db.all(`SELECT o.location,x.kind,count(DISTINCT o.id) orders,sum(x.amount) amount,sum((SELECT COALESCE(sum(r.amount),0) FROM refund r INDEXED BY refund_tender WHERE r.tender=x.id AND r.state='confirmed')) back FROM orders o INDEXED BY orders_day CROSS JOIN tender x INDEXED BY tender_order ON x.order_id=o.id WHERE ${when} AND x.state='confirmed' GROUP BY 1,2`, c.entity, from, to, ...w.args),
        c.db.all(`SELECT o.location,'external' kind,count(*) orders,sum(o.total) amount,0 back FROM orders o INDEXED BY orders_day WHERE ${when} AND o.pay='external' AND o.state IN ('held','done') GROUP BY 1`, c.entity, from, to, ...w.args)])).flat()
      const by = (k: string) => { const m = new Map<string, Row>(); for (const r of rows) { const x = m.get(r[k]) ?? { id: r[k], orders: 0, amount: 0, back: 0, of: {} as Row }; x.orders += r.orders; x.amount += r.amount; x.back += r.back; x.of[r.kind] = (x.of[r.kind] ?? 0) + r.amount; m.set(r[k], x) } return [...m.values()].sort((a, b) => b.amount - a.amount || (a.id < b.id ? -1 : 1)) }
      const names = new Map((await c.db.all('SELECT id,name FROM location WHERE entity=?', c.entity)).map(l => [l.id, l.name]))
      return { currency: c.actor.currency, from, to, amount: rows.reduce((a, r) => a + r.amount, 0), kinds: by('kind').map(({ of: _of, ...x }) => x), places: by('location').map(({ orders: _n, back: _b, ...x }) => ({ ...x, name: names.get(x.id) })) }
    }
  },
  /** When guests of the last four weeks would have come, for each store of this person, the most asked first. */
  slotwish: {
    roles: ['adviser', 'manager'], async run(c) {
      const w = within(c, ['adviser', 'manager'], 'l.id'), rows = await c.db.all(`SELECT l.id,l.name,x.part,sum(x.n) n FROM location l CROSS JOIN slot_wish x ON x.entity=l.entity AND x.location=l.id AND x.day>? WHERE l.entity=? AND l.kind='store' AND l.state='active' AND ${w.sql} GROUP BY l.id,x.part ORDER BY l.name,l.id,n DESC,x.part`, new Date(c.now - 28 * DAY).toISOString().slice(0, 10), c.entity, ...w.args), items = new Map<string, Row>()
      for (const r of rows) { const x = items.get(r.id) ?? { id: r.id, name: r.name, parts: [] }; x.parts.push({ id: r.part, n: r.n }); items.set(r.id, x) }
      return { items: [...items.values()] }
    }
  },
  /** How the store visits of the chosen days went. Only times that have begun count, and a withdrawn time was never offered. Days and hours are those of each store. No guest is named. */
  visited: {
    roles: reports, async run(c, p) {
      const { from, to } = span(c, p), w = within(c, reports, 'l.id'), places = await c.db.all(`SELECT l.id,l.name,l.tz FROM location l WHERE l.entity=? AND l.kind='store' AND ${w.sql} ORDER BY l.name,l.id`, c.entity, ...w.args)
      const at = places.map(l => { const off = aheadBy(c.now, l.tz) * 3600000; return { id: l.id, off, a: Date.parse(from) - off, b: Math.min(Date.parse(to) + 86400000 - off, c.now) } })
      const scents = await cameFor(c, from, to, at), rows = places.length ? await c.db.all(`SELECT location,service,hour,count(*) times,sum(capacity) places,sum(came) came,sum(missed) missed,sum(unsaid) unsaid,sum(cancelled) cancelled,sum(said) said,sum(felt) felt,sum(held) held,sum(told) told,sum(bought) bought,${betters.map(k => `sum(${k}) ${k}`).join()} FROM (
        SELECT s.location,s.service,(s.starts+(z.value->>'off'))/3600000%24 hour,s.capacity,sum(COALESCE((b.state='attended')*b.party,0)) came,sum(COALESCE((b.missed=1)*b.party,0)) missed,sum(COALESCE((b.state='confirmed')*b.party,0)) unsaid,sum(COALESCE((b.state='cancelled' AND b.missed=0)*b.party,0)) cancelled,
          sum(b.state='attended') held,sum(b.state='attended' AND b.bought IS NOT NULL) told,sum(b.state='attended' AND b.bought IS 1) bought,sum(b.state='attended' AND b.felt IS NOT NULL) said,sum(CASE WHEN b.state='attended' THEN COALESCE(b.felt,0) ELSE 0 END) felt,${betters.map(k => `sum(CASE WHEN b.state='attended' THEN instr(b.better,'"${k}"')>0 ELSE 0 END) ${k}`).join()}
        FROM slot s INDEXED BY slot_time JOIN json_each(?4) z ON z.value->>'id'=s.location LEFT JOIN booking b INDEXED BY booking_slot ON b.slot=s.id
        WHERE s.entity=?1 AND s.service IN ('consultation','refill') AND s.starts>=?2 AND s.starts<?3 AND s.starts>=z.value->>'a' AND s.starts<z.value->>'b' AND s.state='open' GROUP BY s.id) GROUP BY 1,2,3`, c.entity, Math.min(...at.map(x => x.a)), Math.max(...at.map(x => x.b)), JSON.stringify(at)) : []
      const keys = ['times', 'places', 'came', 'missed', 'unsaid', 'cancelled', 'said', 'felt', 'held', 'told', 'bought', ...betters], join = (by: (r: Row) => string, head: (r: Row) => Row) => { const m = new Map<string, Row>(); for (const r of rows) { const k = by(r), x = m.get(k) ?? { ...head(r), ...Object.fromEntries(keys.map(n => [n, 0])) }; for (const n of keys) x[n] += r[n] ?? 0; m.set(k, x) }
        // One or two answers would tell the store who gave them.
        return [...m.values()].map(({ said, felt, welcome, advice, choice, time, place, ...x }): Row => ({ ...x, said, rating: said >= 3 ? Math.round(felt / said * 10) / 10 : null, better: said >= 3 ? Object.entries({ welcome, advice, choice, time, place }).filter(([, n]) => n).sort((a, b) => b[1] - a[1]).map(([id, n]) => ({ id, n })) : [], empty: Math.max(0, x.places - x.came - x.missed - x.unsaid) })) }
      const items = join(r => r.location + r.service, r => ({ id: r.location + ':' + r.service, name: places.find(l => l.id === r.location)!.name, service: r.service })).sort((a, b) => (a.name + a.service < b.name + b.service ? -1 : 1))
      return { from, to, total: join(() => '', () => ({}))[0] ?? null, items, hours: join(r => String(r.hour), r => ({ hour: r.hour })).sort((a, b) => a.hour - b.hour), scents }
    }
  },
  /** How long orders of the chosen days waited until every unit was picked. The clock starts with the last payment before that, or with the order itself when it was picked unpaid or came from a marketplace. Whole hours, so half of the orders can be found without reading each one. An order that nobody has paid is not waiting for the store. */
  speed: {
    roles: reports, async run(c, p) {
      const { from, to } = span(c, p), w = within(c, reports, 'o.location')
      const rows = await c.db.all(`SELECT location,fulfil,hour,count(*) n FROM (SELECT o.location,o.fulfil,CASE WHEN o.ready_at IS NULL THEN NULL ELSE min(720,max(0,o.ready_at-max(o.at,COALESCE((SELECT max(x.at) FROM tender x INDEXED BY tender_order WHERE x.order_id=o.id AND x.state='confirmed' AND x.at<=o.ready_at),0)))/3600000) END hour
        FROM orders o INDEXED BY orders_day WHERE o.entity=?1 AND o.day BETWEEN ?2 AND ?3 AND o.fulfil<>'counter' AND (o.state IN ('open','held') AND (o.ready_at IS NOT NULL OR o.pay IN ('paid','external')) OR o.state='done' AND o.ready_at IS NOT NULL) AND ${w.sql.replace('?', '?4').replace('?)', '?5)')}) GROUP BY 1,2,3 ORDER BY 3`, c.entity, from, to, ...w.args)
      const names = new Map((await c.db.all('SELECT id,name FROM location WHERE entity=?', c.entity)).map(l => [l.id, l.name]))
      const figures = (of: Row[]) => { const done = of.filter(r => r.hour !== null), sum = (l: Row[]) => l.reduce((a, r) => a + r.n, 0), orders = sum(done); let seen = 0; const half = [...done].sort((a, b) => a.hour - b.hour).find(r => (seen += r.n) * 2 >= orders)?.hour ?? null; return { orders, half, day: sum(done.filter(r => r.hour < 24)), late: sum(done.filter(r => r.hour >= 48)), waiting: sum(of) - orders } }
      const items = [...new Set(rows.map(r => r.location + ':' + r.fulfil))].map((id): Row => { const of = rows.filter(r => r.location + ':' + r.fulfil === id); return { id, name: names.get(of[0].location), fulfil: of[0].fulfil, ...figures(of) } }).sort((a, b) => (a.name + a.fulfil < b.name + b.fulfil ? -1 : 1))
      return { from, to, total: rows.length ? figures(rows) : null, items }
    }
  },
  /** Orders of the web shop placed in the chosen days: how many were paid and how soon, and how many ran out or were cancelled before that. */
  unpaid: { roles: reports, run: (c, p) => { const { from, to } = span(c, p); return unpaid(c, from, to, within(c, reports, 'o.location')) } },
  /** Which kinds of scent sell in the chosen days, beside the units that are ready to sell now: by family, size, strength and own or partner brand. Bottles only. The sales add up as in the report; trade belongs to a quote and stands apart. */
  range: {
    roles: reports, async run(c, p) {
      const { from, to } = span(c, p), w = within(c, reports, 'o.location'), wf = within(c, reports, 'f.location'), full = "k.kind IN ('bottle','partner')"
      const [sold, free] = await Promise.all([
        c.db.all(`SELECT l.sku id,sum(l.fulfilled) units,sum(l.net*l.fulfilled/l.qty) sales FROM orders o INDEXED BY orders_day CROSS JOIN order_line l ON l.order_id=o.id JOIN sku k ON k.id=l.sku WHERE o.entity=? AND o.day BETWEEN ? AND ? AND l.fulfilled>0 AND ${full} AND ${w.sql} GROUP BY 1`, c.entity, from, to, ...w.args),
        c.db.all(`SELECT f.sku id,sum(f.qty) stock FROM free_stock f JOIN sku k ON k.id=f.sku WHERE f.entity=? AND f.qty>0 AND ${full} AND ${wf.sql} GROUP BY 1`, c.entity, ...wf.args)])
      const goods = new Map<string, Row>(); for (const r of [...sold, ...free]) goods.set(r.id, { units: 0, sales: 0, stock: 0, ...goods.get(r.id), ...r })
      const facts = await c.db.all('SELECT k.id,k.volume_ul size,s.family,s.intensity strength,h.kind house FROM sku k JOIN scent s ON s.id=k.scent JOIN house h ON h.id=s.house WHERE k.id IN (SELECT value FROM json_each(?))', JSON.stringify([...goods.keys()])), all = facts.map((f): Row => ({ ...f, ...goods.get(f.id) }))
      const by = (k: string) => { const m = new Map<string, Row>(); for (const r of all) { const id = String(r[k]), x = m.get(id) ?? { id, products: 0, units: 0, sales: 0, stock: 0 }; x.products++; for (const n of ['units', 'sales', 'stock']) x[n] += r[n]; m.set(id, x) } return [...m.values()].sort((a, b) => b.units - a.units || b.stock - a.stock || (a.id < b.id ? -1 : 1)) }
      // Days that have not come yet sold nothing, so they do not slow the pace down.
      const last = to < marketDay(c) ? to : marketDay(c), days = Math.max(1, Math.round((Date.parse(last) - Date.parse(from)) / DAY) + 1), sum = (k: string) => all.reduce((a, r) => a + r[k], 0)
      return { currency: c.actor.currency, from, to, days, units: sum('units'), stock: sum('stock'), by: { family: by('family'), size: by('size'), strength: by('strength'), house: by('house') } }
    }
  },
  /** The stores side by side in the chosen days, against the same number of days before. */
  stores: { roles: reports, run: (c, p) => stores(c, span(c, p), within(c, reports, 'o.location'), c.covers(money, reports)) },
  /** How the scents that came in during the last twelve months started, in the stores this person reads. */
  fresh: { roles: reports, run: c => fresh(c, col => within(c, reports, col)) },
  /** The discounts of the orders of the chosen days, by promotion and by store. Only units that were handed over count, as in the report. Marketplace and trade orders carry no promotion of the shop. */
  discounts: {
    roles: reports, async run(c, p) {
      const { from, to } = span(c, p), w = within(c, reports, 'o.location'), part = `FROM orders o INDEXED BY orders_day CROSS JOIN order_line l ON l.order_id=o.id`, when = `o.entity=?1 AND o.day BETWEEN ?2 AND ?3 AND l.fulfilled>0 AND ${w.sql.replace('?', '?4').replace('(?)', '(?5)')}`
      const [rows, all, names] = await Promise.all([
        // A discovery kit's credit is kept beside the promotions in the line's snapshot.
        c.db.all(`SELECT location,id,funded_by,count(DISTINCT order_id) orders,sum(amount*fulfilled/qty) amount,sum(net*fulfilled/qty) sales FROM (SELECT o.location,l.order_id,l.fulfilled,l.qty,l.net,x.value->>'id' id,x.value->>'funded_by' funded_by,x.value->>'amount' amount ${part} CROSS JOIN json_each(l.snapshot,'$.parts') x WHERE ${when} UNION ALL SELECT o.location,l.order_id,l.fulfilled,l.qty,l.net,'credit','seller',l.snapshot->>'credit' ${part} WHERE ${when} AND l.snapshot->>'credit'>0) GROUP BY 1,2,3`, c.entity, from, to, ...w.args),
        c.db.all(`SELECT o.location,count(DISTINCT o.id) orders,count(DISTINCT CASE WHEN l.discount>0 THEN o.id END) cut,sum(l.unit*l.fulfilled) listed ${part} WHERE ${when} AND o.pay<>'external' GROUP BY 1`, c.entity, from, to, ...w.args),
        c.db.all('SELECT id,name FROM location WHERE entity=?', c.entity)])
      const kinds = new Map<string, Row>(), places = new Map<string, Row>()
      for (const r of rows) {
        const key = r.id + ':' + r.funded_by, x = kinds.get(key) ?? { id: r.id, funded_by: r.funded_by, orders: 0, amount: 0, sales: 0 }; x.orders += r.orders; x.amount += r.amount; x.sales += r.sales; kinds.set(key, x); places.set(r.location, { amount: (places.get(r.location)?.amount ?? 0) + r.amount })
      }
      const docs = new Map((await c.db.all("SELECT id,data FROM doc WHERE entity=? AND kind='promotion' AND id IN (SELECT value FROM json_each(?))", c.entity, JSON.stringify([...kinds.values()].map(x => x.id)))).map(d => [d.id, JSON.parse(d.data) as Row]))
      const add = (k: string) => all.reduce((a, r) => a + r[k], 0), by = (a: Row, b: Row) => b.amount - a.amount || (a.id < b.id ? -1 : 1)
      return {
        currency: c.actor.currency, from, to, amount: rows.reduce((a, r) => a + r.amount, 0), full: add('listed'), orders: add('orders'), cut: add('cut'),
        items: [...kinds.values()].map((x): Row => { const d = docs.get(x.id); return { ...x, ...(d ? { code: d.code ?? '', type: d.type, value: d.value, starts: d.starts, expires: d.expires } : {}) } }).sort(by),
        places: all.map((r): Row => ({ id: r.location, name: names.find(l => l.id === r.location)?.name, amount: places.get(r.location)?.amount ?? 0, full: r.listed, orders: r.orders, cut: r.cut })).sort(by)
      }
    }
  },
  /** What each campaign earned after returns, from the orders' own records. An order counts only when it carries the campaign's promotion or marketplace code. */
  campaigns: {
    wide: true, roles: ['marketing', 'finance', 'owner'], async run(c) {
      const cost = c.has(...money), list = (await c.db.all("SELECT id,state,data FROM doc WHERE entity=? AND kind='campaign' AND state IN ('approved','suspended','retired') ORDER BY updated DESC LIMIT 40", c.entity)).map((d): Row => ({ id: d.id, state: d.state, ...JSON.parse(d.data) })); if (!list.length) return { currency: c.actor.currency, items: [], partial: false }
      const from = list.map(x => x.starts).sort()[0], to = list.map(x => x.expires).sort().at(-1)!, keys = (k: string) => JSON.stringify([...new Set(list.map(x => x[k]).filter(Boolean))]), cap = 1500
      const [links, days] = await Promise.all([
        c.db.all(`SELECT o.id,o.day,json_extract(e.value,'$.id') key FROM orders o JOIN order_line l ON l.order_id=o.id JOIN json_each(l.snapshot,'$.parts') e WHERE o.entity=?1 AND o.day BETWEEN ?2 AND ?3 AND json_extract(e.value,'$.id') IN (SELECT value FROM json_each(?4)) UNION SELECT o.id,o.day,'code:'||x.attribution FROM ext_line x JOIN orders o ON o.id=x.order_id WHERE x.entity=?1 AND o.day BETWEEN ?2 AND ?3 AND x.attribution IN (SELECT value FROM json_each(?5)) ORDER BY 2 DESC LIMIT ${cap + 1}`, c.entity, from, to, keys('promotion'), keys('tracking')),
        c.db.all("SELECT o.day,count(*) n,sum(EXISTS(SELECT 1 FROM ext_line x WHERE x.order_id=o.id) AND NOT EXISTS(SELECT 1 FROM ext_line x WHERE x.order_id=o.id AND x.attribution NOT IN ('','unknown'))) blind FROM orders o WHERE o.entity=? AND o.day BETWEEN ? AND ? AND EXISTS(SELECT 1 FROM order_line l WHERE l.order_id=o.id AND l.fulfilled>0) GROUP BY o.day", c.entity, from, to)])
      const ids = JSON.stringify([...new Set(links.map(l => l.id))]), [rows, fees] = await Promise.all([c.db.all(sold + ' AND o.id IN (SELECT value FROM json_each(?))', c.entity, ids), feesOf(c, ids)]), byOrder = new Map<string, Row[]>(); for (const r of rows) byOrder.set(r.order_id, [...(byOrder.get(r.order_id) ?? []), r])
      return {
        currency: c.actor.currency, partial: links.length > cap, items: list.map(x => {
          const mine = [...new Set(links.filter(l => l.day >= x.starts && l.day <= x.expires && (l.key === x.promotion || (x.tracking && l.key === 'code:' + x.tracking))).map(l => l.id as string))].filter(o => byOrder.has(o)), sum = { units: 0, returned: 0, sales: 0, cost: 0, fees: 0 }
          for (const o of mine) { for (const r of byOrder.get(o)!) { const e = earned(r); sum.units += r.fulfilled; sum.returned += r.returned; sum.sales += e.sales; sum.cost += e.cost } sum.fees += fees.get(o) ?? 0 }
          const { cost: spent, fees: fee, ...open } = sum, period = days.filter(d => d.day >= x.starts && d.day <= x.expires), orders = period.reduce((a, d) => a + d.n, 0), linked = !!(x.promotion || x.tracking)
          return {
            id: x.id, state: x.state, audience: x.audience, starts: x.starts, expires: x.expires, budget: x.budget, budget_owner: x.budget_owner, linked, orders: mine.length, ...(linked ? { ...open, ...(cost ? { cost: spent, fees: fee, margin: open.sales - spent + fee, after_budget: open.sales - spent + fee - x.budget } : {}) } : {}),
            unlinked: orders - mine.length, unknown: period.reduce((a, d) => a + d.blind, 0), unsettled: mine.filter(o => byOrder.get(o)![0].external && !fees.has(o)).length,
            shared: linked && list.some(y => y.id !== x.id && y.starts <= x.expires && y.expires >= x.starts && ((x.promotion && y.promotion === x.promotion) || (x.tracking && y.tracking === x.tracking)))
          }
        })
      }
    }
  },
  // The rows behind one figure of the report, with the same dates and the same outlets.
  'report.lines': {
    roles: reports, async run(c, p) {
      const { from, to } = span(c, p), cost = c.covers(money, reports), n = many(p, 200), skip = skipped(p), trim = (rows: Row[]) => cut(rows.map(({ cost: k, ...r }): Row => ({ ...r, ...(cost ? { cost: k } : {}) })), n)
      if (p.channel === 'trade') { const w = within(c, reports, 'p.location'); return { currency: c.actor.currency, ...trim(await c.db.all(`SELECT ref id,quote number,day,code,name,qty units,sales,tax,cost FROM (${tradeSales}${w.sql} AND (?='' OR h.name=?) GROUP BY p.ref) ORDER BY day DESC,id LIMIT ${n + 1} OFFSET ${skip}`, c.entity, from, to, ...w.args, p.house ?? '', p.house ?? '')) } }
      const w = within(c, reports, 'o.location')
      return { currency: c.actor.currency, ...trim(await c.db.all(`SELECT l.id,o.id order_id,o.number,o.day,k.code,s.name,l.fulfilled units,l.returned,l.net*l.fulfilled/l.qty sales,l.tax*l.fulfilled/l.qty tax,${costOf} cost FROM order_line l JOIN orders o ON o.id=l.order_id JOIN sku k ON k.id=l.sku JOIN scent s ON s.id=k.scent JOIN house h ON h.id=s.house WHERE o.entity=? AND o.day BETWEEN ? AND ? AND l.fulfilled>0 AND (?='' OR o.origin=?) AND (?='' OR h.name=?) AND ${w.sql} ORDER BY o.day DESC,o.at DESC,l.id LIMIT ${n + 1} OFFSET ${skip}`, c.entity, from, to, p.channel ?? '', p.channel ?? '', p.house ?? '', p.house ?? '', ...w.args)) }
    }
  },
  books: {
    wide: true, roles: ['finance', 'owner'], async run(c, p) {
      const ym = isMonth(p.ym ?? '') ? p.ym : marketDay(c).slice(0, 7)
      const [live, closed, entries, periods, blockers, accounts, adjustments] = await Promise.all([monthReport(c.db, c.entity, ym), c.db.one('SELECT ym,state,report,digest,at FROM period WHERE entity=? AND ym=?', c.entity, ym),
        c.db.all('SELECT j.id,j.day,j.ref,j.memo,j.original_ym,j.at,(SELECT json_group_array(json_array(account,amount)) FROM journal_line WHERE journal=j.id) lines FROM journal j WHERE j.entity=?1 AND j.day BETWEEN ?2||\'-01\' AND ?2||\'-31\' ORDER BY j.day DESC,j.at DESC,j.id LIMIT 60', c.entity, ym),
        c.db.all("SELECT r.period ym,r.n journals,(SELECT state FROM period p WHERE p.entity=r.entity AND p.ym=r.period) state FROM running r WHERE r.entity=? AND r.kind='journal' ORDER BY r.period DESC LIMIT 24", c.entity), closeBlockers(c, ym), accountsOf(c.db, c.entity),
        c.db.all('SELECT id,day,memo FROM journal INDEXED BY journal_original WHERE entity=? AND original_ym=? ORDER BY day LIMIT 60', c.entity, ym)])
      // A closed month is always read from its sealed text.
      const sealed = closed ? JSON.parse(closed.report) : null, past = await pastEntries(c, ym, null, 60, true)
      const listed = [...entries.map(e => ({ ...e, lines: JSON.parse(e.lines) }) as Row), ...past.rows.map(({ id, day, ref, memo, original_ym, at, lines }) => ({ id, day, ref, memo, original_ym, at, lines: lines.map((l: Row) => [l.account, l.amount]) }) as Row)].sort((a, b) => a.day !== b.day ? a.day < b.day ? 1 : -1 : b.at - a.at || (a.id < b.id ? -1 : 1)).slice(0, 60).map(({ at, ...e }) => e)
      return { ...(sealed ?? live), closed: closed && { ym, digest: closed.digest, at: closed.at }, blockers: closed ? [] : blockers, ledger_stock: live.accounts.find(a => a.account === 'inventory')?.balance ?? 0, entries: await withSubjects(c, listed), ...(past.away ? { away: true } : {}), periods, chart: accounts, adjustments, today: marketDay(c) }
    }
  },
  /** What the goods on hand cost, by place and brand, beside the stock account of the books. Goods of suppliers are listed but never counted as ours. */
  worth: {
    wide: true, roles: ['finance', 'owner'], async run(c) {
      const held = "s.bucket IN ('quarantine','damaged','recall','exception')", old = c.now - 180 * DAY
      const from = "FROM location v CROSS JOIN stock s INDEXED BY stock_place ON s.entity=v.entity AND s.location=v.id JOIN lot l ON l.id=s.lot JOIN sku k ON k.id=l.sku JOIN scent z ON z.id=k.scent JOIN house h ON h.id=z.house WHERE v.entity=?1 AND s.qty>0 AND s.bucket IN ('available','quarantine','reserved','picked','transit','damaged','recall','exception')"
      const [groups, lots, sum] = await Promise.all([
        c.db.all(`SELECT v.id place,v.name place_name,h.id house,h.name house_name,l.ownership='consignment' theirs,sum(s.qty) units,sum(s.qty*l.unit_cost) value,sum(CASE WHEN ${held} THEN s.qty*l.unit_cost ELSE 0 END) held,sum(CASE WHEN l.received_at<?2 THEN s.qty*l.unit_cost ELSE 0 END) old ${from} GROUP BY 1,3,5`, c.entity, old),
        c.db.all(`SELECT l.id,l.code,z.name,k.kind,k.volume_ul,${ground('z')},h.name house,v.name place,l.ownership,l.received_at,l.unit_cost,sum(s.qty) units,sum(s.qty*l.unit_cost) value,sum(CASE WHEN ${held} THEN s.qty ELSE 0 END) held ${from} GROUP BY l.id,v.id ORDER BY value DESC,l.id,v.id LIMIT 2001`, c.entity),
        c.db.one(`SELECT ${AT_COST} total,(SELECT COALESCE(sum(amount),0) FROM running WHERE entity=?1 AND kind='ledger' AND key='inventory') books`, c.entity)])
      const own = groups.filter(g => !g.theirs), theirs = groups.filter(g => g.theirs), add = (rows: Row[], k: string) => rows.reduce((a, r) => a + r[k], 0)
      const by = (id: string, name: string) => [...new Set(own.map(g => g[id] as string))].map((x): Row => { const rows = own.filter(g => g[id] === x); return { id: x, name: rows[0][name], units: add(rows, 'units'), value: add(rows, 'value'), held: add(rows, 'held') } }).sort((a, b) => b.value - a.value || (a.name < b.name ? -1 : 1))
      // Returned goods keep their cost among the goods sold until somebody inspects them, so the books leave them out.
      return { currency: c.actor.currency, at: c.now, total: sum!.total, books: sum!.books, uninspected: add(own, 'value') - sum!.total, held: add(own, 'held'), old: add(own, 'old'), theirs: { units: add(theirs, 'units'), value: add(theirs, 'value') }, places: by('place', 'place_name'), houses: by('house', 'house_name'), lots: lots.slice(0, 2000), ...(lots.length > 2000 ? { more: true } : {}) }
    }
  },
  /** How long the stock lasts at the present pace, and the money beyond three months of sales. */
  cover: { wide: true, roles: ['finance', 'owner'], run: cover },
  /** What each way of paying costs, from the fees noted beside bank lines, and how long the money takes. */
  paycost: { wide: true, roles: ['finance', 'owner'], run: (c, p) => payCost(c, span(c, p)) },
  /** What the money in stock earned in 90 days, by brand and product. */
  earns: { wide: true, roles: ['finance', 'owner'], run: earns },
  /** What each marketplace keeps of the sales, from its payout statements. */
  kept: { wide: true, roles: ['finance', 'owner', 'channels'], run: kept },
  /** Who still has to pay the company, by age, and what it still has to pay its suppliers, by day. */
  owed: { wide: true, roles: ['finance', 'owner'], run: owed },
  /** Which products got dearer or cheaper to buy. */
  costs: { wide: true, roles: ['buyer', 'finance', 'owner'], run: costs },
  /** What each price in force leaves after tax and the goods, the lowest first. */
  leaves: { wide: true, roles: ['finance', 'owner', 'buyer'], run: leaves },
  /** The same after a price change that nobody has made. */
  'leaves.try': { wide: true, roles: ['finance', 'owner', 'buyer'], run: tryPrice },
  /** What past price changes did to the sales and to what is left. */
  'leaves.did': { wide: true, roles: ['finance', 'owner', 'buyer'], run: priceDid },
  /** The price each product needs on a marketplace to leave as much as in the own shop. */
  'leaves.market': { wide: true, roles: ['finance', 'owner'], run: marketPrice },
  /** Before finance or the owner approves a promotion: what it leaves of each price. */
  'promo.leaves': { wide: true, roles: ['finance', 'owner'], run: promoLeaves },
  /** For whoever judges a reported reaction: where its lot stands, and how many other reports name it. */
  reaction: { roles: ['safety'], run: reaction },
  /** What each month left over, from the books. */
  profit: { wide: true, roles: ['finance', 'owner'], run: profit },
  /** One month on one page, to print. */
  costcheck: { wide: true, roles: ['finance', 'owner'], run: usualCosts },
  budget: { wide: true, roles: ['finance', 'owner'], run: budget },
  monthpage: { wide: true, roles: ['finance', 'owner'], run: (c, p) => monthPage(c, p, tradeSales) },
  /** Goods that nobody has counted for a while, in the places this person reads. A counter does not see this list, because counts stay blind. */
  uncounted: { roles: counters, run: (c, p) => uncounted(c, p, within(c, counters, 'n.id')) },
  /** What became of the discovery sets: a bottle, an open credit or nothing. */
  sets: { wide: true, roles: ['manager', 'buyer', 'studio', 'finance', 'owner'], run: sets },
  /** What buying the reorder list would cost, by supplier. */
  restock: { wide: true, roles: ['finance', 'owner'], run: restock },
  /** What has to be paid in the next eight weeks, against the money in the bank. */
  cash: { wide: true, roles: ['finance', 'owner'], run: cash },
  /** What each trade customer bought, and who buys less than before. */
  'trade.leaves': { wide: true, roles: ['finance', 'owner', 'buyer'], run: quoteLeaves },
  'trade.gather': { roles: gatherRoles, run: tradeGather },
  'trade.sent': { roles: sentRoles, run: tradeSent },
  stockthen: { wide: true, roles: ['finance', 'owner'], run: stockThen },
  onroad: { roles: roadRoles, run: onTheRoad },
  'onroad.note': { roles: roadRoles, run: roadNote },
  sentback: { roles: backRoles, run: sentBack },
  'sentback.note': { roles: backRoles, run: backNote },
  'purchasing.account': { wide: true, roles: ['buyer', 'finance', 'owner'], run: supplierAccount },
  'consign.paper': { roles: ['buyer', 'finance', 'owner'], run: consignPaper },
  'purchasing.paper': { roles: ['buyer', 'finance', 'owner'], run: orderPaper },
  'trade.paper': { roles: ['manager', 'buyer', 'finance', 'owner'], run: quotePaper },
  'trade.stock': { roles: ['manager', 'warehouse', 'buyer', 'finance', 'owner'], run: quoteStock },
  'trade.fate': { wide: true, roles: ['manager', 'buyer', 'finance', 'owner'], run: quoteFate },
  'trade.buyers': { wide: true, roles: ['manager', 'buyer', 'finance', 'owner'], run: c => buyers(c, tradeSales) },
  /** One partner brand's sales in units, to print and send to its owner. */
  brand: { wide: true, roles: ['buyer', 'finance', 'owner'], run: brandReport },
  'trade.statement': { wide: true, roles: ['finance', 'owner'], run: statement },
  /** What is left of one month, step by step. Without a month it answers with the one that needs work. */
  month: { wide: true, roles: ['finance', 'owner'], run: (c, p) => monthPath(c, p.ym) },
  ledger: {
    wide: true, roles: ['finance', 'owner'], async run(c, p) {
      need(p.account, 'INPUT', 400, { field: 'account' }); const ym = isMonth(p.ym ?? '') ? p.ym : marketDay(c).slice(0, 7), n = many(p, 300), skip = skipped(p), last = skip + n + 1
      const [opening, items] = await Promise.all([c.db.one("SELECT COALESCE(sum(amount),0) n FROM running WHERE entity=? AND kind='ledger' AND key=? AND period<?", c.entity, p.account, ym), c.db.all("SELECT j.id,j.day,j.ref,j.memo,j.original_ym,j.at,(SELECT sum(amount) FROM journal_line WHERE journal=j.id AND account=?2) amount FROM journal j WHERE j.entity=?1 AND j.day BETWEEN ?3||'-01' AND ?3||'-31' AND EXISTS(SELECT 1 FROM journal_line WHERE journal=j.id AND account=?2) ORDER BY j.day,j.at,j.id LIMIT ?4", c.entity, p.account, ym, last)])
      const past = await pastEntries(c, ym, p.account, last, false), all = [...items, ...past.rows.map(({ id, day, ref, memo, original_ym, at, lines }) => ({ id, day, ref, memo, original_ym, at, amount: lines.reduce((t: number, l: Row) => t + (l.account === p.account ? l.amount : 0), 0) }) as Row)]
      const page = cut(all.sort((a, b) => a.day !== b.day ? a.day < b.day ? -1 : 1 : a.at - b.at || (a.id < b.id ? -1 : 1)).slice(skip, last).map(({ at, ...r }) => r as Row), n)
      return { account: p.account, ym, opening: opening!.n, ...page, items: await withSubjects(c, page.items), ...(past.away ? { away: true } : {}) }
    }
  },
  /** The packet a person files by hand. It never says that anything was submitted. */
  filing: {
    wide: true, roles: ['finance', 'owner'], async run(c, p) {
      const d = await c.db.must('DOC', "SELECT * FROM doc WHERE id=? AND entity=? AND kind='filing'", p.id, c.entity), j = JSON.parse(d.data), all = await c.db.all("SELECT id,state,updated,json_extract(data,'$.corrects') corrects,json_extract(data,'$.acknowledgement') reference,json_extract(data,'$.rejection') rejection FROM doc WHERE entity=? AND kind='filing' ORDER BY updated", c.entity)
      const chain = [all.find(x => x.id === d.id)!]; for (let x = chain[0]; x?.corrects && chain.length < 20;) { x = all.find(y => y.id === x.corrects)!; if (x) chain.unshift(x) } for (let x: Row | undefined = chain.at(-1); x && chain.length < 20;) { x = all.find(y => y.corrects === x!.id); if (x) chain.push(x) }
      const kept = await c.db.one('SELECT body FROM filing_packet WHERE doc=?', d.id), x: Packet = kept ? JSON.parse(kept.body) : await packet(c, j, { id: d.id, state: d.state })
      return { id: d.id, rev: d.rev, state: d.state, chain, findings: x.findings, file: x.file, packet: { ...j, seller: x.seller?.legal_name ?? (await c.db.one('SELECT name FROM entity WHERE id=?', c.entity))!.name, seller_details: x.seller, market: c.actor.market, original: j.corrects ?? null, document: x.document, lines: x.lines } }
    }
  },
  customers: {
    roles: carers, async run(c, p) {
      // Every typed word has to start a word of the name. The index gives the people for each word, and only those who have all of them are read.
      const f = served(c), q = (p.q ?? '').trim().slice(0, 80), words = [...new Set(q.split(/\s+/).filter(Boolean))].slice(0, 8).map(spellings)
      const open = f.args[0] === null ? PROFILES : NAMES, most = words.length > 1 ? NAMES : open
      const look = (cap: number) => Promise.all(words.map(async w => { const ids = (await c.db.all('SELECT DISTINCT n.customer id FROM json_each(?) v CROSS JOIN name_word n ON n.entity=? AND n.word>=v.value AND n.word<v.value||char(1114111) LIMIT ?', JSON.stringify(w), c.entity, cap + 1)).map(x => x.id as string); return { ids, all: ids.length <= cap } }))
      // A few are read first. One rare word is enough, because the name itself is compared afterwards.
      let found: Awaited<ReturnType<typeof look>> = []; for (const cap of [15, 300, most]) { found = await look(cap); if (!words.length || found.some(x => x.all)) break }
      // A word that so many people have can't rule anyone out, so the others decide and the name itself is compared.
      const whole = found.filter(x => x.all).map(x => x.ids), sets = whole.map(x => new Set(x)), hits = (whole[0] ?? found[0]?.ids ?? []).filter(id => sets.every(s => s.has(id)))
      const items = await c.db.all(`SELECT c.id,c.name,c.contact_kind,c.verified,c.state,c.merged_into,c.at,(SELECT count(*) FROM orders o WHERE o.customer=c.id) orders,COALESCE((SELECT sum(delta) FROM points p WHERE p.entity=c.entity AND p.customer=c.id),0) points FROM ${q ? '(SELECT DISTINCT value id FROM json_each(?)) h CROSS JOIN customer c ON c.id=h.id' : 'customer c'} WHERE ${q ? '+' : ''}c.entity=? AND c.state<>'erased' ${q ? `AND (c.id=? OR NOT EXISTS(SELECT 1 FROM json_each(?) w WHERE NOT EXISTS(SELECT 1 FROM json_each(w.value) v WHERE instr(' '||${cleanName('c.name')},' '||v.value)>0)))` : ''} AND ${f.sql} ORDER BY c.at DESC LIMIT 80`, ...(q ? [JSON.stringify([...hits.slice(0, open), q]), c.entity, q, JSON.stringify(words)] : [c.entity]), ...f.args)
      return { items, ...(hits.length > open || (words.length && !whole.length) ? { more: true } : {}) }
    }
  },
  /** One profile. The contact itself is never shown, only its kind. */
  customer: {
    roles: carers, async run(c, p) {
      const n = many(p, 40), f = served(c), x = await c.db.must('CUSTOMER', `SELECT c.id,c.name,c.contact_kind,c.verified,c.lang,c.state,c.merged_into,c.at,EXISTS(SELECT 1 FROM suppression s WHERE s.entity=c.entity AND s.contact_hash=c.contact_hash) suppressed FROM customer c WHERE c.id=? AND c.entity=? AND ${f.sql}`, p.id, c.entity, ...f.args), w = within(c, carers, 'o.location')
      // Requests asked under a profile that was joined into this one belong to the same person.
      const joined = await c.db.all(`WITH RECURSIVE g(id) AS (SELECT ? UNION SELECT x.id FROM g CROSS JOIN customer x ON x.merged_into=g.id) SELECT c.id,c.name,${f.sql} seen FROM g CROSS JOIN customer c ON c.id=g.id WHERE c.entity=? AND c.state='merged' AND c.id<>?`, x.id, ...f.args, c.entity, x.id)
      const [orders, consent, points, benefits] = await Promise.all([c.db.all(`SELECT o.id,o.number,o.day,o.total,o.currency,o.state FROM orders o WHERE o.entity=? AND o.customer=? AND ${w.sql} ORDER BY o.at DESC LIMIT ${n + 1}`, c.entity, x.id, ...w.args), c.db.all('SELECT seq,purpose,channel,state,policy,lang,at FROM consent WHERE entity=? AND customer=? ORDER BY seq DESC LIMIT 60', c.entity, x.id),
        c.db.all('SELECT seq,delta,kind,ref,at FROM points WHERE entity=? AND customer=? ORDER BY seq DESC LIMIT 60', c.entity, x.id), c.db.all('SELECT id,kind,value,currency,state,expires FROM benefit WHERE entity=? AND customer=? ORDER BY expires DESC LIMIT 40', c.entity, x.id)])
      return { ...x, orders: orders.slice(0, n), ...(orders.length > n ? { more: true } : {}), consent, points, benefits, asks: await asksOf(c, 'customer', [x.id, ...joined.map(j => j.id as string)]), joined: joined.filter(j => j.seen).map(j => ({ id: j.id, name: j.name })), balance: points.length < 60 ? points.reduce((a, r) => a + r.delta, 0) : (await c.db.one('SELECT sum(delta) n FROM points WHERE entity=? AND customer=?', c.entity, x.id))!.n }
    }
  },
  membership: {
    roles: ['care', 'manager', 'marketing', 'finance', 'owner'], async run(c) {
      const near = within(c, ['care', 'manager', 'marketing', 'finance', 'owner'], 'o.location')
      const [points, benefits, rules, events] = await Promise.all([c.db.all("SELECT key kind,amount n,n entries FROM running WHERE entity=? AND kind='points' ORDER BY key", c.entity), c.db.all("SELECT substr(key,1,instr(key,':')-1) kind,substr(key,instr(key,':')+1) state,n,amount value FROM running WHERE entity=? AND kind='benefit' AND n>0 ORDER BY key", c.entity),
        c.db.all("SELECT key,value FROM setting WHERE entity=? AND key IN ('discovery_value','points_unit','reward_points','reward_value')", c.entity), c.db.all('SELECT e.seq,e.kind,e.at,b.kind benefit,b.value,o.number FROM benefit_event e JOIN benefit b ON b.id=e.benefit LEFT JOIN orders o ON o.id=e.order_id WHERE b.entity=? AND ' + near.sql + ' ORDER BY e.seq DESC LIMIT 40', c.entity, ...near.args)])
      const rule = Object.fromEntries(rules.map(r => [r.key, +r.value])), balance = points.reduce((a, r) => a + r.n, 0)
      return { points, benefits, rules: rule, balance, liability: { benefits: benefits.filter(b => b.state === 'granted').reduce((a, b) => a + b.value, 0), points: rule.reward_points ? Math.floor(balance * rule.reward_value / rule.reward_points) : null }, events, /** Left out for people who do not lead a store. */ hands: await sameHand(c), gift: { approved: !!(await approvedValue(c.db, c.entity, c.now)), ...(await giftSums(c.db, c.entity, c.now)) } as Row }
    }
  },
  audit: {
    roles: ['owner', 'admin', 'finance', 'safety', 'manager'], async run(c, p) {
      // A person limited to stores reads their own entries and those about something of their stores. Everything else stays out, also what names no store.
      const places = c.places('owner', 'admin', 'finance', 'safety', 'manager'), own = places ? c.actor.person : '', near = JSON.stringify(places ?? [])
      // People type what is printed: a lot code, an order or purchase number, a product code. Two suppliers can use the same lot code, so one code can mean several things.
      const about = p.object ? await named(c, p.object) : [''], js = JSON.stringify(about)
      const who = p.person ?? '', area = p.area && Object.hasOwn(auditAreas, p.area) ? auditAreas[p.area] : null, end = isDay(p.until) && Date.parse(p.until!) + 86400000 - (c.actor.market === 'ID' ? 7 : 8) * 3600000 || Number.MAX_SAFE_INTEGER, walk = !p.object && !!(who || area || isDay(p.until))
      const fits = `(?6='' OR a.person=?6) AND (?7='' OR substr(a.op,1,instr(a.op,'.')-1) IN (SELECT value FROM json_each(iif(?7='','[]',?7)))) AND a.at<?8`, asks = [who, area ? JSON.stringify(area) : '', end]
      let before = +(p.before ?? 0) || Number.MAX_SAFE_INTEGER
      // Entries are numbered in the order of time, so the last one of a day is found by halving.
      if (walk && isDay(p.until)) before = Math.min(before, (await c.db.one('WITH RECURSIVE f(lo,hi) AS (SELECT min(seq),max(seq)+1 FROM audit UNION ALL SELECT iif((SELECT at FROM audit WHERE seq>=(lo+hi)/2 ORDER BY seq LIMIT 1)<?1,(lo+hi)/2+1,lo),iif((SELECT at FROM audit WHERE seq>=(lo+hi)/2 ORDER BY seq LIMIT 1)<?1,hi,(lo+hi)/2) FROM f WHERE lo<hi) SELECT lo FROM f WHERE lo>=hi', end))?.lo ?? before)
      const [items, seal, waiting, floor] = await Promise.all([c.db.all("SELECT a.seq,a.at,a.person,(SELECT name FROM staff t WHERE t.person=a.person AND t.entity=a.entity LIMIT 1) name,a.op,a.object,a.reason,a.revision,a.detail,a.correlation FROM " + (walk ? `(SELECT * FROM audit WHERE seq<?3 ORDER BY seq DESC LIMIT ${auditStep})` : 'audit') + ' a WHERE ' + (p.object ? 'a.seq IN (SELECT seq FROM audit WHERE entity=?1 AND object IN (SELECT value FROM json_each(?2)) UNION SELECT seq FROM audit WHERE entity=?1 AND correlation IN (SELECT value FROM json_each(?2)))' : "+a.entity=?1 AND ?2=?2") + ` AND a.seq<?3 AND (?4='' OR a.person=?4 OR ${ofStores.replace('?', '?5')}) AND ${fits} ORDER BY a.seq DESC LIMIT 60`, c.entity, js, before, own, near, ...asks),
        c.db.one('SELECT upto,digest,at FROM audit_seal ORDER BY upto DESC LIMIT 1'), c.db.one('SELECT count(*) n FROM (SELECT 1 FROM audit WHERE seq>COALESCE((SELECT max(upto) FROM audit_seal),0) AND +entity=? LIMIT 1001)', c.entity),
        walk ? c.db.one(`SELECT seq,at FROM audit WHERE seq<? ORDER BY seq DESC LIMIT 1 OFFSET ${auditStep - 1}`, before) : null])
      let past: { rows: Row[]; away?: true } = { rows: items }
      const keep = (r: Row) => (!who || r.person === who) && (!area || area.includes(r.op.split('.')[0])) && r.at < end
      if (!walk) for (const object of about) { const was = past; past = await withPast(c, 'audit', object, was.rows, 60, r => r.seq < before && (!object || r.object === object || r.correlation === object) && keep(r), json => c.db.all(`SELECT a.seq,a.at,a.person,(SELECT name FROM staff t WHERE t.person=a.person AND t.entity=a.entity LIMIT 1) name,a.op,a.object,a.reason,a.revision,a.detail,a.correlation FROM ${asTable('audit', '?1')} a WHERE ?2='' OR a.person=?2 OR ${ofStores.replace('?', '?3')}`, json, own, near), before); if (was.away) past.away = true }
      // Where the next page starts. `looked` is the day this step got back to when it found less than a full page.
      const full = past.rows.length === 60, next = full ? past.rows.at(-1)!.seq : floor?.seq ?? null, old = walk && !next && +(await markOf(c.db, c.entity, 'audit') ?? 0) > 0
      const people = await c.db.all('SELECT person id,min(name) name FROM staff WHERE entity=?1 AND (?2=\'\' OR person=?2) GROUP BY person ORDER BY 2 LIMIT 500', c.entity, own)
      return { next, ...(!full && floor ? { looked: floor.at } : {}), ...(old ? { older: true } : {}), people, items: past.rows, names: await namesIn(c, past.rows), seal, unsealed: waiting!.n, own: !!own, today: marketDay(c), since: (await c.db.one("SELECT min(period) ym FROM running WHERE entity=? AND kind='journal' AND key=''", c.entity))!.ym, ...(past.away ? { away: true } : {}) }
    }
  },
  /** Old records: whether the archive is connected and on, what left, and on request a dry run that changes nothing. */
  archive: {
    wide: true, roles: ['owner', 'finance', 'admin'], async run(c, p) { const months = Math.trunc(+(p.months ?? 0)); return { ...await status(c), ...(p.months ? (need(months >= 3 && months <= 120, 'INPUT', 400, { field: 'months' }), { plan: await plan(c, months) }) : {}) } }
  },
  capacity: {
    roles: ['owner', 'admin', 'manager'], async run(c) {
      const [days, forced] = await Promise.all([c.db.all('SELECT * FROM usage_day ORDER BY day DESC LIMIT 14'), c.db.one("SELECT value FROM setting WHERE entity=? AND key='mode'", c.entity)]), today = new Date(c.now).toISOString().slice(0, 10)
      return { limits, days, today, mode: forced?.value ?? 'AUTO', measured: modeFor(days.find(d => d.day === today) ?? {}) }
    }
  },
  /** What is held or opened, by whom, on what evidence, and when it is looked at again. */
  launch: {
    roles: ['owner', 'safety', 'manager', 'channels', 'marketing', 'buyer', 'admin', 'finance'], async run(c) {
      const label = "CASE w.scope WHEN 'sku' THEN COALESCE((SELECT s.name||' · '||k.code FROM sku k JOIN scent s ON s.id=k.scent WHERE k.id=w.target),w.target) WHEN 'house' THEN COALESCE((SELECT name FROM house WHERE id=w.target),w.target) ELSE w.target END label,COALESCE((SELECT name FROM staff t WHERE t.person=w.owner AND t.entity=w.entity LIMIT 1),w.owner) owner_name"
      const [holds, history, skus, houses, channels] = await Promise.all([
        c.db.all(`SELECT w.*,${label} FROM launch_switch w WHERE w.entity=?1 AND w.state='held' AND w.seq=(SELECT max(t.seq) FROM launch_switch t WHERE t.entity=w.entity AND t.scope=w.scope AND t.target=w.target AND t.channel=w.channel AND t.starts<=?2) ORDER BY w.review_at IS NULL,w.review_at LIMIT 100`, c.entity, c.now),
        c.db.all(`SELECT w.*,${label} FROM launch_switch w WHERE w.entity=? ORDER BY w.seq DESC LIMIT 60`, c.entity), c.db.all(`SELECT k.id,k.code,s.name FROM sku k JOIN scent s ON s.id=k.scent WHERE k.entity=? ORDER BY s.name,k.code LIMIT ${RANGE}`, c.entity), c.db.all('SELECT id,name FROM house WHERE entity=? ORDER BY name', c.entity), c.db.all('SELECT DISTINCT origin FROM connection WHERE entity=? ORDER BY origin', c.entity)])
      return { holds, history, skus, houses, channels: ['pos', 'web', 'trade', ...channels.map(x => x.origin)] }
    }
  },
  /** What buyers think of each perfume. A refused or unread review counts too, so the store sees more than the shop shows. What a customer took back is gone. */
  rated: {
    roles: ['care', 'marketing', 'manager'], async run(c) {
      const rows = await c.db.all(`SELECT s.id,s.name,s.house,count(*) n,avg(q.rating) average,sum(q.rating<=2) low,sum(q.state='review') waiting,sum(q.state='rejected') refused,sum(q.state='approved') shown,sum(q.state='approved' AND q.rating<=2 AND NOT EXISTS(SELECT 1 FROM doc a WHERE a.id='ra_'||q.id AND a.state IN ('review','approved'))) open,avg(CASE WHEN q.state='approved' THEN q.rating END) public
        FROM (SELECT d.id,d.subject,d.state,d.data->>'rating' rating FROM doc d INDEXED BY doc_kind WHERE d.entity=? AND d.kind='review' AND d.state IN ('review','approved','rejected')) q JOIN scent s ON s.id=q.subject GROUP BY s.id ORDER BY average,n DESC,s.name LIMIT 201`, c.entity), one = (x: number | null) => x === null ? null : Math.round(x * 10) / 10
      return { more: rows.length > 200, items: rows.slice(0, 200).map(r => ({ ...r, average: one(r.average), public: one(r.public) })) }
    }
  },
  /** The approved answers that fit one request, in the language its customer chose in the shop. */
  ready: {
    roles: carers, async run(c, p) {
      const d = await c.db.must('DOC', "SELECT data FROM doc WHERE id=? AND entity=? AND kind='care'", p.id, c.entity), j = JSON.parse(d.data); c.at(j.location, ...carers)
      const lang = (await c.db.one('SELECT lang FROM customer WHERE id=? AND entity=?', j.customer ?? '', c.entity))?.lang ?? (await c.db.one("SELECT json_extract(data,'$.lang') lang FROM doc_rev WHERE id=? AND rev=1 AND note='asked'", p.id))?.lang ?? (c.actor.market === 'ID' ? 0 : 1), text = ['text_id', 'text_ms', 'text_en'][lang]
      const rows = await c.db.all(`SELECT id,json_extract(data,'$.name') name,json_extract(data,'$.${text}') text FROM doc INDEXED BY doc_kind WHERE entity=? AND kind='ready' AND state='approved' ORDER BY name,id LIMIT 101`, c.entity)
      return { lang, more: rows.length > 100, items: rows.slice(0, 100) }
    }
  },
  /** How long customers of the shop wait for a first answer, by store and by what they asked. Whoever still waits counts however long ago they asked. */
  replies: {
    roles: carers, async run(c, p) {
      const days = [30, 60, 90].includes(+(p.days ?? 30)) ? +(p.days ?? 30) : 30, f = within(c, carers, "json_extract(d.data,'$.location')"), since = c.now - days * DAY, most = 3000
      // A request that the customer took back, or whose words were erased before anyone answered, says nothing about the store.
      const rows = await c.db.all(`SELECT * FROM (SELECT d.state,json_extract(d.data,'$.topic') topic,COALESCE(n.name,'') store,COALESCE(n.id,'') place,(SELECT min(at) FROM doc_rev WHERE id=d.id AND note='asked') asked,(SELECT min(at) FROM doc_rev WHERE id=d.id AND note='answered') told,json_extract(d.data,'$.note') words
        FROM doc d INDEXED BY doc_kind LEFT JOIN location n ON n.id=json_extract(d.data,'$.location') WHERE d.entity=? AND d.kind='care' AND json_extract(d.data,'$.topic') LIKE 'Customer: %' AND ${f.sql}) q
        WHERE (q.asked>? OR (q.told IS NULL AND q.state<>'closed')) AND NOT (q.told IS NULL AND q.state='closed' AND (q.words='-' OR q.words LIKE 'withdrawn. %')) ORDER BY q.asked DESC LIMIT ${most + 1}`, c.entity, ...f.args, since)
      const read = rows.slice(0, most), sum = (all: Row[]) => {
        const recent = all.filter(r => r.asked > since), took = recent.filter(r => r.told).map(r => r.told - r.asked).sort((a, b) => a - b), open = all.filter(r => !r.told && r.state !== 'closed'), known = open.filter(r => r.asked).map(r => r.asked as number), half = took.length >> 1
        return { asked: recent.length, answered: took.length, quick: took.filter(x => x <= DAY).length, silent: recent.filter(r => !r.told && r.state === 'closed').length, usual: !took.length ? null : took.length % 2 ? took[half]! : Math.round((took[half - 1]! + took[half]!) / 2), waiting: open.length, oldest: known.length ? c.now - Math.min(...known) : null }
      }, by = (key: string, more: (r: Row) => Row) => [...new Set(read.map(r => r[key] as string))].map(id => { const all = read.filter(r => r[key] === id); return { id, ...more(all[0]!), ...sum(all) } }).sort((a, b) => b.waiting - a.waiting || b.asked - a.asked || (a.id < b.id ? -1 : 1))
      return { days, more: rows.length > most, total: sum(read), stores: by('place', r => ({ name: r.store })), topics: by('topic', () => ({})) }
    }
  },
  /** What visitors ask about each perfume before they buy, beside the common questions that already answer it. */
  wondered: {
    roles: carers, async run(c, p) {
      const days = [30, 60, 90].includes(+(p.days ?? 90)) ? +(p.days ?? 90) : 90, f = within(c, carers, "json_extract(d.data,'$.location')"), since = c.now - days * DAY, most = 2000
      const rows = await c.db.all(`SELECT * FROM (SELECT d.state,json_extract(d.data,'$.note') words,r.at asked,json_extract(r.data,'$.scent') scent,EXISTS(SELECT 1 FROM doc_rev WHERE id=d.id AND note='answered') told
        FROM doc d INDEXED BY doc_kind CROSS JOIN doc_rev r ON r.id=d.id AND r.rev=1 WHERE d.entity=? AND d.kind='care' AND d.id>='dq_' AND d.id<'dq\`' AND r.at>? AND ${f.sql}) q WHERE NOT (q.told=0 AND q.state='closed' AND q.words='-') ORDER BY q.asked DESC LIMIT ${most + 1}`, c.entity, since, ...f.args)
      // Before the perfume was kept with the question, only its name in front of the words said which one it was.
      const read = rows.slice(0, most), before = (r: Row) => r.words.includes(': ') ? r.words.split(': ')[0] as string : '', of = (r: Row) => scents.find(x => r.scent ? x.id === r.scent : x.name === before(r))
      const scents = await c.db.all("SELECT s.id,s.name,h.name house,(SELECT count(*) FROM doc WHERE entity=s.entity AND kind='common' AND state='approved' AND subject=s.id) live,(SELECT count(*) FROM doc WHERE entity=s.entity AND kind='common' AND state IN ('draft','review') AND subject=s.id) coming FROM scent s JOIN house h ON h.id=s.house WHERE s.entity=? AND (s.id IN (SELECT value FROM json_each(?)) OR s.name IN (SELECT value FROM json_each(?)))", c.entity, JSON.stringify([...new Set(read.flatMap(r => r.scent ?? []))]), JSON.stringify([...new Set(read.filter(r => !r.scent).map(before))])), found = new Map<string, Row[]>()
      for (const r of read) { const x = of(r); if (x) found.set(x.id, [...(found.get(x.id) ?? []), r]) }
      const items = scents.filter(x => found.has(x.id)).map(x => { const all = found.get(x.id)!; return { ...x, asked: all.length, waiting: all.filter(r => !r.told && r.state !== 'closed').length, latest: all.filter(r => r.words !== '-').slice(0, 3).map(r => r.words.startsWith(x.name + ': ') ? r.words.slice(x.name.length + 2) : r.words) } as Row })
      items.sort((a, b) => b.asked - a.asked || (a.name < b.name ? -1 : 1)); return { days, more: rows.length > most || items.length > 100, items: items.slice(0, 100) }
    }
  },
  /** Codes that point at two things, waiting for a person to pick one. */
  aliases: {
    roles: ['buyer', 'studio', 'manager', 'warehouse', 'channels', 'owner'], run: async (c, p) => cut(await c.db.all(`SELECT a.id,a.kind,a.value,a.target,COALESCE((SELECT s.name||' · '||k.code FROM sku k JOIN scent s ON s.id=k.scent WHERE k.id=a.target),(SELECT 'Lot '||code FROM lot WHERE id=a.target),(SELECT name FROM house WHERE id=a.target),a.target) label FROM alias a WHERE a.entity=? AND a.state='review' ORDER BY a.kind,a.value,a.id LIMIT ${many(p, 100) + 1}`, c.entity), many(p, 100))
  },
  /** Names for pickers: active colleagues at the caller's outlets, and pictures whose rights still run in this country. */
  choices: {
    roles: ['care', 'adviser', 'manager', 'marketing', 'admin', 'owner', 'cashier', 'warehouse', 'finance', 'safety', 'channels', 'buyer'], async run(c) {
      const places = c.places('care', 'adviser', 'manager', 'marketing', 'admin', 'owner', 'cashier', 'warehouse', 'finance', 'safety', 'channels', 'buyer'), [people, pictures] = await Promise.all([c.db.all("SELECT t.id,t.name FROM staff t WHERE t.entity=? AND t.state='active' AND (? IS NULL OR EXISTS(SELECT 1 FROM staff_grant g WHERE g.staff=t.id AND (g.location='*' OR g.location IN (SELECT value FROM json_each(?))))) ORDER BY t.name LIMIT 500", c.entity, places === null ? null : 'x', JSON.stringify(places ?? [])),
        c.db.all("SELECT id,json_extract(data,'$.path') path,json_extract(data,'$.expires') expires FROM doc WHERE entity=? AND kind='media' AND state='approved' AND expires>? AND EXISTS(SELECT 1 FROM json_each(data,'$.markets') WHERE value=?) ORDER BY updated DESC LIMIT 500", c.entity, c.now, c.actor.market)])
      return { people, pictures }
    }
  },
  setup: { roles: ['owner', 'admin', 'manager', 'finance', 'safety', 'buyer', 'marketing', 'studio'], run: setup },
  onboarding: {
    roles: ['buyer', 'admin', 'finance', 'owner'], async run(c, p) {
      if (p.batch) return { left: await rehearse(c, p.batch), items: (await c.db.all('SELECT n,kind,key,body,verdict,reason,made FROM onboarding_row WHERE batch=? AND entity=? ORDER BY n', p.batch, c.entity)).map(r => ({ ...r, body: r.body.length < 2000 ? JSON.parse(r.body) : r.body })) }
      return { batches: await c.db.all("SELECT r.batch id,r.kind,count(*) source,sum(verdict='accepted') accepted,sum(verdict='quarantined') quarantined,sum(verdict='excluded') excluded,sum(verdict='repeat') repeated,sum(made<>'') made,(SELECT max(at) FROM audit a WHERE a.entity=r.entity AND a.object=r.batch) at FROM onboarding_row r WHERE r.entity=? GROUP BY r.batch ORDER BY at DESC LIMIT 40", c.entity) }
    }
  }
}
