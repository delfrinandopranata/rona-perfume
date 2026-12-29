// Personal data that nobody needs any more goes after the number of days the owner set in `privacy_days`. Without that setting nothing is removed.
import { DAY, newId } from './core.ts'
import type { Db, Row } from './core.ts'

/** What an order holds about a person. The words must match the index `orders_private`, or every order is read. */
const held = "COALESCE(json_extract(gift,'$.address'),json_extract(gift,'$.name'),json_extract(gift,'$.to'),NULLIF(json_extract(gift,'$.recipient'),''),NULLIF(json_extract(gift,'$.message'),'')) IS NOT NULL"
/** Somebody may still need the address or the person: the goods are on their way, or on their way back. */
const busy = (o: string) => `(${o}.state IN ('open','held') OR EXISTS(SELECT 1 FROM rma r WHERE r.order_id=${o}.id AND r.state NOT IN ('closed','refused')) OR EXISTS(SELECT 1 FROM parcel p WHERE p.order_id=${o}.id AND p.state NOT IN ('delivered','cancelled') AND json_extract(p.evidence,'$.lost') IS NULL))`
const STEP = 40
/** Takes the words out of a question and its answer, everywhere they are kept. The number goes up, so a form that was open meanwhile can't put them back. */
export const blankQuestions = (db: Db, ids: string, now: number) => { const blank = "data=json_remove(json_set(data,'$.note','-'),'$.answer')"; return [
  db.q(`UPDATE doc_rev SET ${blank} WHERE id IN (SELECT value FROM json_each(?))`, ids), db.q(`UPDATE doc SET ${blank},state='closed',rev=rev+1,updated=? WHERE id IN (SELECT value FROM json_each(?))`, now, ids)] }
/** One small step for each seller. It runs with every sweep, so many old records leave within days and none of it is large. */
export async function forgetOld(db: Db, now: number) {
  for (const x of await db.all("SELECT s.entity,CAST(s.value AS INTEGER) days,(SELECT value FROM setting m WHERE m.entity=s.entity AND m.key='privacy_seen') seen FROM entity e CROSS JOIN setting s ON s.entity=e.id AND s.key='privacy_days' WHERE CAST(s.value AS INTEGER)>0")) {
    const cut = now - x.days * DAY, [at, last] = x.seen ? JSON.parse(x.seen) as [number, string] : [0, '']
    const orders = await db.all(`SELECT o.id FROM orders o INDEXED BY orders_private WHERE o.entity=? AND o.at<? AND ${held.replaceAll('gift', 'o.gift')} AND NOT ${busy('o')} ORDER BY o.at LIMIT ${STEP}`, x.entity, cut)
    const visits = await db.all(`SELECT b.id FROM booking b INDEXED BY booking_named WHERE b.entity=? AND b.name<>'' AND b.at<? AND (SELECT starts FROM slot WHERE id=b.slot)<? ORDER BY b.at LIMIT ${STEP}`, x.entity, cut, cut)
    // Profiles that have to stay would block the way, so each step goes on behind the one before and starts again at the end.
    const people = await db.all(`SELECT id,at,state FROM customer INDEXED BY customer_recent WHERE entity=? AND at<? AND at>=? AND (at>? OR id>?) ORDER BY at,id LIMIT ${STEP}`, x.entity, cut, at, at, last)
    const roots = people.filter(p => p.state === 'active').map(p => p.id as string), old = roots.length ? await unused(db, x.entity, roots, cut, now) : []
    // Questions of visitors who are nobody's customer. Their keys start with dq_, so no other request is read.
    const asked = await db.all(`SELECT id FROM doc WHERE id>='dq_' AND id<'dq~' AND entity=? AND state='closed' AND updated<? AND json_extract(data,'$.note')<>'-' LIMIT ${STEP}`, x.entity, cut)
    const ids = (rows: Row[]) => JSON.stringify(rows.map(r => r.id)), these = '(SELECT value FROM json_each(?))', next = people.length === STEP ? JSON.stringify([people.at(-1)!.at, people.at(-1)!.id]) : JSON.stringify([0, ''])
    const todo = [
      ...(orders.length ? [db.q(`UPDATE orders SET gift=json_remove(gift,'$.name','$.to','$.recipient','$.message','$.address') WHERE id IN ${these} AND state NOT IN ('open','held')`, ids(orders))] : []),
      ...(visits.length ? [db.q(`UPDATE booking SET name='' WHERE id IN ${these}`, ids(visits))] : []),
      ...(asked.length ? blankQuestions(db, ids(asked), now) : []),
      // The person may have come back a moment ago, so whether the profile is unused is judged again in the same step.
      ...(old.length ? [db.q(`UPDATE customer SET state='erased',name='',contact_enc=NULL,contact_hash=NULL,contact_kind=NULL,token_hash=NULL WHERE entity=?1 AND id IN (${idle})`, x.entity, JSON.stringify(roots), cut, now)] : [])]
    if (todo.length) todo.push(db.q("INSERT INTO audit(id,at,entity,person,op,object,detail) VALUES(?,?,?,'system','customer.forget','privacy_days',?)", newId('a'), now, x.entity, JSON.stringify({ orders: orders.length, visits: visits.length, profiles: old.length, ...(asked.length ? { questions: asked.length } : {}), days: x.days })))
    if (next !== (x.seen ?? '[0,""]')) todo.push(db.q("INSERT INTO setting(entity,key,value) VALUES(?,'privacy_seen',?) ON CONFLICT(entity,key) DO UPDATE SET value=excluded.value", x.entity, next))
    if (todo.length) await db.batch(todo)
  }
}
/** Joined profiles are one person, so they stay or go together. ?1 is the seller, ?2 the kept profiles to look at, ?3 the last day that counts as old, ?4 now. */
const group = "WITH RECURSIVE g(root,id) AS (SELECT value,value FROM json_each(?2) UNION SELECT g.root,x.id FROM g CROSS JOIN customer x ON x.merged_into=g.id)"
const latest = (state: string, of: string) => `EXISTS(SELECT 1 FROM consent q WHERE q.customer=${of} AND q.state='${state}' AND NOT EXISTS(SELECT 1 FROM consent n WHERE n.customer=q.customer AND n.purpose=q.purpose AND n.channel=q.channel AND n.seq>q.seq))`
const idle = `${group} SELECT id FROM g WHERE root NOT IN (SELECT g.root FROM g CROSS JOIN customer k ON k.id=g.id WHERE k.at>=?3
  OR EXISTS(SELECT 1 FROM orders o WHERE o.customer=k.id AND (o.at>=?3 OR ${busy('o')}))
  OR (SELECT COALESCE(sum(delta),0) FROM points WHERE entity=?1 AND customer=k.id)<>0
  OR EXISTS(SELECT 1 FROM benefit b WHERE b.customer=k.id AND b.state='granted' AND b.expires>?4)
  OR EXISTS(SELECT 1 FROM doc d WHERE d.entity=?1 AND d.kind='care' AND json_extract(d.data,'$.customer')=k.id AND d.state<>'closed')
  OR (k.state='active' AND ${latest('granted', 'k.id')})
  OR (k.contact_hash IS NOT NULL AND ${latest('withdrawn', 'k.id')} AND EXISTS(SELECT 1 FROM customer y WHERE y.entity=?1 AND y.contact_hash=k.contact_hash AND y.id<>k.id AND y.state='active' AND ${latest('granted', 'y.id')})))`
/** Nobody bought, was owed or asked anything under these since the last day that counts. A "no" to messages also protects the same contact on another profile, so it stays while that one allows them. */
const unused = (db: Db, entity: string, roots: string[], cut: number, now: number) => db.all(idle, entity, JSON.stringify(roots), cut, now)
