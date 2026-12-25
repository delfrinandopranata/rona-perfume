// Books: controlled adjustments, month close and tax document results.
import { varianceMonth } from './shared.ts'
import { Fail, bool, day, id, int, list, localDay, need, newId, obj, oneOf, opt, s, sha } from '../core.ts'
import type { Db, Row } from '../core.ts'
import { define } from '../bus.ts'
import type { Ctx } from '../bus.ts'
import { post } from '../books.ts'

const chart = ['cash', 'safe', 'bank', 'inventory', 'cogs', 'revenue', 'revenue:trade', 'tax_payable', 'tax_withheld', 'shipping_income', 'discounts', 'deposits', 'unallocated', 'suspense', 'sales_returns', 'sampling', 'write_off', 'cash_variance', 'expense:petty',
  'payable:supplier', 'payable:consignment', 'receivable:dispute', 'marketplace_reserve', 'fees:merchant', 'fees:carrier', 'fees:commission', 'fees:service', 'fees:affiliate', 'clearing:transfer', 'clearing:qris', 'clearing:duitnow', 'clearing:marketplace', 'benefit_liability', 'gift_liability', 'opening_balance']
/** Accounts an adjustment may use: the standard chart plus any the entity already posted to. */
export const accountsOf = async (db: Db, entity: string) => [...new Set([...chart, ...(await db.all("SELECT DISTINCT key account FROM running WHERE entity=? AND kind='ledger'", entity)).map(x => x.account as string)])].sort()
export const isMonth = (v: string) => /^\d{4}-(0[1-9]|1[0-2])$/.test(v)
/** The western-most zone of the market. Its day ends last, so a month is over everywhere once it is over there. */
export const marketDay = (c: Ctx) => localDay(c.actor.market === 'ID' ? 'Asia/Jakarta' : 'Asia/Kuala_Lumpur', c.now)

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
  need(i.day <= marketDay(c), 'FUTURE_DAY'); need(!(await c.db.one("SELECT 1 FROM period WHERE entity=? AND ym=? AND state='closed'", c.entity, i.day.slice(0, 7))), 'PERIOD_CLOSED')
  if (i.original_ym) need(isMonth(i.original_ym) && i.original_ym <= i.day.slice(0, 7), 'INPUT', 400, { field: 'original_ym' })
}
define({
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
const AT_COST = `(SELECT COALESCE(sum(s.qty*l.unit_cost),0) FROM location p CROSS JOIN stock s INDEXED BY stock_place ON s.entity=p.entity AND s.location=p.id JOIN lot l ON l.id=s.lot WHERE p.entity=?1 AND l.ownership<>'consignment' AND s.bucket IN ('available','quarantine','reserved','picked','transit','damaged','recall','exception'))
  -(SELECT COALESCE(sum(r.qty*l.unit_cost),0) FROM rma r JOIN lot l ON l.id=r.lot WHERE r.entity=?1 AND r.state='received' AND l.ownership<>'consignment')
  -(SELECT COALESCE(sum(l.unit_cost),0) FROM tester x JOIN lot l ON l.id=x.lot WHERE x.entity=?1 AND x.state='open' AND l.state='recalled' AND l.ownership<>'consignment')`
/** What was booked after the month. The shelves can only be read as they are now, so this takes them back to the end of the month. */
const LATER = (account: string) => `(SELECT COALESCE(sum(amount),0) FROM running WHERE entity=?1 AND kind='ledger' AND key='${account}' AND period>?2)`
/** Movements of the month plus the balances carried out of it. Sealed as text when the month closes. */
export async function monthReport(db: Db, entity: string, ym: string) {
  const [rows, n, consignment, benefits, physical] = await Promise.all([
    db.all("SELECT key account,sum(CASE WHEN period=?2 THEN amount ELSE 0 END) amount,sum(amount) balance FROM running WHERE entity=?1 AND kind='ledger' AND period<=?2 GROUP BY key ORDER BY key", entity, ym),
    db.one("SELECT COALESCE(sum(n),0) n FROM running WHERE entity=? AND kind='journal' AND period=?", entity, ym),
    db.one(`SELECT (SELECT COALESCE(sum(amount),0) FROM consign_item WHERE entity=?1 AND statement IS NULL)+${LATER('payable:consignment')} n`, entity, ym),
    db.one("SELECT COALESCE(sum(amount),0) n,COALESCE(sum(n),0) c FROM running WHERE entity=? AND kind='benefit' AND key LIKE '%:granted'", entity),
    db.one(`SELECT ${AT_COST}-${LATER('inventory')} n`, entity, ym)])
  return { ym, journals: n!.n as number, accounts: rows as { account: string; amount: number; balance: number }[], at_report: { stock_at_cost: physical!.n as number, consignment_unsettled: consignment!.n as number, benefits_open: benefits!.n as number, benefits_count: benefits!.c as number } }
}
