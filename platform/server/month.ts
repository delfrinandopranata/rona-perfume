// The way from the tills to the tax file for one month: what is still open at each step, and what comes next.
import { closeBlockers, isMonth, marketDay } from './commands/finance.ts'
import type { Row } from './core.ts'
import type { Ctx } from './bus.ts'

export interface Item { code: string; n?: number; id?: string }
/** open: someone here can act. wait: the calendar, a second person or the tax office is next. later: an earlier step comes first. */
export interface Step { id: 'tills' | 'payouts' | 'bank' | 'close' | 'file'; state: 'open' | 'wait' | 'later' | 'done'; items: Item[] }

/** The month's tax file that counts now: a corrected one gives way to its correction. */
const fileOf = (c: Ctx, ym: string) => c.db.one(`SELECT f.id,f.state FROM doc f WHERE f.entity=?1 AND f.kind='filing' AND json_extract(f.data,'$.template') IN ('coretax_retail','myinvois_month') AND json_extract(f.data,'$.month')=?2
  AND NOT EXISTS(SELECT 1 FROM doc g WHERE g.entity=?1 AND g.kind='filing' AND json_extract(g.data,'$.corrects')=f.id) ORDER BY f.state='draft',f.updated DESC LIMIT 1`, c.entity, ym)

export async function monthPath(c: Ctx, asked = '') {
  const now = marketDay(c).slice(0, 7)
  // One index step per month, so a long journal costs no more than a short one.
  const months = (await c.db.all(`WITH RECURSIVE m(d) AS (SELECT min(day) FROM journal WHERE entity=?1 UNION ALL SELECT (SELECT min(day) FROM journal WHERE entity=?1 AND day>substr(d,1,7)||'-99') FROM m WHERE d IS NOT NULL)
    SELECT substr(d,1,7) ym,EXISTS(SELECT 1 FROM period p WHERE p.entity=?1 AND p.ym=substr(d,1,7) AND p.state='closed') closed FROM m WHERE d IS NOT NULL ORDER BY 1`, c.entity)).filter(m => m.ym <= now)
  if (months.at(-1)?.ym !== now) months.push({ ym: now, closed: 0 })
  const last = months.filter(m => m.closed).at(-1)?.ym, due = months.find(m => !m.closed && m.ym < now)?.ym ?? (last && (await fileOf(c, last))?.state !== 'acknowledged' ? last : now)
  const ym = isMonth(asked) && asked <= now ? asked : due, end = ym + '-99', closed = !!(months.find(m => m.ym === ym)?.closed ?? (await c.db.one("SELECT 1 FROM period WHERE entity=? AND ym=? AND state='closed'", c.entity, ym)))
  const [stops, more, ask, file] = await Promise.all([closeBlockers(c, ym),
    c.db.one(`SELECT (SELECT count(*) FROM variance WHERE entity=?1 AND state='open' AND kind='till' AND strftime('%Y-%m',at/1000,'unixepoch')<=?2) till,(SELECT count(*) FROM bank_entry WHERE entity=?1 AND state='open' AND day<=?3) bank,
      (SELECT count(*) FROM statement s WHERE s.entity=?1 AND s.state='current' AND s.day<=?3 AND s.net>COALESCE((SELECT sum(b.amount) FROM bank_match b WHERE b.kind='statement' AND b.target=s.id),0)) unbanked`, c.entity, ym, end) as Promise<Row>,
    c.db.one("SELECT id,requester FROM approval WHERE entity=? AND state='pending' AND op='period.close' AND expires>? AND json_extract(input,'$.ym')=? LIMIT 1", c.entity, c.now, ym), fileOf(c, ym)])
  const n = (code: string) => stops.find(s => s.code === code)?.n ?? 0, some = (...x: [string, number][]): Item[] => x.filter(([, k]) => k > 0).map(([code, k]) => ({ code, n: k })), work = (id: Step['id'], items: Item[]): Step => ({ id, state: items.length ? 'open' : 'done', items })
  // A till that still waits for its count also has a difference. It is one piece of work, so it is named once.
  const tills = work('tills', some(['SHIFT_OPEN', n('SHIFT_OPEN')], ['TILL_GAP', n('SHIFT_OPEN') ? 0 : more.till], ['PAYMENT_UNRESOLVED', n('PAYMENT_UNRESOLVED')], ['REFUND_PENDING', n('REFUND_PENDING')]))
  const payouts = work('payouts', some(['PAYOUT_GAP', n('OPEN_VARIANCE') - more.till])), bank = work('bank', some(['BANK_OPEN', more.bank], ['PAYOUT_UNBANKED', more.unbanked]))
  const one = (id: Step['id'], state: Step['state'], code?: string, doc?: string): Step => ({ id, state, items: code ? [{ code, ...(doc ? { id: doc } : {}) }] : [] })
  const close = closed ? one('close', 'done') : ym >= now ? one('close', 'wait', 'MONTH_RUNNING') : stops.length ? one('close', 'later', 'CLOSE_BLOCKED') : ask ? one('close', ask.requester === c.actor.person ? 'wait' : 'open', ask.requester === c.actor.person ? 'CLOSE_SENT' : 'CLOSE_ASKED') : one('close', 'open', 'CLOSE_READY')
  const tax = file?.state === 'acknowledged' ? one('file', 'done') : file?.state === 'pending' ? one('file', 'wait', 'FILE_ANSWER', file.id) : file?.state === 'rejected' ? one('file', 'open', 'FILE_REFUSED', file.id) : !closed ? one('file', 'later', 'FILE_AFTER') : file ? one('file', 'open', file.state === 'approved' ? 'FILE_SEND' : 'FILE_DRAFT', file.id) : one('file', 'open', 'FILE_NONE')
  const steps = [tills, payouts, bank, close, tax]
  return { ym, running: ym >= now, closed, months: months.slice(-24).reverse(), steps, next: (steps.find(s => s.state === 'open') ?? steps.find(s => s.state === 'wait'))?.id ?? null }
}
