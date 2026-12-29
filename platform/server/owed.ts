// Who still owes the company money and how old it is, and what the company still owes its suppliers and when.
// The books say how much is open. The newest handovers that add up to it are the ones not paid yet, because a payment settles the oldest first.
import { DAY, dayIn, unsettled } from './core.ts'
import type { Row } from './core.ts'
import type { Ctx } from './bus.ts'
import { banked } from './commands/shared.ts'
import { marketDay } from './commands/finance.ts'

const TRADE = 'receivable:trade:', DISPUTE = 'receivable:dispute'
/** Up to 30, 60 and 90 days, then older. */
const LIMITS = [30, 60, 90]
/** Spreads an open balance over its handovers, newest first. What no handover explains is older than all of them. */
export function aged(owed: number, debits: { day: string; amount: number }[], today: string) {
  const parts = [0, 0, 0, 0]; let left = owed, oldest: string | null = null
  for (const d of [...debits].sort((a, b) => a.day < b.day ? 1 : a.day > b.day ? -1 : 0)) {
    if (left <= 0) break; if (d.amount <= 0) continue
    const n = Math.min(left, d.amount), days = Math.round((Date.parse(today) - Date.parse(d.day)) / DAY), at = LIMITS.findIndex(x => days <= x); parts[at < 0 ? 3 : at] += n; left -= n; oldest = d.day
  }
  parts[3] += left; return { parts, oldest: left > 0 ? null : oldest }
}
const add = (rows: Row[], k: string) => rows.reduce((a, r) => a + (r[k] as number), 0), largest = (k: string) => (a: Row, b: Row) => b[k] - a[k] || (a.id < b.id ? -1 : 1)

export async function owed(c: Ctx) {
  const today = marketDay(c), from = dayIn(c.actor.market, c.now - LIMITS[0] * DAY), week = dayIn(c.actor.market, c.now + 7 * DAY)
  const [open, papers, bills, consigned] = await Promise.all([
    c.db.all("SELECT key account,sum(amount) n FROM running WHERE entity=? AND kind='ledger' AND key>='receivable:' AND key<'receivable;' GROUP BY key HAVING n<>0", c.entity),
    // A payout paper settles the orders in the books, and its money is still to come until the bank shows it.
    c.db.all(`SELECT origin,sum(waiting) n,min(day) day FROM (SELECT n.origin,s.day,s.net-${banked} waiting FROM statement s JOIN connection n ON n.id=s.connection WHERE s.entity=? AND s.state='current') WHERE waiting>0 GROUP BY origin`, c.entity),
    c.db.all('SELECT supplier,amount,due FROM supplier_invoice WHERE entity=? AND paid IS NULL AND amount<>0', c.entity),
    c.db.all(`SELECT i.supplier,sum(i.amount) amount FROM ${unsettled} i GROUP BY i.supplier`, c.entity)])
  const trade = open.filter(x => x.account.startsWith(TRADE)), shops = open.filter(x => !x.account.startsWith(TRADE) && x.account !== DISPUTE), buyers = JSON.stringify(trade.filter(x => x.n > 0).map(x => x.account.slice(TRADE.length))), who = JSON.stringify([...new Set([...trade.map(x => x.account.slice(TRADE.length)), ...bills.map(b => b.supplier), ...consigned.map(b => b.supplier)])])
  const [sent, handed, typed, names] = await Promise.all([
    // Units that came back lower the parcel they came from, not an older one.
    buyers === '[]' ? [] : c.db.all(`SELECT x.account,j.day,sum(l.amount)+COALESCE((SELECT sum(m.amount) FROM trade_back b CROSS JOIN journal r ON r.entity=?1 AND r.ref='tradeback:'||b.id CROSS JOIN journal_line m ON m.journal=r.id AND m.account=x.account WHERE b.parcel=x.parcel),0) amount
      FROM (SELECT p.id parcel,'${TRADE}'||json_extract(q.data,'$.account') account FROM doc q INDEXED BY doc_kind CROSS JOIN trade_parcel p ON p.quote=q.id AND p.state IN ('sent','purged') WHERE q.entity=?1 AND q.kind='trade_quote' AND json_extract(q.data,'$.account') IN (SELECT value FROM json_each(?2))) x
      CROSS JOIN journal j ON j.entity=?1 AND j.ref='trade:'||x.parcel CROSS JOIN journal_line l ON l.journal=j.id AND l.account=x.account GROUP BY x.parcel`, c.entity, buyers),
    // Marketplaces pay within weeks, so only the last 30 days are read order by order.
    shops.some(x => x.n > 0) ? c.db.all("SELECT l.account,j.day,sum(l.amount) amount FROM journal j INDEXED BY journal_day CROSS JOIN journal_line l ON l.journal=j.id WHERE j.entity=? AND j.day>=? AND substr(j.ref,1,7)='fulfil:' AND l.account>='receivable:' AND l.account<'receivable;' GROUP BY 1,2", c.entity, from) : [],
    c.db.all("SELECT l.account,j.day,l.amount FROM journal j CROSS JOIN journal_line l ON l.journal=j.id WHERE j.entity=? AND j.ref>='adjust:' AND j.ref<'adjust;' AND l.account>='receivable:' AND l.account<'receivable;' AND l.amount>0", c.entity),
    c.db.all("SELECT id,json_extract(data,'$.legal_name') name FROM doc WHERE entity=? AND id IN (SELECT value FROM json_each(?))", c.entity, who)])
  const nameOf = (id: string) => names.find(n => n.id === id)?.name ?? null, debits = (account: string) => [...sent, ...handed, ...typed].filter(d => d.account === account) as { day: string; amount: number }[]
  const customers = trade.filter(x => x.n > 0).map((x): Row => { const id = x.account.slice(TRADE.length), a = aged(x.n, debits(x.account), today); return { id, name: nameOf(id), owed: x.n, parts: a.parts, oldest: a.oldest } }).sort(largest('owed'))
  const markets = [...new Set([...shops.filter(x => x.n > 0).map(x => x.account.slice(11) as string), ...papers.map(p => p.origin as string)])].map((id): Row => {
    const n = Math.max(0, shops.find(x => x.account === 'receivable:' + id)?.n ?? 0), paper = papers.find(p => p.origin === id), old = aged(n, debits('receivable:' + id), today).parts.slice(1).reduce((a, b) => a + b, 0); return { id, owed: n, old, paper: paper?.n ?? 0, paper_day: paper?.day ?? null, total: n + (paper?.n ?? 0) }
  }).sort(largest('total'))
  const suppliers = [...new Set([...bills, ...consigned].map(b => b.supplier as string))].map((id): Row => {
    const mine = bills.filter(b => b.supplier === id), sum = (f: (b: Row) => boolean) => add(mine.filter(b => b.amount > 0 && f(b)), 'amount'), x = { late: sum(b => b.due && b.due < today), week: sum(b => b.due >= today && b.due <= week), later: sum(b => b.due > week), undated: sum(b => !b.due), credit: add(mine.filter(b => b.amount < 0), 'amount'), consigned: consigned.find(s => s.supplier === id)?.amount ?? 0 }
    return { id, name: nameOf(id), ...x, next: mine.filter(b => b.amount > 0 && b.due).map(b => b.due as string).sort()[0] ?? null, total: add(mine, 'amount') + x.consigned }
  }).sort((a, b) => b.late - a.late || b.total - a.total || (a.id < b.id ? -1 : 1))
  return {
    currency: c.actor.currency, today, customers, markets, suppliers, dispute: open.find(x => x.account === DISPUTE)?.n ?? 0,
    // Money that came before the goods went is a debt the other way.
    ahead: -add(shops.filter(x => x.n < 0), 'n'), in: { total: add(customers, 'owed') + add(markets, 'total'), old: customers.reduce((a, x) => a + x.owed - x.parts[0], 0) + add(markets, 'old') }, out: { total: add(suppliers, 'total'), late: add(suppliers, 'late'), week: add(suppliers, 'week') }
  }
}
