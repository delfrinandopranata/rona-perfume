// What a journal entry is about, by the name people use: the order, the lot, the till, the bank line.
import type { Row } from './core.ts'
import type { Ctx } from './bus.ts'

const by = (cases: Record<string, string>) => `CASE substr(v,1,instr(v,'_')-1) ${Object.entries(cases).map(([k, q]) => `WHEN '${k}' THEN ${q}`).join(' ')} END`
const from = (table: string, column: string) => `(SELECT ${column} FROM ${table} WHERE id=v AND entity=?1)`
const orderId = by({ or: from('orders', 'id'), h: from('hold', 'order_id'), tn: from('tender', 'order_id'), rf: from('refund', 'order_id'), rm: from('rma', 'order_id'), pa: from('parcel', 'order_id') })
const lotId = by({ lt: from('lot', 'id'), ts: from('tester', 'lot'), ct: from('stock_count', 'lot'), tp: from('trade_parcel', 'lot'), tb: from('trade_back', 'lot') })
const till = (shift: string) => `(SELECT n.name||' · '||t.name FROM shift x JOIN till t ON t.id=x.till JOIN location n ON n.id=x.location WHERE x.id=${shift} AND x.entity=?1)`
const other = by({ sh: till('v'), cm: till(from('cash_move', 'shift')), be: from('bank_entry', 'reference'), tf: "(SELECT json_extract(a.data,'$.legal_name') FROM trade_refund x JOIN doc q ON q.id=x.quote JOIN doc a ON a.id=json_extract(q.data,'$.account') WHERE x.id=v AND x.entity=?1)", cs: "(SELECT json_extract(d.data,'$.legal_name') FROM consign_statement x JOIN doc d ON d.id=x.supplier WHERE x.id=v AND x.entity=?1)" })
const sql = `SELECT v,o,l,COALESCE((SELECT number FROM orders WHERE id=o),(SELECT s.name||' · '||x.code FROM lot x JOIN sku k ON k.id=x.sku JOIN scent s ON s.id=k.scent WHERE x.id=l),${other}) about FROM (SELECT v,${orderId} o,${lotId} l FROM (SELECT DISTINCT value v FROM json_each(?2)))`
const subject = (ref: string) => ref.split(':')[1] ?? ''

/** Adds `about`, and the order or lot it leads to, to each entry whose subject is still in the live records. */
export async function withSubjects(c: Ctx, entries: Row[]): Promise<Row[]> {
  const ids = [...new Set(entries.map(e => subject(e.ref)).filter(x => /^[a-z]{1,2}_/.test(x)))]; if (!ids.length) return entries
  const found = new Map((await c.db.all(sql, c.entity, JSON.stringify(ids))).filter(r => r.about).map(r => [r.v, r]))
  return entries.map(e => { const x = found.get(subject(e.ref)); return x ? { ...e, about: x.about, ...(x.o ? { order: x.o } : x.l ? { lot: x.l } : {}) } : e })
}
