// Customers, benefits, services and the audit seal.
import { bool, dayIn, id, int, list, localDay, mac, need, newId, oneOf, opt, plainContact, s, seal, time, sha } from '../core.ts'
import { nextSeal } from '../archive.ts'
import { define } from '../bus.ts'
import type { Ctx, Role } from '../bus.ts'
import type { Row } from '../core.ts'
import { fillable, receives } from '../today.ts'
import { away } from './roster.ts'
import { hoursOf, openOn } from './hours.ts'
import { memberOf, move, post, reward } from '../books.ts'
import { releasedOf } from '../policy.ts'
import { openIssue } from './shared.ts'
import { claimProblem, replyId } from '../kinds.ts'
import { wordless } from '../retention.ts'
import { homeOf, lotOf, unerased } from './supply.ts'

const consentSql = "(SELECT state FROM consent q WHERE q.customer=c.id AND q.purpose=? AND q.channel=? ORDER BY seq DESC LIMIT 1)='granted' AND NOT EXISTS(SELECT 1 FROM suppression x WHERE x.entity=c.entity AND x.contact_hash=c.contact_hash) AND NOT EXISTS(SELECT 1 FROM customer d JOIN consent w ON w.customer=d.id WHERE d.entity=c.entity AND d.contact_hash=c.contact_hash AND d.id<>c.id AND w.purpose=? AND w.channel=? AND w.state='withdrawn' AND w.seq>(SELECT max(seq) FROM consent y WHERE y.customer=c.id AND y.purpose=w.purpose AND y.channel=w.channel))"
const zone = { ID: 'Asia/Jakarta', MY: 'Asia/Kuala_Lumpur' }
/** Reminders are prepared between nine in the morning and eight in the evening, which also suits the hours further east. */
const awake = (tz: string, now: number) => { const h = Number(new Intl.DateTimeFormat('en-GB', { timeZone: tz, hour: '2-digit', hourCycle: 'h23' }).format(now)); return h >= 9 && h < 20 }
/** Whoever is put on a visit has to receive visitors in that store. */
const host = (c: Ctx, i: Row) => c.db.must('OPERATOR', `SELECT 1 FROM staff WHERE id=?1 AND entity=?2 AND ${receives('?1', '?3')}`, i.operator, c.entity, i.location)
/** Whether this store (l) is closed on a day. A store that has not said when it is open is never closed. */
async function shut(c: Ctx, l: Row) { const h = hoursOf(await c.db.all('SELECT day,begins,until FROM open_hours WHERE entity=? AND location=?', c.entity, l.id), localDay(l.tz, c.now)); return (on: string) => !!h && !openOn(h, on) }
/** Someone who works for one store only touches the customers it served. */
async function servedHere(c: Ctx, customer: string, ...roles: Role[]) { const at = c.places(...roles); need(!at || await c.db.one('SELECT 1 FROM orders WHERE customer=? AND location IN (SELECT value FROM json_each(?)) LIMIT 1', customer, JSON.stringify(at)), 'LOCATION', 403) }
/** A refill approval can end or be suspended after its times were opened. */
const fits = (c: Ctx, slot: string) => c.guard('REFILL_NOT_APPROVED', `EXISTS(SELECT 1 FROM slot s WHERE s.id=? AND ${fillable})`, slot)
define({
  'customer.verify': { roles: ['care', 'adviser', 'manager'], input: { id, evidence: s(200) }, async run(c, i) { await c.db.must('CUSTOMER', "SELECT 1 FROM customer WHERE id=? AND entity=? AND state='active'", i.id, c.entity); await servedHere(c, i.id, 'care', 'adviser', 'manager'); c.add('UPDATE customer SET verified=1 WHERE id=?', i.id) } },
  // A typing mistake at checkout. The new contact is sealed like the first one, and is never shown or logged.
  'customer.correct': {
    roles: ['care', 'manager'], input: { id, name: opt(s(80)), contact: opt(s(120)), contact_kind: opt(oneOf('email', 'sms', 'whatsapp')), evidence: s(200) },
    async run(c, i) {
      const u = await c.db.must('CUSTOMER', "SELECT verified,contact_kind,lang FROM customer WHERE id=? AND entity=? AND state='active'", i.id, c.entity); await servedHere(c, i.id, 'care', 'manager')
      need(u.verified, 'NOT_CHECKED'); need(i.name || i.contact, 'INPUT', 400, { field: 'contact' }); need(!i.contact === !i.contact_kind, 'CONTACT', 400)
      c.guard('CUSTOMER', "EXISTS(SELECT 1 FROM customer WHERE id=? AND state='active')", i.id)
      if (i.name) c.add('UPDATE customer SET name=? WHERE id=?', i.name, i.id)
      if (!i.contact) return { id: i.id }
      c.add('UPDATE customer SET contact_hash=?,contact_enc=?,contact_kind=? WHERE id=?', await mac(c.env, 'contact', c.entity + plainContact(i.contact_kind, i.contact)), await seal(c.env, 'contact', i.contact), i.contact_kind, i.id)
      // A permission belongs to one channel, so the ones for the old channel end. The customer can allow the new one on their member page.
      if (u.contact_kind && u.contact_kind !== i.contact_kind) c.add("INSERT INTO consent(entity,customer,purpose,channel,state,policy,lang,at) SELECT ?1,?2,q.purpose,q.channel,'withdrawn','correction',?3,CAST(?4 AS INTEGER) FROM (SELECT purpose,channel,state,max(seq) FROM consent WHERE customer=?2 AND channel=?5 AND purpose IN ('marketing','reminder') GROUP BY purpose,channel) q WHERE q.state='granted'", c.entity, i.id, u.lang, c.now, u.contact_kind)
        .add("UPDATE wear_note SET remind_at=NULL WHERE customer=?1 AND COALESCE((SELECT state FROM consent WHERE customer=?1 AND purpose='reminder' AND channel=?2 ORDER BY seq DESC LIMIT 1),'')<>'granted'", i.id, i.contact_kind)
      return { id: i.id }
    }
  },
  'customer.merge': {
    roles: ['care'], wide: 'asker', dual: () => ['care', 'manager'], input: { from: id, into: id, evidence: s(300) },
    async run(c, i) {
      need(i.from !== i.into, 'SAME', 400); const a = await c.db.must('CUSTOMER', "SELECT * FROM customer WHERE id=? AND entity=? AND state='active'", i.from, c.entity), b = await c.db.must('CUSTOMER', "SELECT * FROM customer WHERE id=? AND entity=? AND state='active'", i.into, c.entity)
      // A shared phone number proves nothing. Both profiles need their own verification first.
      need(a.verified && b.verified, 'NOT_VERIFIED'); c.object = i.into
      // Two merges at the same moment could point two profiles at each other, or hand the same points on twice.
      c.guard('CUSTOMER', "(SELECT count(*) FROM customer WHERE id IN (?,?) AND state='active')=2", i.from, i.into)
      // Receipts and permissions stay on the original profile. Points move as visible entries, also when more was taken back than was left.
      // What is left of each entry keeps the day it was earned, the oldest used first, so points never last longer because two profiles were joined.
      c.add("UPDATE customer SET state='merged',merged_into=?,token_hash=NULL WHERE id=?", i.into, i.from)
      const n = (await c.db.one('SELECT COALESCE(sum(delta),0) n FROM points WHERE entity=? AND customer=?', c.entity, i.from))!.n
      c.guard('STALE', 'COALESCE((SELECT sum(delta) FROM points WHERE entity=? AND customer=?),0)=?', c.entity, i.from, n)
      const ref = 'merge:' + i.from, row = 'INSERT INTO points(entity,customer,delta,kind,ref,at) '
      if (n > 0) c.add(`${row}SELECT ?1,?3,had,'earned',?4||':'||seq,at FROM (SELECT seq,at,min(delta,sum(delta) OVER (ORDER BY at,seq)+(SELECT COALESCE(sum(delta),0) FROM points WHERE entity=?1 AND customer=?2 AND delta<0)) had FROM points WHERE entity=?1 AND customer=?2 AND delta>0) WHERE had>0 ORDER BY at,seq`, c.entity, i.from, i.into, ref)
        .add(`${row}VALUES(?,?,?,'spent',?,?)`, c.entity, i.from, -n, ref, c.now)
      if (n < 0) c.add(`${row}VALUES(?,?,?,'earned',?,?),(?,?,?,'spent',?,?)`, c.entity, i.from, -n, ref, c.now, c.entity, i.into, n, ref, c.now)
      // The page of the old profile is closed now, and it is the only place that shows the customer the code of a credit.
      c.add('UPDATE benefit SET customer=? WHERE customer=? AND entity=?', i.into, i.from, c.entity)
      // Private notes follow only where the kept profile allows them, and a reminder only where it allows reminders on its own channel.
      const may = (p: string, ch: string) => `(SELECT state FROM consent WHERE customer=?2 AND purpose='${p}' AND channel=${ch} ORDER BY seq DESC LIMIT 1)='granted'`
      c.add(`UPDATE OR IGNORE wear_note SET customer=?2,remind_at=CASE WHEN ${may('reminder', '(SELECT contact_kind FROM customer WHERE id=?2)')} THEN remind_at END WHERE customer=?1 AND state='saved' AND ${may('journal', "'none'")}`, i.from, i.into)
    }
  },
  'customer.erase': {
    roles: ['care', 'admin'], wide: true, step: true, input: { id, basis: s(200) },
    async run(c, i) {
      await c.db.must('CUSTOMER', "SELECT 1 FROM customer WHERE id=? AND entity=? AND state<>'erased'", i.id, c.entity)
      // Merged profiles keep their own name and contact, so the request covers every profile of this person.
      const all = await c.db.all("WITH RECURSIVE g(id) AS (SELECT ?1 UNION SELECT CASE WHEN x.id=g.id THEN x.merged_into ELSE x.id END FROM g JOIN customer x ON x.entity=?2 AND (x.merged_into=g.id OR (x.id=g.id AND x.merged_into IS NOT NULL))) SELECT x.id,x.contact_hash,x.lang FROM g JOIN customer x ON x.id=g.id WHERE x.entity=?2 AND x.state<>'erased'", i.id, c.entity), ids = JSON.stringify(all.map(x => x.id)), group = '(SELECT value FROM json_each(?))'
      c.guard('CUSTOMER', `NOT EXISTS(SELECT 1 FROM customer WHERE entity=? AND merged_into IN ${group} AND state<>'erased' AND id NOT IN ${group})`, c.entity, ids, ids)
      for (const x of all) if (x.contact_hash) c.add('INSERT INTO suppression(entity,contact_hash,reason,at) VALUES(?,?,?,?) ON CONFLICT DO NOTHING', c.entity, x.contact_hash, 'erased', c.now)
      // A parcel still to be sent needs its address, so it is sent or cancelled first.
      c.guard('DELIVERY_OPEN', `NOT EXISTS(SELECT 1 FROM orders WHERE customer IN ${group} AND entity=? AND state IN ('open','held') AND fulfil='delivery')`, ids, c.entity)
      c.add(`UPDATE orders SET gift=json_remove(gift,'$.name','$.to','$.recipient','$.message','$.address') WHERE customer IN ${group} AND entity=?`, ids, c.entity)
      c.add(`DELETE FROM order_note WHERE order_id IN (SELECT id FROM orders WHERE customer IN ${group} AND entity=?)`, ids, c.entity)
      c.add(`UPDATE customer SET state='erased',name='',contact_enc=NULL,contact_hash=NULL,contact_kind=NULL,token_hash=NULL WHERE id IN ${group}`, ids)
      c.add(`INSERT INTO consent(entity,customer,purpose,channel,state,policy,lang,at) SELECT ?,n.customer,n.purpose,n.channel,'withdrawn','erasure',x.lang,? FROM (SELECT DISTINCT customer,purpose,channel FROM consent WHERE customer IN ${group} AND purpose IN ('marketing','reminder','journal','attribution')) n JOIN customer x ON x.id=n.customer`, c.entity, c.now, ids)
      c.add(`UPDATE wear_note SET state='removed',note='',remind_at=NULL WHERE customer IN ${group}`, ids)
      // Nobody can use these points any more, so they stop counting as owed.
      c.add(`INSERT INTO points(entity,customer,delta,kind,ref,at) SELECT entity,customer,-sum(delta),'expired','erase:'||customer,CAST(? AS INTEGER) FROM points WHERE entity=? AND customer IN ${group} GROUP BY entity,customer HAVING sum(delta)<>0`, c.now, c.entity, ids)
      const mine = `SELECT d.id FROM doc d WHERE d.entity=? AND d.kind='review' AND json_extract(d.data,'$.order') IN (SELECT id FROM orders WHERE customer IN ${group})`
      // The answer to a review can repeat its words, so it goes too.
      const told = `SELECT 'ra_'||id FROM (${mine})`
      c.add(`UPDATE doc_rev SET data=json_set(data,'$.text','') WHERE id IN (${told})`, c.entity, ids).add(`UPDATE doc SET state='retired',live_rev=NULL,data=json_set(data,'$.text',''),updated=? WHERE id IN (${told})`, c.now, c.entity, ids)
      c.add(`UPDATE doc_rev SET data=json_set(data,'$.text','') WHERE id IN (${mine})`, c.entity, ids).add(`UPDATE doc SET state='retired',live_rev=NULL,data=json_set(data,'$.text',''),updated=? WHERE id IN (${mine})`, c.now, c.entity, ids)
      // What was written in a care request or on a personal label can name the person, so the words go and the record stays.
      // The number goes up, so a form that was open meanwhile can't put the words back.
      const about = `SELECT d.id FROM doc d WHERE d.entity=? AND d.kind IN ('care','personal') AND (json_extract(d.data,'$.customer') IN ${group} OR json_extract(d.data,'$.order') IN (SELECT id FROM orders WHERE customer IN ${group}))`
      // The erasure request is done, and a question that names no order has neither its words nor a contact left. A reaction stays for safety, and goods may still come back.
      const over = "kind='care' AND state<>'closed' AND (json_extract(data,'$.topic')='Erasure request' OR (COALESCE(json_extract(data,'$.order'),'')='' AND json_extract(data,'$.topic')<>'Customer: reaction'))"
      c.add(`UPDATE doc_rev SET ${wordless} WHERE id IN (${about})`, c.entity, ids, ids).add(`UPDATE doc SET ${wordless},live_rev=CASE WHEN live_rev=rev THEN rev+1 ELSE live_rev END,rev=rev+1,updated=?,state=CASE WHEN ${over} THEN 'closed' ELSE state END WHERE id IN (${about})`, c.now, c.entity, ids, ids)
        .add(`INSERT INTO doc_rev(id,rev,state,data,person,note,at) SELECT id,rev,state,data,?,'erased',CAST(? AS INTEGER) FROM doc WHERE id IN (${about})`, c.actor.person, c.now, c.entity, ids, ids)
      return { kept: 'Receipts and tax records stay under financial retention' }
    }
  },
  // No sender is connected, so the answer waits in the shop, where only the holder of the key reads it.
  'care.answer': {
    roles: ['care', 'manager', 'adviser'], input: { id, answer: s(1000), close: opt(bool, false) }, quiet: ['answer'],
    async run(c, i) {
      const d = await c.db.must('DOC', "SELECT * FROM doc WHERE id=? AND entity=? AND kind='care'", i.id, c.entity), j = JSON.parse(d.data); c.at(j.location, 'care', 'manager', 'adviser'); need(d.state !== 'closed', 'CLOSED'); need(j.topic.startsWith('Customer: '), 'NOT_ASKED'); need(!claimProblem(i.answer), 'CLAIM_REFUSED')
      c.guard('STALE', 'EXISTS(SELECT 1 FROM doc WHERE id=? AND rev=? AND state=?)', d.id, d.rev, d.state)
      const to = i.close ? 'closed' : d.state === 'open' ? 'working' : d.state, body = JSON.stringify({ ...j, answer: i.answer })
      c.add('UPDATE doc SET rev=rev+1,state=?,data=?,updated=? WHERE id=?', to, body, c.now, d.id).add('INSERT INTO doc_rev(id,rev,state,data,person,note,at) VALUES(?,?,?,?,?,?,?)', d.id, d.rev + 1, to, body, c.actor.person, 'answered', c.now)
      return { id: d.id, rev: d.rev + 1, state: to }
    }
  },
  // Every visitor of the shop can read it, so it waits for a second person, also when only a word changed.
  'review.answer': {
    roles: ['care', 'marketing', 'manager'], input: { id, rev: int(), answer: s(600) }, quiet: ['answer'],
    async run(c, i) {
      const d = await c.db.must('DOC', "SELECT rev,state,subject FROM doc WHERE id=? AND entity=? AND kind='review'", i.id, c.entity); need(d.rev === i.rev, 'STALE'); need(d.state === 'approved', 'NOT_SHOWN'); need(!claimProblem(i.answer), 'CLAIM_REFUSED')
      c.guard('STALE', "EXISTS(SELECT 1 FROM doc WHERE id=? AND rev=? AND state='approved')", i.id, d.rev)
      const a = replyId(i.id), was = await c.db.one('SELECT rev,state FROM doc WHERE id=?', a), rev = (was?.rev ?? 0) + 1, body = JSON.stringify({ review: i.id, text: i.answer }); c.object = a; c.revision = rev
      if (was) c.guard('STALE', 'EXISTS(SELECT 1 FROM doc WHERE id=? AND rev=? AND state=?)', a, was.rev, was.state).add("UPDATE doc SET rev=?,state='review',live_rev=NULL,data=?,editor=?,reviewer=NULL,updated=? WHERE id=?", rev, body, c.actor.person, c.now, a)
      else c.add("INSERT INTO doc(id,entity,kind,subject,state,rev,live_rev,data,expires,editor,reviewer,updated) VALUES(?,?,'reply',?,'review',1,NULL,?,NULL,?,NULL,?)", a, c.entity, d.subject, body, c.actor.person, c.now)
      c.add("INSERT INTO doc_rev(id,rev,state,data,person,note,at) VALUES(?,?,'review',?,?,?,?)", a, rev, body, c.actor.person, was ? 'edited' : 'created', c.now)
      return { id: a, rev, state: 'review' }
    }
  },
  // Whoever judges a reaction needs what happened and the lot, not who it happened to, so neither the name nor the request itself goes along.
  'care.escalate': {
    roles: ['care', 'manager', 'adviser'], input: { id, health: s(1000), lot: opt(s(80), 'unknown') },
    async run(c, i) {
      const d = await c.db.must('DOC', "SELECT * FROM doc WHERE id=? AND entity=? AND kind='care'", i.id, c.entity); c.at(JSON.parse(d.data).location, 'care', 'manager', 'adviser'); need(d.state !== 'closed', 'CLOSED')
      const fresh = "NOT EXISTS(SELECT 1 FROM doc WHERE entity=? AND kind='adverse' AND subject=?)"; need((await c.db.one(`SELECT ${fresh} ok`, c.entity, d.id))!.ok, 'ALREADY_REPORTED'); c.guard('ALREADY_REPORTED', fresh, c.entity, d.id)
      c.guard('STALE', 'EXISTS(SELECT 1 FROM doc WHERE id=? AND rev=? AND state=?)', d.id, d.rev, d.state)
      const a = newId('dc'), body = JSON.stringify({ lot: i.lot, health: i.health, reviewer: '', channel: JSON.parse(d.data).topic.startsWith('Customer: ') ? 'web' : 'care', due: dayIn(c.actor.market, c.now), outcome: '' })
      c.add("INSERT INTO doc(id,entity,kind,subject,state,rev,live_rev,data,expires,editor,reviewer,updated) VALUES(?,?,'adverse',?,'open',1,NULL,?,NULL,?,NULL,?)", a, c.entity, d.id, body, c.actor.person, c.now)
      c.add("INSERT INTO doc_rev(id,rev,state,data,person,note,at) VALUES(?,1,'open',?,?,'created',?)", a, body, c.actor.person, c.now)
      const to = d.state === 'open' ? 'working' : d.state
      c.add('UPDATE doc SET state=?,updated=? WHERE id=?', to, c.now, d.id).add('INSERT INTO doc_rev(id,rev,state,data,person,note,at) VALUES(?,?,?,?,?,?,?)', d.id, d.rev, to, d.data, c.actor.person, 'reported to safety', c.now)
      return { id: d.id, state: to }
    }
  },
  // The customer changed their mind. Taking a right back for someone needs to be that someone, so the identity check comes first.
  'care.withdraw': {
    roles: ['care', 'manager'], input: { id, evidence: s(200) },
    async run(c, i) {
      const d = await c.db.must('DOC', "SELECT * FROM doc WHERE id=? AND entity=? AND kind='care'", i.id, c.entity), j = JSON.parse(d.data); c.at(j.location, 'care', 'manager'); need(d.state !== 'closed', 'CLOSED'); need(await unerased(c, j), 'NOT_ERASURE')
      need((await c.db.one('SELECT verified FROM customer WHERE id=? AND entity=?', j.customer, c.entity))!.verified, 'NOT_CHECKED')
      c.guard('STALE', 'EXISTS(SELECT 1 FROM doc WHERE id=? AND rev=? AND state=?)', d.id, d.rev, d.state)
      c.add("UPDATE doc SET state='closed',updated=? WHERE id=?", c.now, d.id).add("INSERT INTO doc_rev(id,rev,state,data,person,note,at) VALUES(?,?,'closed',?,?,?,?)", d.id, d.rev, d.data, c.actor.person, i.evidence, c.now)
      return { id: d.id, state: 'closed' }
    }
  },
  'campaign.prepare': {
    roles: ['marketing'], step: true, input: { id },
    // Prepares an audience only. No sender is connected, so nothing leaves the system.
    async run(c, i) {
      const d = await c.db.must('CAMPAIGN', "SELECT * FROM doc WHERE id=? AND entity=? AND kind='campaign' AND state='approved' AND expires>?", i.id, c.entity, c.now), j = JSON.parse(d.data)
      need(j.starts <= localDay(zone[c.actor.market], c.now), 'CAMPAIGN_NOT_STARTED')
      need(!(await c.db.one("SELECT 1 FROM held_scope WHERE entity=? AND scope='capability' AND target='messaging'", c.entity)), 'MESSAGING_HELD')
      // Nobody is told about an offer that the shop would not give them.
      need(!j.promotion || await c.db.one("SELECT 1 FROM doc WHERE id=? AND entity=? AND state='approved' AND expires>? AND json_extract(data,'$.starts')<=?", j.promotion, c.entity, c.now, localDay(zone[c.actor.market], c.now)), 'PROMOTION_OFF')
      const rows = await c.db.all(`SELECT c.id FROM customer c WHERE c.entity=? AND c.state='active' AND c.contact_kind=? AND ${consentSql} ORDER BY c.id LIMIT 2001`, c.entity, j.channel, j.purpose, j.channel, j.purpose, j.channel), more = rows.length > 2000; let hold = 0
      const send: string[] = []; for (const r of rows.slice(0, 2000)) { const h = parseInt((await sha(d.id + r.id)).slice(0, 6), 16) % 10000; if (h < j.holdout_bp) hold++; else send.push(r.id) }
      return { audience: send.length, holdout: hold, sent: 0, ...(more ? { more } : {}) }
    }
  },
  'reminder.prepare': {
    roles: ['marketing', 'care'], input: { channel: oneOf('email', 'sms', 'whatsapp') },
    async run(c, i) {
      need(awake(zone[c.actor.market], c.now), 'QUIET_HOURS')
      // Counted for each scent, so a list of any length takes two reads.
      const due = await c.db.all(`SELECT w.scent,count(*) n FROM wear_note w JOIN customer c ON c.id=w.customer WHERE w.entity=? AND w.state='saved' AND w.remind_at<=? AND c.state='active' AND c.contact_kind=? AND ${consentSql} GROUP BY w.scent`, c.entity, c.now, i.channel, 'reminder', i.channel, 'reminder', i.channel)
      const skus = due.length ? await c.db.all("SELECT k.id,k.scent FROM json_each(?2) v CROSS JOIN sku k ON k.scent=v.value AND k.entity=?1 WHERE k.kind IN ('bottle','partner') AND k.state='active' AND EXISTS(SELECT 1 FROM free_stock f WHERE f.entity=?1 AND f.sku=k.id AND f.qty>0)", c.entity, JSON.stringify(due.map(r => r.scent))) : []
      const may = skus.length ? await releasedOf(c.db, skus.map(k => k.id), c.entity, 'web', c.actor.market, c.now) : new Set<string>(), good = new Set(skus.filter(k => may.has(k.id)).map(k => k.scent)), ready = due.filter(r => good.has(r.scent)).reduce((a, r) => a + r.n, 0)
      return { ready, skipped: due.reduce((a, r) => a + r.n, 0) - ready, sent: 0 }
    }
  },
  'points.redeem': {
    roles: ['cashier', 'adviser', 'manager', 'care'], input: { customer: id },
    async run(c, i) {
      const g = Object.fromEntries((await c.db.all("SELECT key,value FROM setting WHERE entity=? AND key IN ('reward_points','reward_value')", c.entity)).map(x => [x.key, Number(x.value)])); need(g.reward_points > 0 && g.reward_value > 0, 'REWARD_NOT_SET'); await c.db.must('CUSTOMER', "SELECT 1 FROM customer WHERE id=? AND entity=? AND state='active'", i.customer, c.entity)
      c.object = i.customer; const b = await reward(c.env, { id: c.entity, currency: c.actor.currency }, i.customer, { points: g.reward_points, value: g.reward_value }, c.now)
      for (const row of b.rows) c.add(...row); c.guard(...b.enough); return { id: b.id, value: g.reward_value }
    }
  },
  /** A credit made by mistake turns back into its points, while nobody has used it. */
  'points.restore': {
    roles: ['cashier', 'adviser', 'manager', 'care'], input: { id, reason: s() },
    async run(c, i) {
      const b = await c.db.must('REWARD_OVER', "SELECT b.id,b.customer,-p.delta n FROM benefit b JOIN points p ON p.kind='spent' AND p.ref=b.id WHERE b.id=? AND b.entity=? AND b.kind='reward' AND b.state='granted' AND b.expires>?", i.id, c.entity, c.now), to = await memberOf(c, b.customer)
      need(to, 'CUSTOMER', 404); c.object = to!; c.guard('REWARD_OVER', "EXISTS(SELECT 1 FROM benefit WHERE id=? AND state='granted')", b.id)
      c.add("UPDATE benefit SET state='void' WHERE id=?", b.id).add("INSERT INTO benefit_event(benefit,kind,order_id,at) VALUES(?,'void',NULL,?)", b.id, c.now)
      c.add("INSERT INTO points(entity,customer,delta,kind,ref,at) VALUES(?,?,?,'spent',?,?)", c.entity, to, b.n, 'undo:' + b.id, c.now); return { points: b.n }
    }
  },

  /** With `id` it corrects a time. Guests who booked keep their hour and service, so only who, languages and places can change then. */
  'slot.save': {
    roles: ['manager', 'adviser'], place: i => i.location, input: { id: opt(id), location: id, service: oneOf('consultation', 'refill'), starts: time, langs: s(20), operator: id, capacity: int(1, 50) },
    async run(c, i) {
      const l = await c.location(i.location); need(i.starts > c.now, 'PAST', 400); await host(c, i); const on = localDay(l.tz, i.starts), closed = (await shut(c, l))(on); c.guard('OPERATOR_OFF', `NOT ${away('?1', '?2')}`, i.operator, on); need(i.id || !closed, 'STORE_SHUT')
      if (i.service === 'refill') need(await c.db.one("SELECT 1 FROM doc WHERE entity=? AND kind='refill' AND state='approved' AND expires>? AND json_extract(data,'$.location')=? AND json_extract(data,'$.market')=?", c.entity, i.starts, i.location, c.actor.market), 'REFILL_NOT_APPROVED')
      c.guard('SLOT_TWICE', "NOT EXISTS(SELECT 1 FROM slot WHERE entity=? AND operator=? AND starts=? AND state='open' AND id<>?)", c.entity, i.operator, i.starts, i.id ?? '')
      if (i.id) {
        const was = await c.db.must('SLOT', "SELECT * FROM slot WHERE id=? AND entity=? AND location=? AND state='open' AND starts>?", i.id, c.entity, i.location, c.now); need(!closed || was.starts === i.starts, 'STORE_SHUT'); c.detail = { was: { service: was.service, starts: was.starts, langs: was.langs, operator: was.operator, capacity: was.capacity } }
        c.guard('SLOT_BOOKED', "EXISTS(SELECT 1 FROM slot WHERE id=?1 AND state='open' AND booked<=?2 AND (booked=0 OR (starts=?3 AND service=?4)))", i.id, i.capacity, i.starts, i.service)
        c.add('UPDATE slot SET service=?,starts=?,langs=?,operator=?,capacity=? WHERE id=?', i.service, i.starts, i.langs, i.operator, i.capacity, i.id); return { id: i.id }
      }
      const x = newId('sl'); c.add('INSERT INTO slot(id,entity,location,service,starts,langs,operator,capacity) VALUES(?,?,?,?,?,?,?,?)', x, c.entity, i.location, i.service, i.starts, i.langs, i.operator, i.capacity); return { id: x }
    }
  },
  /** The hours of several days together. An hour in which that person already receives someone or has the day off, or on which the store is closed, is left out, so sending the same week twice adds nothing. */
  'slot.load': {
    roles: ['manager', 'adviser'], place: i => i.location, input: { location: id, service: oneOf('consultation', 'refill'), starts: list(time, 200, 1), minutes: int(15, 480), langs: s(20), operator: id, capacity: int(1, 50) },
    async run(c, i) {
      const starts = [...new Set(i.starts as number[])].sort((a, b) => a - b), l = await c.location(i.location); need(starts[0] > c.now, 'PAST', 400); need(starts.every((x, n) => !n || x - starts[n - 1] >= i.minutes * 60000), 'INPUT', 400, { field: 'starts' })
      await host(c, i)
      if (i.service === 'refill') need(await c.db.one("SELECT 1 FROM doc WHERE entity=? AND kind='refill' AND state='approved' AND expires>? AND json_extract(data,'$.location')=? AND json_extract(data,'$.market')=?", c.entity, starts.at(-1), i.location, c.actor.market), 'REFILL_NOT_APPROVED')
      const taken = (await c.db.all("SELECT starts FROM slot WHERE entity=? AND operator=? AND state='open' AND starts>? AND starts<?", c.entity, i.operator, starts[0] - i.minutes * 60000, starts.at(-1)! + i.minutes * 60000)).map(x => x.starts as number), off = await c.db.all("SELECT first,last FROM day_off INDEXED BY day_off_staff WHERE staff=? AND last>=? AND state='approved'", i.operator, localDay(l.tz, starts[0])), closed = await shut(c, l), free = starts.filter(x => { const on = localDay(l.tz, x); return !taken.some(y => Math.abs(x - y) < i.minutes * 60000) && !off.some(o => o.first <= on && o.last >= on) && !closed(on) })
      c.object = i.location; c.detail = { rows: free.length }
      if (free.length) c.guard('STALE', "NOT EXISTS(SELECT 1 FROM json_each(?3) v JOIN slot s ON s.entity=?1 AND s.operator=?2 AND s.state='open' AND abs(s.starts-v.value)<?4)", c.entity, i.operator, JSON.stringify(free), i.minutes * 60000).add("INSERT INTO slot(id,entity,location,service,starts,langs,operator,capacity) SELECT value->>'id',?1,?2,?3,value->>'at',?4,?5,CAST(?6 AS INTEGER) FROM json_each(?7)", c.entity, i.location, i.service, i.langs, i.operator, i.capacity, JSON.stringify(free.map(at => ({ id: newId('sl'), at }))))
      return { set: free.length, left: starts.length - free.length }
    }
  },
  /** Withdraws a time, for example when the adviser is ill. Every guest's booking is cancelled with it. */
  'slot.drop': {
    roles: ['manager', 'adviser'], input: { id, booked: int(0, 50), reason: s() },
    async run(c, i) {
      const x = await c.db.must('SLOT', "SELECT location FROM slot WHERE id=? AND entity=? AND state='open' AND starts>?", i.id, c.entity, c.now - 3600000); c.at(x.location, 'manager', 'adviser')
      // `booked` is the number staff saw, so a guest who books meanwhile is never cancelled unseen.
      c.guard('SLOT_MOVED', "EXISTS(SELECT 1 FROM slot WHERE id=? AND state='open' AND booked=?)", i.id, i.booked)
      c.guard('SLOT_ARRIVED', "NOT EXISTS(SELECT 1 FROM booking WHERE slot=? AND state='attended')", i.id)
      c.add("UPDATE booking SET state='cancelled' WHERE slot=? AND state='confirmed'", i.id); c.add("UPDATE slot SET state='withdrawn' WHERE id=?", i.id); return { id: i.id, cancelled: i.booked }
    }
  },
  /** For a visitor who calls or walks in. A slot that has just begun can still be filled. */
  'booking.make': {
    roles: ['adviser', 'manager', 'care'], input: { slot: id, name: s(80), party: opt(int(1, 4), 1) },
    async run(c, i) {
      const x = await c.db.must('SLOT', "SELECT location FROM slot WHERE id=? AND entity=? AND state='open' AND starts>?", i.slot, c.entity, c.now - 3600000), b = newId('bo'); fits(c, i.slot); c.at(x.location, 'adviser', 'manager', 'care')
      c.guard('SLOT_FULL', "EXISTS(SELECT 1 FROM slot WHERE id=? AND state='open' AND booked+?<=capacity)", i.slot, i.party)
      // Nobody holds a link to this booking, so its secret is drawn and forgotten. The store changes it.
      c.add("INSERT INTO booking(id,entity,slot,token_hash,name,state,at,party) VALUES(?,?,?,?,?,'confirmed',?,CAST(? AS INTEGER))", b, c.entity, i.slot, await sha(newId('bk') + newId('bk')), await seal(c.env, 'contact', i.name.trim()), c.now, i.party); c.object = b; return { id: b }
    }
  },
  /** `undo` takes back an arrival recorded by mistake. */
  'booking.attend': {
    roles: ['adviser', 'manager'], input: { id, undo: opt(bool, false) },
    async run(c, i) {
      const from = i.undo ? 'attended' : 'confirmed', b = await c.db.must('BOOKING', 'SELECT s.location FROM booking b JOIN slot s ON s.id=b.slot WHERE b.id=? AND b.entity=? AND b.state=?', i.id, c.entity, from); c.at(b.location, 'adviser', 'manager')
      c.guard('BOOKING', 'EXISTS(SELECT 1 FROM booking WHERE id=? AND state=?)', i.id, from); c.add('UPDATE booking SET state=? WHERE id=?', i.undo ? 'confirmed' : 'attended', i.id)
    }
  },
  /** What the guest smelled during the visit, so they find it again with their key. An empty list takes the note back. */
  'booking.tried': {
    roles: ['adviser', 'manager'], input: { id, scents: list(id, 8) },
    async run(c, i) {
      const b = await c.db.must('BOOKING', "SELECT s.location,b.tried FROM booking b JOIN slot s ON s.id=b.slot WHERE b.id=? AND b.entity=? AND b.state='attended'", i.id, c.entity), scents = [...new Set(i.scents as string[])]; c.at(b.location, 'adviser', 'manager'); c.detail = { was: { scents: JSON.parse(b.tried) } }
      need((await c.db.one('SELECT count(*) n FROM scent WHERE entity=? AND id IN (SELECT value FROM json_each(?))', c.entity, JSON.stringify(scents)))!.n === scents.length, 'SCENT', 404)
      c.guard('BOOKING', "EXISTS(SELECT 1 FROM booking WHERE id=? AND state='attended')", i.id).add('UPDATE booking SET tried=? WHERE id=?', JSON.stringify(scents), i.id)
    }
  },
  /** Whether the visit ended in a purchase. It names no receipt, so nobody can read what a guest bought. Without an answer the note is taken back. */
  'booking.bought': {
    roles: ['adviser', 'manager'], input: { id, bought: opt(bool) },
    async run(c, i) {
      const b = await c.db.must('BOOKING', "SELECT s.location,b.bought FROM booking b JOIN slot s ON s.id=b.slot WHERE b.id=? AND b.entity=? AND b.state='attended'", i.id, c.entity); c.at(b.location, 'adviser', 'manager'); c.detail = { was: { bought: b.bought === null ? null : !!b.bought } }
      c.guard('BOOKING', "EXISTS(SELECT 1 FROM booking WHERE id=? AND state='attended')", i.id).add('UPDATE booking SET bought=CAST(? AS INTEGER) WHERE id=?', i.bought === undefined ? null : i.bought ? 1 : 0, i.id)
    }
  },
  /** For a guest who stayed away once the visit has begun. The place is free again. `undo` takes it back while the place is still free. */
  'booking.missed': {
    roles: ['adviser', 'manager'], input: { id, undo: opt(bool, false) },
    async run(c, i) {
      const from = i.undo ? "state='cancelled' AND missed=1" : "state='confirmed'", b = await c.db.must('BOOKING', `SELECT b.slot,b.party,s.location FROM booking b JOIN slot s ON s.id=b.slot WHERE b.id=? AND b.entity=? AND b.${from} AND s.starts<=?`, i.id, c.entity, c.now); c.at(b.location, 'adviser', 'manager')
      c.guard('BOOKING', `EXISTS(SELECT 1 FROM booking WHERE id=? AND ${from})`, i.id)
      if (i.undo) c.guard('SLOT_FULL', "EXISTS(SELECT 1 FROM slot WHERE id=? AND state='open' AND booked+?<=capacity)", b.slot, b.party).add('UPDATE slot SET booked=booked+CAST(? AS INTEGER) WHERE id=?', b.party, b.slot)
      c.add('UPDATE booking SET state=?,missed=? WHERE id=?', i.undo ? 'confirmed' : 'cancelled', i.undo ? 0 : 1, i.id)
    }
  },
  /** For a guest who can only come at another time, or whose adviser is ill. The booking and the guest's own key stay. */
  'booking.move': {
    roles: ['adviser', 'manager', 'care'], input: { id, slot: id },
    async run(c, i) {
      const b = await c.db.must('BOOKING', "SELECT b.slot,b.party,s.location,s.service FROM booking b JOIN slot s ON s.id=b.slot WHERE b.id=? AND b.entity=? AND b.state='confirmed'", i.id, c.entity); c.at(b.location, 'adviser', 'manager', 'care'); need(b.slot !== i.slot, 'BOOKING_SAME')
      const x = await c.db.must('SLOT', "SELECT location FROM slot WHERE id=? AND entity=? AND service=? AND state='open' AND starts>?", i.slot, c.entity, b.service, c.now - 3600000); c.at(x.location, 'adviser', 'manager', 'care'); fits(c, i.slot); c.detail = { was: { slot: b.slot } }
      c.guard('BOOKING', "EXISTS(SELECT 1 FROM booking WHERE id=? AND slot=? AND party=CAST(? AS INTEGER) AND state='confirmed')", i.id, b.slot, b.party).guard('SLOT_FULL', "EXISTS(SELECT 1 FROM slot WHERE id=? AND state='open' AND booked+?<=capacity)", i.slot, b.party)
      c.add('UPDATE booking SET slot=? WHERE id=?', i.slot, i.id).add('UPDATE slot SET booked=booked-CAST(? AS INTEGER) WHERE id=?', b.party, b.slot).add('UPDATE slot SET booked=booked+CAST(? AS INTEGER) WHERE id=?', b.party, i.slot); return { id: i.id }
    }
  },
  /** For a guest who brings more or fewer people than were booked. More people need free places at the same time. */
  'booking.party': {
    roles: ['adviser', 'manager', 'care'], input: { id, party: int(1, 4) },
    async run(c, i) {
      const b = await c.db.must('BOOKING', "SELECT b.slot,b.party,s.location FROM booking b JOIN slot s ON s.id=b.slot WHERE b.id=? AND b.entity=? AND b.state='confirmed'", i.id, c.entity), more = i.party - b.party; c.at(b.location, 'adviser', 'manager', 'care'); need(more, 'PARTY_SAME'); c.detail = { was: { party: b.party } }
      c.guard('BOOKING', "EXISTS(SELECT 1 FROM booking WHERE id=? AND slot=? AND party=CAST(? AS INTEGER) AND state='confirmed')", i.id, b.slot, b.party); if (more > 0) c.guard('PARTY_ROOM', "EXISTS(SELECT 1 FROM slot WHERE id=? AND state='open' AND booked+?<=capacity)", b.slot, more)
      c.add('UPDATE booking SET party=CAST(? AS INTEGER) WHERE id=?', i.party, i.id).add('UPDATE slot SET booked=booked+CAST(? AS INTEGER) WHERE id=?', more, b.slot); return { id: i.id }
    }
  },
  /** For a guest who calls or writes to the store. The place is free again at once. */
  'booking.cancel': { roles: ['adviser', 'manager', 'care'], input: { id, reason: s() }, async run(c, i) { const b = await c.db.must('BOOKING', "SELECT s.location FROM booking b JOIN slot s ON s.id=b.slot WHERE b.id=? AND b.entity=? AND b.state='confirmed'", i.id, c.entity); c.at(b.location, 'adviser', 'manager', 'care'); c.guard('BOOKING', "EXISTS(SELECT 1 FROM booking WHERE id=? AND state='confirmed')", i.id); c.add("UPDATE booking SET state='cancelled' WHERE id=?", i.id) } },
  /** Prints an approved label again. The text cannot change here, so the approval still holds. */
  'label.reprint': {
    roles: ['adviser', 'manager'], place: async (i, c) => { const d = await c.db.one("SELECT data FROM doc WHERE id=? AND entity=? AND kind='personal'", i.id, c.entity); return d ? homeOf(c, 'personal', JSON.parse(d.data)) : undefined }, input: { id, rev: int(), wasted: int(0, 10), reason: s() },
    async run(c, i) {
      const d = await c.db.must('DOC', "SELECT * FROM doc WHERE id=? AND entity=? AND kind='personal' AND state='printed'", i.id, c.entity); need(d.rev === i.rev, 'STALE'); const x = JSON.parse(d.data), data = JSON.stringify({ ...x, reprints: x.reprints + 1, waste: x.waste + i.wasted }); need(x.reprints < 50 && x.waste + i.wasted <= 50, 'QUANTITY')
      c.revision = d.rev + 1; c.guard('STALE', 'EXISTS(SELECT 1 FROM doc WHERE id=? AND rev=?)', d.id, d.rev); c.add('UPDATE doc SET rev=rev+1,live_rev=rev+1,data=?,updated=? WHERE id=?', data, c.now, d.id)
      c.add('INSERT INTO doc_rev(id,rev,state,data,person,note,at) VALUES(?,?,?,?,?,?,?)', d.id, d.rev + 1, 'printed', data, c.actor.person, i.reason, c.now); return { id: d.id, rev: d.rev + 1 }
    }
  },
  'refill.finish': {
    roles: ['adviser', 'manager'], input: { job: id, rev: int(), location: id, pass: bool, reason: s() }, place: i => i.location,
    async run(c, i) {
      const d = await c.db.must('DOC', "SELECT * FROM doc WHERE id=? AND entity=? AND kind='refill_job' AND state IN ('open','working')", i.job, c.entity); need(d.rev === i.rev, 'STALE'); const j = JSON.parse(d.data); need(!j.location || j.location === i.location, 'REFILL_STORE'); const k = await c.db.must('SKU', "SELECT * FROM sku WHERE id=? AND entity=? AND kind='bottle'", j.sku, c.entity)
      need(await c.db.one("SELECT 1 FROM doc WHERE entity=? AND kind='refill' AND subject=? AND state='approved' AND expires>? AND json_extract(data,'$.location')=? AND json_extract(data,'$.market')=?", c.entity, k.id, c.now, i.location, c.actor.market), 'REFILL_NOT_APPROVED')
      need(j.bottle_brand === 'own' && j.condition === 'good' && j.owner_confirmed && j.bottle_ml * 1000 === k.volume_ul, 'BOTTLE_NOT_ELIGIBLE', 409, { offer: k.id })
      const l = await lotOf(c, j.source_lot), sk = await c.db.must('SKU', 'SELECT * FROM sku WHERE id=?', l.sku); need(sk.kind === 'refill' && sk.scent === k.scent, 'SOURCE_MISMATCH'); need(l.state === 'released', 'LOT_HELD'); need(!l.expiry || l.expiry > c.now, 'LIFE_DATE'); need(i.pass && j.inspection === 'pass', 'INSPECTION')
      const used = Math.ceil((j.measured_ul + j.loss_ul) / 1000), off = Math.abs(j.measured_ul - k.volume_ul)
      if (off * 50 > k.volume_ul || j.loss_ul * 50 > k.volume_ul) { need(j.variance_note, 'VARIANCE_NOTE'); await openIssue(c, 'Refill quantity variance', 'refill:' + d.id) }
      c.guard('LOT_HELD', "(SELECT state FROM lot WHERE id=?)='released'", l.id)
      move(c, l.id, used, [i.location, 'available'], [i.location, 'consumed'], 'refill', d.id); post(c, await c.day(i.location), 'refill:' + d.id, 'Refill consumption', [['cogs', used * l.unit_cost], ['inventory', -used * l.unit_cost]])
      c.guard('STALE', 'EXISTS(SELECT 1 FROM doc WHERE id=? AND rev=? AND state=?)', d.id, d.rev, d.state); c.add("UPDATE doc SET state='ready',updated=? WHERE id=?", c.now, d.id); return { used_ml: used }
    }
  },

  'audit.seal': { roles: ['admin', 'owner'], wide: true, input: {}, async run(c) { const x = await nextSeal(c.db); need(x, 'NOTHING_NEW'); c.add('INSERT INTO audit_seal(upto,digest,at) VALUES(?,?,?)', x.upto, x.digest, c.now); return x } }
})
