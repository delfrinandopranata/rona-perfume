import { layoutsOf, monthly } from '../layouts.ts'
import { DAY, dayIn, need, newId } from '../core.ts'
import type { Db, Row } from '../core.ts'
import type { Ctx } from '../bus.ts'
/** Whether nothing stands on a product yet. ?1 company, ?2 product. */
export const unusedSku = "NOT EXISTS(SELECT 1 FROM lot WHERE entity=?1 AND sku=?2) AND NOT EXISTS(SELECT 1 FROM order_line WHERE entity=?1 AND sku=?2) AND NOT EXISTS(SELECT 1 FROM po_line WHERE sku=?2) AND NOT EXISTS(SELECT 1 FROM listing WHERE entity=?1 AND sku=?2) AND NOT EXISTS(SELECT 1 FROM recipe WHERE entity=?1 AND (kit=?2 OR component=?2)) AND NOT EXISTS(SELECT 1 FROM doc WHERE entity=?1 AND subject=?2 AND live_rev IS NOT NULL)"
/** A day that has come, in a month that is still open. */
export async function openDay(c: Ctx, day: string) { need(day <= dayIn(c.actor.market, c.now), 'FUTURE_DAY'); need(!(await c.db.one("SELECT 1 FROM period WHERE entity=? AND ym=? AND state='closed'", c.entity, day.slice(0, 7))), 'PERIOD_CLOSED') }
/** Open one review case per reference. Repeats do not pile up. */
export async function openIssue(c: Ctx, topic: string, ref: string) {
  const id = newId('dc')
  c.add("INSERT INTO doc(id,entity,kind,subject,state,rev,live_rev,data,expires,editor,reviewer,updated) SELECT ?1,?2,'issue',?3,'open',1,NULL,?4,NULL,?5,NULL,?6 WHERE NOT EXISTS(SELECT 1 FROM doc WHERE entity=?2 AND kind='issue' AND subject=?3 AND state<>'closed')", id, c.entity, ref, JSON.stringify({ topic, ref, owner: '', outcome: '', due: dayIn(c.actor.market, c.now + 2 * DAY) }), c.actor.person, c.now)
}
/** What the bank has shown of payout paper `s`: money that arrived, less what a bank line took off for a paper below zero. */
export const banked = "(COALESCE((SELECT sum(amount) FROM bank_match WHERE kind='statement' AND target=s.id),0)-COALESCE((SELECT sum(amount) FROM bank_offset WHERE target=s.id),0))"
/** The entries of one bank line: the first, and those that follow after it was opened again (`bank:<id>:2` and on). `id` is an SQL expression. Their sum is what the line stands for now. */
export const bankRefs = (id: string, j = 'j') => `${j}.ref>='bank:'||${id} AND ${j}.ref<'bank:'||${id}||';'`
/** An entry is there once for good, so each later one of the same name gets a number. */
export async function nextRef(c: Ctx, name: string) { const n = (await c.db.one("SELECT count(*) n FROM journal_ref WHERE entity=?1 AND ref>=?2 AND ref<?2||';'", c.entity, name))!.n as number; return n ? `${name}:${n + 1}` : name }
export const bankRef = (c: Ctx, id: string) => nextRef(c, 'bank:' + id)
/** The entry that stands for the answer to difference `v` now: made since payout paper `s` was booked, and not taken back. */
const moved = "journal e WHERE e.entity=?1 AND e.ref>='explain:'||v.id AND e.ref<'explain:'||v.id||';' AND e.reverses IS NULL AND e.at>=COALESCE((SELECT p.at FROM journal p WHERE p.entity=?1 AND p.ref='statement:'||s.id),0) AND NOT EXISTS(SELECT 1 FROM journal r WHERE r.entity=?1 AND r.ref>='explain:'||v.id AND r.ref<'explain:'||v.id||';' AND r.reverses=e.id)"
/** Differences of one current payout paper that somebody has explained, its stated total first. Params: entity, paper, one difference or null */
export const answers = `SELECT a.*,COALESCE((SELECT name FROM staff f WHERE f.person=a.owner AND f.entity=?1 LIMIT 1),'') who,(SELECT l.account FROM journal_line l WHERE l.journal=a.entry AND l.amount=-a.amount LIMIT 1) account FROM (
  SELECT v.id,NULL n,v.amount,v.note,v.owner,v.day,'Declared net differs from its lines' was,NULL entry FROM statement s CROSS JOIN variance v ON v.entity=?1 AND v.kind='statement_net' AND v.ref=s.connection||':'||s.ext AND v.state='explained' AND v.amount=s.declared-s.net WHERE s.id=?2 AND s.entity=?1 AND s.state='current' AND s.declared<>s.net AND (?3 IS NULL OR v.id=?3)
  UNION ALL SELECT v.id,x.n,v.amount,v.note,v.owner,v.day,x.note,(SELECT e.id FROM ${moved} ORDER BY e.at DESC LIMIT 1) FROM statement s CROSS JOIN statement_line x ON x.statement=s.id AND x.state='open' CROSS JOIN variance v ON v.entity=?1 AND v.kind='statement_line' AND v.ref=s.connection||':'||s.ext||':'||x.n AND v.state='explained' AND v.amount=x.amount WHERE s.id=?2 AND s.entity=?1 AND s.state='current' AND (?3 IS NULL OR v.id=?3)) a ORDER BY a.n`
/** The month a difference belongs to. A row written by an earlier version has no day and goes by the moment it was noticed. */
export const varianceMonth = "substr(COALESCE(NULLIF(day,''),strftime('%Y-%m-%d',at/1000,'unixepoch')),1,7)"
export function variance(c: Ctx, kind: string, ref: string, amount: number, note: string, day: string, days = 7) {
  c.add("INSERT INTO variance(id,entity,kind,ref,amount,currency,state,note,due,at,day) VALUES(?,?,?,?,?,?,'open',?,?,?,?) ON CONFLICT(entity,kind,ref) DO UPDATE SET amount=excluded.amount,state='open',note=excluded.note,day=excluded.day", newId('va'), c.entity, kind, ref, amount, c.actor.currency, note, c.now + days * DAY, c.now, day)
}
/** A filing names the right tax office for its market, a real order, and a rejected original when it corrects one. */
export async function filingOk(c: Ctx, d: Row, self?: string) {
  need(layoutsOf(c.actor.market).includes(d.template), 'MARKET'); need(!d.month || /^20\d\d-(0[1-9]|1[0-2])$/.test(d.month), 'INPUT', 400, { field: 'data.month' }); need(!monthly(d.template) || d.month, 'INPUT', 400, { field: 'data.month' })
  if (d.parcel) await c.db.must('PARCEL', 'SELECT 1 FROM trade_parcel WHERE id=? AND entity=?', d.parcel, c.entity)
  if (d.order) await c.db.must('ORDER', 'SELECT 1 FROM orders WHERE id=? AND entity=?', d.order, c.entity)
  if (!d.corrects) return
  const was = await c.db.must('CORRECTS', "SELECT data FROM doc WHERE id=? AND entity=? AND kind='filing' AND state='rejected'", d.corrects, c.entity), old = JSON.parse(was.data)
  need(['order', 'parcel', 'month'].every(k => (old[k] ?? '') === (d[k] ?? '')), 'CORRECTS_OTHER')
  need(!(await c.db.one("SELECT 1 FROM doc WHERE entity=? AND kind='filing' AND json_extract(data,'$.corrects')=? AND id<>?", c.entity, d.corrects, self ?? '')), 'ALREADY_CORRECTED')
}
/** A trade quote names an account of this company that may buy here, its own products and an open place. The account may still be in review until the quote is approved. */
export async function quoteOk(c: Ctx, d: Row, reviewed: boolean) {
  const a = await c.db.must('TRADE_ACCOUNT', `SELECT data FROM doc WHERE id=?1 AND entity=?2 AND kind='trade_account' AND ${reviewed ? "state='approved' AND expires>?3" : "state<>'retired' AND ?3"}`, d.account, c.entity, c.now)
  need(JSON.parse(a.data).territories.includes(c.actor.market), 'TERRITORY'); await c.location(d.location)
  need((await c.db.one("SELECT NOT EXISTS(SELECT 1 FROM json_each(?1) v WHERE NOT EXISTS(SELECT 1 FROM sku k WHERE k.id=v.value AND k.entity=?2 AND k.kind IN ('bottle','partner','vial','kit'))) ok", JSON.stringify((d.lines as string[]).map(l => l.split('|')[0])), c.entity))!.ok, 'SKU', 404)
}
/** Each month's tax file that counts now: a corrected one gives way to its correction. */
export async function filesOf(db: Db, entity: string) {
  const rows = await db.all(`SELECT f.id,f.state,json_extract(f.data,'$.month') ym FROM doc f WHERE f.entity=?1 AND f.kind='filing' AND json_extract(f.data,'$.template') IN ('coretax_retail','myinvois_month')
    AND NOT EXISTS(SELECT 1 FROM doc g WHERE g.entity=?1 AND g.kind='filing' AND json_extract(g.data,'$.corrects')=f.id) ORDER BY f.state='draft',f.updated DESC`, entity), of = new Map<string, Row>()
  for (const f of rows) if (!of.has(f.ym)) of.set(f.ym, f)
  return of
}

/**
 * The spelling of a tax class that is already in use, so capitals and spaces never make a second class that no rule covers. A product takes the word
 * of a rule first. A rule (`own` is its id, or empty) keeps a word that products already have, or they could never get one; the rule being corrected doesn't count. Each class of the products is read once.
 */
export const taxWord = async (c: Ctx, typed: string, own?: string): Promise<string> => {
  const word = typed.trim().replace(/\s+/g, ' ')
  return (await c.db.one(`WITH RECURSIVE k(v) AS (SELECT min(tax_class) FROM sku INDEXED BY sku_tax WHERE entity=?1 UNION ALL SELECT (SELECT min(s.tax_class) FROM sku s INDEXED BY sku_tax WHERE s.entity=?1 AND s.tax_class>k.v) FROM k WHERE k.v IS NOT NULL)
    SELECT v FROM (SELECT json_extract(data,'$.tax_class') v,0 later FROM doc WHERE entity=?1 AND kind='tax' AND state NOT IN ('retired','rejected') AND id<>COALESCE(?3,'') UNION ALL SELECT v,1 FROM k WHERE v IS NOT NULL) WHERE lower(v)=lower(?2) ORDER BY CASE WHEN ?3 IS NULL THEN later ELSE v<>?2 END,v<>?2,later,v LIMIT 1`, c.entity, word, own ?? null))?.v ?? word
}
/** The same for a whole sheet in one read. Of two spellings that are both new, the first one counts for all. */
export const taxWords = async (c: Ctx, typed: string[]): Promise<(typed: string) => string> => {
  const tidy = (v: string) => v.trim().replace(/\s+/g, ' '), used = new Map<string, string[]>()
  const known = await c.db.all(`WITH RECURSIVE k(v) AS (SELECT min(tax_class) FROM sku INDEXED BY sku_tax WHERE entity=?1 UNION ALL SELECT (SELECT min(s.tax_class) FROM sku s INDEXED BY sku_tax WHERE s.entity=?1 AND s.tax_class>k.v) FROM k WHERE k.v IS NOT NULL)
    SELECT v,min(later) later FROM (SELECT json_extract(data,'$.tax_class') v,0 later FROM doc WHERE entity=?1 AND kind='tax' AND state NOT IN ('retired','rejected') UNION ALL SELECT v,1 FROM k WHERE v IS NOT NULL) GROUP BY v ORDER BY later,v`, c.entity)
  const ruled = new Set(known.filter(x => !x.later).map(x => x.v as string)), at = (v: string) => used.get(v.toLowerCase()) ?? []
  for (const v of [...known.map(x => x.v as string), ...typed.map(tidy)]) if (!at(v).length || known.some(x => x.v === v)) used.set(v.toLowerCase(), [...at(v), v])
  return v => { const word = tidy(v), all = at(word), best = all.some(x => ruled.has(x)) ? all.filter(x => ruled.has(x)) : all; return best.includes(word) ? word : best[0] ?? word }
}
