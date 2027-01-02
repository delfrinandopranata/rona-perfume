// Books: controlled adjustments, month close and tax document results.
import { bankRef, bankRefs, openDay, varianceMonth } from './shared.ts'
import { Fail, bool, day, dayIn, id, int, list, need, newId, obj, oneOf, opt, s, sha, unsettled } from '../core.ts'
import type { Db, Row } from '../core.ts'
import { define } from '../bus.ts'
import type { Ctx } from '../bus.ts'
import { post } from '../books.ts'
import { IN_TILLS } from './sales.ts'
import { budgeted } from '../profit.ts'

const chart = ['cash', 'safe', 'bank', 'inventory', 'cogs', 'revenue', 'revenue:trade', 'tax_payable', 'tax_withheld', 'shipping_income', 'discounts', 'deposits', 'unallocated', 'suspense', 'sales_returns', 'sampling', 'write_off', 'cash_variance', 'expense:petty', 'expense:rent', 'expense:salary', 'expense:utilities', 'expense:marketing', 'expense:other', 'income:other', 'owner_funds',
  'payable:supplier', 'payable:consignment', 'receivable:dispute', 'marketplace_reserve', 'fees:merchant', 'fees:carrier', 'fees:commission', 'fees:service', 'fees:affiliate', 'clearing:transfer', 'clearing:qris', 'clearing:duitnow', 'clearing:marketplace', 'benefit_liability', 'gift_liability', 'opening_balance']
/** Accounts an adjustment may use: the standard chart plus any the entity already posted to. */
export const accountsOf = async (db: Db, entity: string) => [...new Set([...chart, ...(await db.all("SELECT DISTINCT key account FROM running WHERE entity=? AND kind='ledger'", entity)).map(x => x.account as string)])].sort()
export const isMonth = (v: string) => /^\d{4}-(0[1-9]|1[0-2])$/.test(v)
/** The western-most zone of the market. Its day ends last, so a month is over everywhere once it is over there. */
export const marketDay = (c: Ctx) => dayIn(c.actor.market, c.now)

/** What still stops a month from closing. The close itself checks the same facts inside its batch. */
export async function closeBlockers(c: Ctx, ym: string) {
  const r = await c.db.one(`SELECT (SELECT count(*) FROM variance WHERE entity=?1 AND state='open' AND ${varianceMonth}<=?2) OPEN_VARIANCE,(SELECT count(*) FROM shift WHERE entity=?1 AND state<>'sealed' AND substr(day,1,7)<=?2) SHIFT_OPEN,
    (SELECT count(*) FROM refund WHERE entity=?1 AND state='pending' AND substr(day,1,7)<=?2) REFUND_PENDING,(SELECT count(*) FROM tender WHERE entity=?1 AND state='review' AND note<>'returned' AND substr(day,1,7)<=?2) PAYMENT_UNRESOLVED`, c.entity, ym) as Row
  return Object.entries({ MONTH_RUNNING: ym >= marketDay(c).slice(0, 7) ? 1 : 0, ...r }).filter(([, n]) => n > 0).map(([code, n]) => ({ code, n: n as number }))
}
async function closable(c: Ctx, i: Row) {
  need(isMonth(i.ym), 'INPUT', 400, { field: 'ym' }); need(i.stock_checked && i.tax_checked && i.supplier_checked, 'CLOSE_CHECKS')
  need(!(await c.db.one("SELECT 1 FROM period WHERE entity=? AND ym=? AND state='closed'", c.entity, i.ym)), 'PERIOD_CLOSED')
  const stop = (await closeBlockers(c, i.ym))[0]; if (stop) throw new Fail(stop.code, 409, { n: stop.n })
}
async function adjustable(c: Ctx, i: Row) {
  need(i.lines.every((l: Row) => l.amount !== 0) && i.lines.reduce((a: number, l: Row) => a + l.amount, 0) === 0, 'UNBALANCED')
  const known = await accountsOf(c.db, c.entity); for (const l of i.lines) need(known.includes(l.account), 'ACCOUNT', 409, { account: l.account })
  await openDay(c, i.day)
  if (i.original_ym) need(isMonth(i.original_ym) && i.original_ym <= i.day.slice(0, 7), 'INPUT', 400, { field: 'original_ym' })
}
/** Where a bank line belongs that is no buyer's payment and no payout. `cash` is money carried between the safe and the bank. */
const bankIn: Record<string, string> = { supplier: 'payable:supplier', owner: 'owner_funds', other: 'income:other' }
const bankOut: Record<string, string> = { supplier: 'payable:supplier', tax: 'tax_payable', rent: 'expense:rent', salary: 'expense:salary', utilities: 'expense:utilities', marketing: 'expense:marketing', delivery: 'fees:carrier', owner: 'owner_funds', other: 'expense:other' }
/** A bank statement often arrives after its month has closed. Its lines are then booked today and name the month they belong to. A day that has not come yet is a mistake or a promise, not money. */
export async function bankDay(c: Ctx, day: string): Promise<[string, { original?: string }]> { need(day <= marketDay(c), 'FUTURE_DAY'); return await c.db.one("SELECT 1 FROM period WHERE entity=? AND ym=? AND state='closed'", c.entity, day.slice(0, 7)) ? [marketDay(c), { original: day.slice(0, 7) }] : [day, {}] }
/** Supplier bills still to pay, and money already booked as paid out, or as paid in by a supplier with a minus, that no bank line has shown yet. Those that an open bank line would fit come first. `one` looks up a single record. */
export const outgoing = (db: Db, entity: string, one: string | null = null) => db.all(`SELECT x.* FROM (SELECT r.id,'refund' kind,o.number label,r.amount,r.day,'' supplier FROM refund r JOIN tender t ON t.id=r.tender JOIN orders o ON o.id=r.order_id WHERE r.entity=?1 AND (?2 IS NULL OR r.id=?2) AND r.state='confirmed' AND t.kind NOT IN ('cash','gift_value') AND NOT EXISTS(SELECT 1 FROM journal_ref WHERE entity=?1 AND ref='repaid:'||r.id)
  UNION ALL SELECT s.id,'consignment',COALESCE((SELECT json_extract(data,'$.legal_name') FROM doc WHERE id=s.supplier),''),s.amount,s.day,s.supplier FROM consign_statement s WHERE s.entity=?1 AND (?2 IS NULL OR s.id=?2) AND s.amount<>0 AND NOT EXISTS(SELECT 1 FROM journal_ref WHERE entity=?1 AND ref='settled:'||s.id)
  UNION ALL SELECT f.id,'refund',COALESCE((SELECT json_extract(a.data,'$.legal_name') FROM doc q JOIN doc a ON a.id=json_extract(q.data,'$.account') WHERE q.id=f.quote),''),f.amount,f.day,'' FROM trade_refund f WHERE f.entity=?1 AND (?2 IS NULL OR f.id=?2) AND NOT EXISTS(SELECT 1 FROM journal_ref WHERE entity=?1 AND ref='repaid:'||f.id)
  UNION ALL SELECT b.id,'supplier',COALESCE((SELECT json_extract(data,'$.legal_name') FROM doc WHERE id=b.supplier),'')||' · '||b.number,b.amount,COALESCE(b.due,strftime('%Y-%m-%d',b.at/1000,'unixepoch')),b.supplier FROM supplier_invoice b WHERE b.entity=?1 AND (?2 IS NULL OR b.id=?2) AND b.paid IS NULL AND b.amount<>0) x ORDER BY EXISTS(SELECT 1 FROM bank_entry b INDEXED BY bank_open WHERE b.entity=?1 AND b.state='open' AND b.amount=-x.amount) DESC,x.day DESC LIMIT 60`, entity, one)
/** Names the bills that bank line `bank` of `n` paid. One transfer can pay several bills of one supplier, less its credit notes. Each is settled in full and only once.
 *  With `part`, money that is short of its only bill pays a part of it, and the bill stays open for the rest. */
async function payBills(c: Ctx, bank: string, n: number, bills: string[], part: boolean) {
  const all = JSON.stringify([...new Set(bills)]), OPEN = 'supplier_invoice WHERE entity=? AND paid IS NULL AND amount<>0 AND id IN (SELECT value FROM json_each(?))', rows = await c.db.all('SELECT id,supplier,number,po,amount,due,at,part_of FROM ' + OPEN, c.entity, all), sum = rows.reduce((a, r) => a + r.amount, 0)
  need(rows.length === JSON.parse(all).length && new Set(rows.map(r => r.supplier)).size === 1, 'TARGET'); need(n < 0 || sum < 0, 'BANK_SIDE')
  const rest = sum + n, due = rows.filter(r => r.amount > 0), one = part && n < 0 && rest > 0 && due.length === 1 && rest < due[0].amount ? due[0] : null; need(!rest || one, 'BANK_DIFFERENCE', 409, { difference: rest })
  c.guard('TARGET', `(SELECT count(*) FROM ${OPEN})=? AND (SELECT sum(amount) FROM ${OPEN})=?`, c.entity, all, rows.length, c.entity, all, sum)
  if (one) {
    // The part that was paid stands for itself, so what is open is always the bill.
    const root = one.part_of ?? one.id, name = (await c.db.one('SELECT number FROM supplier_invoice WHERE id=?', root))!.number, used = new Set((await c.db.all("SELECT number FROM supplier_invoice WHERE entity=? AND supplier=? AND number>=?||' (' AND number<?||' )'", c.entity, one.supplier, name, name)).map(r => r.number)); let k = 1; while (used.has(`${name} (${k})`)) k++
    c.add('INSERT INTO supplier_invoice(id,entity,supplier,number,po,amount,due,at,paid,part_of) VALUES(?,?,?,?,?,?,?,?,?,?)', newId('si'), c.entity, one.supplier, `${name} (${k})`, one.po, one.amount - rest, one.due, one.at, bank, root).add('UPDATE supplier_invoice SET amount=? WHERE id=?', rest, one.id)
  }
  c.add('UPDATE supplier_invoice SET paid=? WHERE entity=? AND id<>? AND id IN (SELECT value FROM json_each(?))', bank, c.entity, one?.id ?? '', all)
}
define({
  'bank.book': {
    roles: ['finance'], wide: true, input: { bank: id, as: oneOf('cash', 'supplier', 'owner', 'other', 'refund', 'consignment', 'tax', 'rent', 'salary', 'utilities', 'marketing', 'delivery'), target: opt(id), bills: opt(list(id, 50), []), part: opt(bool, false), note: opt(s(200), '') },
    async run(c, i) {
      const b = await c.db.must('BANK', "SELECT * FROM bank_entry WHERE id=? AND entity=? AND state='open'", i.bank, c.entity), n = b.amount as number, [day, link] = await bankDay(c, b.day), name = await bankRef(c, b.id), book = (ref: string, lines: [string, number][]) => post(c, day, ref, i.note || 'Bank line', lines, link)
      c.guard('BANK', "EXISTS(SELECT 1 FROM bank_entry WHERE id=? AND state='open')", b.id); c.add("UPDATE bank_entry SET state='matched' WHERE id=?", b.id); c.object = b.id
      if (i.as === 'refund' || i.as === 'consignment') {
        const x = i.target ? (await outgoing(c.db, c.entity, i.target)).find(o => o.kind === i.as) : null; need(x, 'TARGET'); need(n === -x.amount, 'BANK_DIFFERENCE', 409, { difference: x.amount + n })
        // The settlement already took its money out of the bank account, so the line only confirms it. The reference lets each be seen once.
        if (i.as === 'consignment') return book('settled:' + x.id, [['bank', n], ['bank', -n]])
        const kind = (await c.db.one('SELECT t.kind FROM refund r JOIN tender t ON t.id=r.tender WHERE r.id=?', x.id))?.kind ?? 'transfer'; return book('repaid:' + x.id, [['bank', n], ['clearing:' + kind, -n]])
      }
      if (i.bills.length) {
        need(i.as === 'supplier', 'BANK_SIDE'); await payBills(c, b.id, n, i.bills, i.part)
        return book(name, [['bank', n], ['payable:supplier', -n]])
      }
      if (i.as === 'cash') {
        if (n < 0) return book(name, [['bank', n], ['safe', -n]])
        // Cash brought to the bank comes out of the safe first, then out of the closed tills. It can never be more than the books hold, and a drawer in use is not at the bank.
        const SUM = "COALESCE((SELECT sum(amount) FROM running WHERE entity=?1 AND kind='ledger' AND key=?2),0)", held = (await c.db.one(`SELECT ${SUM.replace('?2', "'safe'")} safe,${SUM.replace('?2', "'cash'")} cash,${IN_TILLS} used`, c.entity)) as Record<string, number>, safe = Math.max(0, held.safe), room = safe + Math.max(0, held.cash - held.used), first = Math.min(n, safe)
        need(n <= room, 'DEPOSIT_SHORT', 409, { room }); for (const k of ['safe', 'cash']) c.guard('STALE', SUM + '=?3', c.entity, k, held[k]); c.guard('STALE', IN_TILLS + '=?2', c.entity, held.used)
        return book(name, [['bank', n], ['safe', -first], ['cash', first - n]])
      }
      const to = (n > 0 ? bankIn : bankOut)[i.as]; need(to, 'BANK_SIDE'); need(i.note, 'NOTE', 400); book(name, [['bank', n], [to, -n]])
      if (i.as === 'supplier') c.add('UPDATE bank_entry SET loose=? WHERE id=?', i.note, b.id)
    }
  },
  /** A supplier was paid before its bill came. The money is in the books already, so nothing moves there: the bills are named, and nobody pays them again. */
  'bank.bills': {
    roles: ['finance'], wide: true, input: { bank: id, bills: list(id, 50, 1), part: opt(bool, false) },
    async run(c, i) {
      const b = await c.db.must('BANK', 'SELECT id,amount FROM bank_entry WHERE id=? AND entity=? AND loose IS NOT NULL', i.bank, c.entity); c.object = b.id
      c.guard('BANK', 'EXISTS(SELECT 1 FROM bank_entry WHERE id=? AND loose IS NOT NULL)', b.id); c.add('UPDATE bank_entry SET loose=NULL WHERE id=?', b.id); await payBills(c, b.id, b.amount, i.bills, i.part)
    }
  },
  /**
   * A wrong use or a wrong match: what the line had settled waits again, and an entry of the same size the other way takes the old one out of the books. In a closed month nothing moves, the reversal then stands in this one.
   * A line that only confirms a refund or a settlement stays, since its entry marks that money as seen.
   */
  'bank.reopen': {
    roles: ['finance'], wide: true, step: true, input: { id, reason: s() },
    async run(c, i) {
      const b = await c.db.must('BANK', "SELECT id FROM bank_entry WHERE id=? AND entity=? AND state='matched'", i.id, c.entity), rows = await c.db.all(`SELECT j.id,j.day,j.original_ym,l.account,l.amount FROM journal j JOIN journal_line l ON l.journal=j.id WHERE j.entity=?1 AND ${bankRefs('?2')} AND j.reverses IS NULL AND NOT EXISTS(SELECT 1 FROM journal r WHERE r.entity=?1 AND ${bankRefs('?2', 'r')} AND r.reverses=j.id) ORDER BY l.n`, c.entity, b.id), was = rows[0]
      need(was, 'BANK_KEPT'); const [day, link] = await bankDay(c, was.day)
      c.guard('BANK', "EXISTS(SELECT 1 FROM bank_entry WHERE id=? AND state='matched')", b.id); c.add("UPDATE bank_entry SET state='open',loose=NULL WHERE id=?", b.id); c.object = b.id
      // What has reached the bank of a payment is a running sum, which a new match adds to by itself.
      c.add("UPDATE tender SET banked=banked-(SELECT m.amount FROM bank_match m WHERE m.bank=?1 AND m.kind='tender' AND m.target=tender.id) WHERE id IN (SELECT target FROM bank_match WHERE bank=?1 AND kind='tender')", b.id)
      c.add('DELETE FROM bank_match WHERE bank=?', b.id).add('DELETE FROM bank_offset WHERE bank=?', b.id)
      // A part goes back into its bill while that one is still open. Otherwise it waits by itself.
      const PARTS = 'FROM supplier_invoice p WHERE p.entity=?1 AND p.paid=?2 AND p.part_of=supplier_invoice.id'
      c.add(`UPDATE supplier_invoice SET amount=amount+(SELECT sum(p.amount) ${PARTS}) WHERE entity=?1 AND paid IS NULL AND EXISTS(SELECT 1 ${PARTS})`, c.entity, b.id)
      c.add('UPDATE supplier_invoice SET amount=0 WHERE entity=?1 AND paid=?2 AND part_of IS NOT NULL AND EXISTS(SELECT 1 FROM supplier_invoice r WHERE r.id=supplier_invoice.part_of AND r.paid IS NULL)', c.entity, b.id)
      c.add('UPDATE supplier_invoice SET paid=NULL WHERE entity=? AND paid=?', c.entity, b.id)
      post(c, day, await bankRef(c, b.id), 'Bank line opened again', rows.map((l): [string, number] => [l.account, -l.amount]), { reverses: was.id, original: was.original_ym ?? link.original })
    }
  },
  /** From this month on, until the same cost gets another budget. The months before keep theirs. */
  'budget.set': {
    roles: ['finance', 'owner'], wide: true, input: { account: s(80), since: s(7, 7), amount: int() },
    async run(c, i) {
      need(isMonth(i.since), 'INPUT', 400, { field: 'since' }); need(i.since >= marketDay(c).slice(0, 7), 'BUDGET_PAST'); need(budgeted(i.account) && (await accountsOf(c.db, c.entity)).includes(i.account), 'ACCOUNT', 409, { account: i.account }); c.object = i.account
      c.add('INSERT INTO cost_budget(entity,account,since,amount,person,at) VALUES(?,?,?,?,?,?) ON CONFLICT(entity,account,since) DO UPDATE SET amount=excluded.amount,person=excluded.person,at=excluded.at', c.entity, i.account, i.since, i.amount, c.actor.person, c.now)
    }
  },
  'journal.adjust': {
    roles: ['finance'], wide: true, step: true, input: { day, original_ym: opt(s(7)), lines: list(obj({ account: s(80), amount: int(-10000000000) }), 20, 2), evidence: s(300), reason: s() },
    // Refuse a request that could never post before anyone is asked to approve it.
    dual: async (c, i) => { await adjustable(c, i); return ['finance', 'owner'] },
    async run(c, i) { await adjustable(c, i); const x = newId('ad'); post(c, i.day, 'adjust:' + x, i.reason + ' · ' + i.evidence, i.lines.map((l: Row) => [l.account, l.amount]), { original: i.original_ym }); c.object = x; return { id: x } }
  },
  'period.close': {
    roles: ['finance'], wide: true, step: true, input: { ym: s(7, 7), stock_checked: bool, tax_checked: bool, supplier_checked: bool, note: s(300) },
    dual: async (c, i) => { await closable(c, i); return ['owner', 'finance'] },
    async run(c, i) {
      await closable(c, i); const rep = await monthReport(c.db, c.entity, i.ym)
      c.guard('OPEN_VARIANCE', `NOT EXISTS(SELECT 1 FROM variance WHERE entity=? AND state='open' AND ${varianceMonth}<=?)`, c.entity, i.ym); c.guard('SHIFT_OPEN', "NOT EXISTS(SELECT 1 FROM shift WHERE entity=? AND state<>'sealed' AND substr(day,1,7)<=?)", c.entity, i.ym); c.guard('REFUND_PENDING', "NOT EXISTS(SELECT 1 FROM refund WHERE entity=? AND state='pending' AND substr(day,1,7)<=?)", c.entity, i.ym); c.guard('PAYMENT_UNRESOLVED', "NOT EXISTS(SELECT 1 FROM tender WHERE entity=? AND state='review' AND note<>'returned' AND substr(day,1,7)<=?)", c.entity, i.ym)
      c.guard('BOOKS_MOVED', "COALESCE((SELECT n FROM running WHERE entity=? AND kind='journal' AND key='' AND period=?),0)=?", c.entity, i.ym, rep.journals)
      c.guard('PERIOD_CLOSED', "NOT EXISTS(SELECT 1 FROM period WHERE entity=? AND ym=? AND state='closed')", c.entity, i.ym)
      const text = JSON.stringify(rep); c.object = i.ym; c.add("INSERT INTO period(entity,ym,state,report,digest,at) VALUES(?,?,'closed',?,?,?)", c.entity, i.ym, text, await sha(text), c.now); return { digest: await sha(text) }
    }
  },
  'filing.result': {
    roles: ['finance'], wide: true, input: { id, rev: int(1), outcome: oneOf('acknowledged', 'rejected'), reference: s(120), reason: opt(s(300), '') },
    // The submitted content stays as it was sent. Only the answer is added.
    async run(c, i) {
      const d = await c.db.must('DOC', "SELECT * FROM doc WHERE id=? AND entity=? AND kind='filing'", i.id, c.entity); need(d.rev === i.rev, 'STALE'); need(d.state === 'pending', 'TRANSITION'); need(i.outcome === 'acknowledged' || i.reason, 'REASON', 400)
      const data = JSON.stringify({ ...JSON.parse(d.data), acknowledgement: i.reference, rejection: i.reason }); c.revision = d.rev
      c.guard('STALE', "EXISTS(SELECT 1 FROM doc WHERE id=? AND rev=? AND state='pending')", d.id, d.rev)
      c.add('UPDATE doc SET state=?,data=?,updated=? WHERE id=?', i.outcome, data, c.now, d.id)
      c.add('INSERT INTO doc_rev(id,rev,state,data,person,note,at) VALUES(?,?,?,?,?,?,?)', d.id, d.rev, i.outcome, data, c.actor.person, i.reason || i.reference, c.now)
      return { id: d.id, state: i.outcome }
    }
  }
})
/** What the inventory account should hold. An open tester was already booked as an expense, and a return keeps its cost in cogs until someone inspects it. Param: entity */
export const AT_COST = `(SELECT COALESCE(sum(s.qty*l.unit_cost),0) FROM location p CROSS JOIN stock s INDEXED BY stock_place ON s.entity=p.entity AND s.location=p.id JOIN lot l ON l.id=s.lot WHERE p.entity=?1 AND l.ownership<>'consignment' AND s.bucket IN ('available','quarantine','reserved','picked','transit','damaged','recall','exception'))
  -(SELECT COALESCE(sum(r.qty*l.unit_cost),0) FROM rma r INDEXED BY rma_open JOIN lot l ON l.id=r.lot WHERE r.entity=?1 AND r.state IN ('requested','received') AND r.state='received' AND l.ownership<>'consignment')
  -(SELECT COALESCE(sum(l.unit_cost),0) FROM tester x JOIN lot l ON l.id=x.lot WHERE x.entity=?1 AND x.state='open' AND l.state='recalled' AND l.ownership<>'consignment')`
/** What was booked after the month. The shelves can only be read as they are now, so this takes them back to the end of the month. */
const LATER = (account: string) => `(SELECT COALESCE(sum(amount),0) FROM running WHERE entity=?1 AND kind='ledger' AND key='${account}' AND period>?2)`
/** Movements of the month plus the balances carried out of it. Sealed as text when the month closes. */
export async function monthReport(db: Db, entity: string, ym: string) {
  const [rows, n, consignment, benefits, physical] = await Promise.all([
    db.all("SELECT key account,sum(CASE WHEN period=?2 THEN amount ELSE 0 END) amount,sum(amount) balance FROM running WHERE entity=?1 AND kind='ledger' AND period<=?2 GROUP BY key ORDER BY key", entity, ym),
    db.one("SELECT COALESCE(sum(n),0) n FROM running WHERE entity=? AND kind='journal' AND period=?", entity, ym),
    db.one(`SELECT (SELECT COALESCE(sum(amount),0) FROM ${unsettled})+${LATER('payable:consignment')} n`, entity, ym),
    db.one("SELECT COALESCE(sum(amount),0) n,COALESCE(sum(n),0) c FROM running WHERE entity=? AND kind='benefit' AND key LIKE '%:granted'", entity),
    db.one(`SELECT ${AT_COST}-${LATER('inventory')} n`, entity, ym)])
  return { ym, journals: n!.n as number, accounts: rows as { account: string; amount: number; balance: number }[], at_report: { stock_at_cost: physical!.n as number, consignment_unsettled: consignment!.n as number, benefits_open: benefits!.n as number, benefits_count: benefits!.c as number } }
}
