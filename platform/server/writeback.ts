// A customer writes back when the store's answer did not help. The same request goes back to the store, with everything said so far.
import { DAY, Db, dayIn, id, mac, need, obj, opt, s, sha } from './core.ts'
import { throttle } from './auth.ts'
import { QUIET, rests } from './asks.ts'
import type { Env, Row } from './core.ts'

/** An answer and what the customer wrote back to it, three times at most. After that they ask anew. */
const MOST = 6
export const questionId = async (secret: string) => 'dq_' + (await sha(secret)).slice(0, 32)
/** Nobody gave a contact with a question about a perfume, so none goes into its words either. */
export const contactFree = (note: string) => need(!/@|(?:\d[\s-]?){8,}|https?:|www\./i.test(note), 'ASK_CONTACT', 400)
/** What was said before the answer that stands now: an answer, then the customer's words, and so on. */
export const talkOf = (d: Row): string[] => typeof d.talk === 'string' ? JSON.parse(d.talk) : d.talk ?? []
/** There is an answer to write back to, and its words are still kept. */
export const canWrite = (d: Row) => !!d.answer && d.note !== '-' && !(d.topic === 'Customer: return' && d.note.startsWith('withdrawn. ')) && talkOf(d).length < MOST

/** The customer can say that the answer helped. A reaction and a return are finished by the store alone. */
export const canEnd = (d: Row) => !!d.answer && d.state !== 'closed' && ['product', 'order', 'correction', 'other'].some(x => d.topic === 'Customer: ' + x)
/** The key opens a question of its own, or a request of its order or its customer, which `id` names. */
async function find(env: Env, db: Db, i: Row, ip: string, now: number) {
  const hash = await sha(i.secret), own = await questionId(i.secret); await throttle(db, 'again:' + await mac(env, 'ip', ip), 20, 600000, now)
  const d = await db.must('REQUEST', `SELECT d.id,d.entity,d.state,d.rev,d.data,e.market FROM doc d JOIN entity e ON e.id=d.entity WHERE d.id=?1 AND d.kind='care' AND json_extract(d.data,'$.topic') LIKE 'Customer: %' AND (d.id=?2
    OR EXISTS(SELECT 1 FROM orders o WHERE o.lookup_hash=?3 AND o.id=json_extract(d.data,'$.order') AND o.entity=d.entity) OR EXISTS(SELECT 1 FROM customer c WHERE c.token_hash=?3 AND c.state='active' AND c.id=json_extract(d.data,'$.customer') AND c.entity=d.entity))`, i.id ?? own, own, hash); return { ...d, own: d.id === own } as Row
}
export async function helped(env: Env, raw: any, ip: string, now: number) {
  const i = obj({ secret: s(100, 40), id: opt(id) })(raw, ''), db = new Db(env.DB), d = await find(env, db, i, ip, now), j = JSON.parse(d.data)
  if (d.state !== 'closed') { need(canEnd({ ...j, state: d.state }), 'AGAIN'); await db.batch([db.guard('AGAIN', 'EXISTS(SELECT 1 FROM doc WHERE id=? AND rev=? AND state=?)', d.id, d.rev, d.state), ...finish(db, [d.id], 'customer', 'helped', now)]) }
  return { state: 'closed' }
}
/** Closes these requests and keeps in their history how that came about. */
const finish = (db: Db, ids: string[], person: string, note: string, now: number) => [
  db.q("INSERT INTO doc_rev(id,rev,state,data,person,note,at) SELECT id,rev+1,'closed',data,?,?,CAST(? AS INTEGER) FROM doc WHERE id IN (SELECT value FROM json_each(?)) AND state<>'closed'", person, note, now, JSON.stringify(ids)),
  db.q("UPDATE doc SET state='closed',rev=rev+1,updated=CAST(? AS INTEGER) WHERE id IN (SELECT value FROM json_each(?)) AND state<>'closed' AND EXISTS(SELECT 1 FROM doc_rev r WHERE r.id=doc.id AND r.rev=doc.rev+1)", now, JSON.stringify(ids))]
/** A question that was answered and to which nobody came back for a week is finished. The customer can still write back. */
export async function closeQuiet(db: Db, now: number) {
  const rows = await db.all(`SELECT d.id FROM doc d INDEXED BY doc_kind WHERE d.entity IN (SELECT id FROM entity) AND d.kind='care' AND d.state='working' AND d.updated<=? AND ${rests()} LIMIT 20`, now - QUIET * DAY)
  if (rows.length) await db.batch(finish(db, rows.map(r => r.id as string), 'system', 'quiet', now))
}
export async function writeBack(env: Env, raw: any, ip: string, now: number) {
  const i = obj({ secret: s(100, 40), id: opt(id), note: s(500) })(raw, ''), db = new Db(env.DB), d = await find(env, db, i, ip, now)
  const { answer, ...j } = JSON.parse(d.data) as Row; need(canWrite({ ...j, answer }), 'AGAIN'); if (d.own) contactFree(i.note)
  const soon = j.topic === 'Customer: reaction' || (j.topic === 'Customer: return' && /ml\. (sealed|opened)\. reaction(\.|$)/.test(j.note)), data = JSON.stringify({ ...j, talk: [...talkOf(j), answer, i.note], due: dayIn(d.market, now + (soon ? 0 : 2) * DAY) })
  await db.batch([db.guard('AGAIN', 'EXISTS(SELECT 1 FROM doc WHERE id=? AND rev=? AND state=?)', d.id, d.rev, d.state),
    // An order has one open return request at a time.
    ...(j.topic === 'Customer: return' && d.state === 'closed' ? [db.guard('RETURN_ASKED', "NOT EXISTS(SELECT 1 FROM doc WHERE entity=? AND kind='care' AND state<>'closed' AND json_extract(data,'$.topic')='Customer: return' AND json_extract(data,'$.order')=?)", d.entity, j.order)] : []),
    db.q("UPDATE doc SET rev=rev+1,state='open',data=?,updated=? WHERE id=?", data, now, d.id), db.q("INSERT INTO doc_rev(id,rev,state,data,person,note,at) VALUES(?,?,'open',?,'customer','asked again',?)", d.id, d.rev + 1, data, now)])
  return { state: 'open' }
}
