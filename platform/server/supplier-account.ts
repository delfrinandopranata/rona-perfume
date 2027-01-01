// What the company owes one supplier and why: bills, credit notes and bank payments, with the balance after each. It can be sent to the supplier, so nothing internal is among its lines.
import { DAY, dayIn, need } from './core.ts'
import type { Row } from './core.ts'
import type { Ctx } from './bus.ts'
import { marketDay } from './commands/finance.ts'
import { bankRefs } from './commands/shared.ts'
import { identity } from './order-paper.ts'

const SHOWN = 1000, add = (rows: Row[], k: string) => rows.reduce((a, r) => a + r[k], 0)
export async function supplierAccount(c: Ctx, p: Record<string, string>) {
  const today = marketDay(c), day = (v?: string) => /^\d{4}-\d\d-\d\d$/.test(v ?? ''), to = day(p.to) ? p.to : today, from = day(p.from) ? p.from : new Date(Date.parse(to) - 89 * DAY).toISOString().slice(0, 10); need(from <= to, 'INPUT', 400, { field: 'from' })
  const who = await c.db.must('SUPPLIER', "SELECT id,json_extract(data,'$.legal_name') name FROM doc WHERE id=? AND entity=? AND kind='supplier'", p.supplier, c.entity)
  const [bills, buyer, consigned, loose] = await Promise.all([
    c.db.all("SELECT b.id,b.number,b.amount,b.due,b.at,b.paid,o.number po,e.day paid_day,e.reference FROM supplier_invoice b JOIN po o ON o.id=b.po LEFT JOIN bank_entry e ON e.id=b.paid WHERE b.entity=? AND b.supplier=? AND b.amount<>0", c.entity, who.id), identity(c),
    c.db.one('SELECT 1 FROM consign_statement WHERE entity=? AND supplier=? LIMIT 1', c.entity, who.id),
    // Money to or from a supplier that was booked without its bills. Nobody can tell whose it was, so it is counted and never guessed.
    c.db.one(`SELECT count(*) n FROM bank_entry b WHERE b.entity=?1 AND b.day BETWEEN ?2 AND ?3 AND b.state='matched' AND b.id NOT IN (SELECT paid FROM supplier_invoice WHERE entity=?1 AND paid IS NOT NULL) AND (SELECT sum(l.amount) FROM journal j JOIN journal_line l ON l.journal=j.id WHERE j.entity=b.entity AND ${bankRefs('b.id')} AND l.account='payable:supplier')<>0`, c.entity, from, to)])
  const paid = new Map<string, Row>(), all: Row[] = bills.map(b => ({ id: b.id, day: dayIn(c.actor.market, b.at), at: b.at, what: b.amount < 0 ? 'credit' : 'bill', number: b.number, po: b.po, amount: b.amount, due: b.due, open: !b.paid }))
  // One transfer can pay several bills less their credits. It reads as one line that names them all.
  for (const b of bills) if (b.paid) { const x = paid.get(b.paid) ?? { id: b.paid, day: b.paid_day, at: Infinity, what: 'paid', number: b.reference, amount: 0, pays: [] as string[] }; x.amount -= b.amount; x.pays.push(b.number); paid.set(b.paid, x) }
  for (const x of paid.values()) { x.pays.sort(); if (x.amount > 0) x.what = 'refund'; all.push(x) }
  all.sort((x, y) => x.day !== y.day ? x.day < y.day ? -1 : 1 : x.at !== y.at ? x.at < y.at ? -1 : 1 : x.id < y.id ? -1 : 1)
  const opening = add(all.filter(r => r.day < from), 'amount'); let balance = opening
  const items = all.filter(r => r.day >= from && r.day <= to).map(({ at, ...r }): Row => ({ ...r, balance: balance += r.amount })), sum = (...what: string[]) => add(items.filter(i => what.includes(i.what)), 'amount'), shown = items.slice(-SHOWN), before = items.length - shown.length
  return { currency: c.actor.currency, today, from, to, supplier: who.name, buyer, opening: before ? items[before - 1].balance : opening, closing: balance, billed: sum('bill'), credit: sum('credit'), paid: sum('paid', 'refund'), late: add(all.filter(r => r.open && r.amount > 0 && r.due && r.due < today), 'amount'), items: shown, ...(before ? { more: before } : {}), ...(consigned ? { consigned: true } : {}), loose: loose!.n }
}
