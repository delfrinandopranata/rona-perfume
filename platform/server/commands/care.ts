// Customers, benefits, services, trade, books and launch administration.
import { DAY, bool, day, id, int, list, need, newId, obj, oneOf, opt, s, seal, time, sha, unseal } from '../core.ts'
import type { Row } from '../core.ts'
import { define } from '../bus.ts'
import { creditCode, move, post } from '../books.ts'
import { pickLots, released } from '../policy.ts'
import { openIssue, variance } from './shared.ts'
import { lotOf } from './supply.ts'

const consentSql = "(SELECT state FROM consent q WHERE q.customer=c.id AND q.purpose=? AND q.channel=? ORDER BY seq DESC LIMIT 1)='granted' AND NOT EXISTS(SELECT 1 FROM suppression x WHERE x.entity=c.entity AND x.contact_hash=c.contact_hash)"
define({
  'customer.verify': { roles: ['care', 'adviser', 'manager'], input: { id, evidence: s(200) }, async run(c, i) { await c.db.must('CUSTOMER', "SELECT 1 FROM customer WHERE id=? AND entity=? AND state='active'", i.id, c.entity); c.add('UPDATE customer SET verified=1 WHERE id=?', i.id) } },
  'customer.merge': {
    roles: ['care'], dual: () => ['care', 'manager'], input: { from: id, into: id, evidence: s(300) },
    async run(c, i) {
      need(i.from !== i.into, 'SAME', 400); const a = await c.db.must('CUSTOMER', "SELECT * FROM customer WHERE id=? AND entity=? AND state='active'", i.from, c.entity), b = await c.db.must('CUSTOMER', "SELECT * FROM customer WHERE id=? AND entity=? AND state='active'", i.into, c.entity)
      // A shared phone number proves nothing. Both profiles need their own verification first.
      need(a.verified && b.verified, 'NOT_VERIFIED'); c.object = i.into
      // Receipts and permissions stay on the original profile. Only points move, as visible entries.
      c.add("UPDATE customer SET state='merged',merged_into=?,token_hash=NULL WHERE id=?", i.into, i.from)
      const n = (await c.db.one('SELECT COALESCE(sum(delta),0) n FROM points WHERE entity=? AND customer=?', c.entity, i.from))!.n
      if (n > 0) c.add("INSERT INTO points(entity,customer,delta,kind,ref,at) VALUES(?,?,?,'spent',?,?),(?,?,?,'earned',?,?)", c.entity, i.from, -n, 'merge:' + i.from, c.now, c.entity, i.into, n, 'merge:' + i.from, c.now)
    }
  },
  'customer.erase': {
    roles: ['care', 'admin'], step: true, input: { id, basis: s(200) },
    async run(c, i) {
      const x = await c.db.must('CUSTOMER', "SELECT * FROM customer WHERE id=? AND entity=? AND state<>'erased'", i.id, c.entity)
      if (x.contact_hash) c.add('INSERT INTO suppression VALUES(?,?,?,?) ON CONFLICT DO NOTHING', c.entity, x.contact_hash, 'erased', c.now)
      c.add("UPDATE customer SET state='erased',name='',contact_enc=NULL,contact_hash=NULL,contact_kind=NULL,token_hash=NULL WHERE id=?", i.id)
      for (const p of ['marketing', 'reminder', 'journal', 'attribution']) c.add("INSERT INTO consent(entity,customer,purpose,channel,state,policy,lang,at) SELECT ?,?,?,channel,'withdrawn','erasure',?,? FROM (SELECT DISTINCT channel FROM consent WHERE customer=? AND purpose=?)", c.entity, i.id, p, x.lang, c.now, i.id, p)
      c.add("UPDATE wear_note SET state='removed',note='',remind_at=NULL WHERE customer=?", i.id)
      return { kept: 'Receipts and tax records stay under financial retention' }
    }
  },
  'campaign.prepare': {
    roles: ['marketing'], step: true, input: { id },
    // Prepares an audience only. No sender is connected, so nothing leaves the system.
    async run(c, i) {
      const d = await c.db.must('CAMPAIGN', "SELECT * FROM doc WHERE id=? AND entity=? AND kind='campaign' AND state='approved' AND expires>?", i.id, c.entity, c.now), j = JSON.parse(d.data)
      need(!(await c.db.one("SELECT 1 FROM held_scope WHERE entity=? AND scope='capability' AND target='messaging'", c.entity)), 'MESSAGING_HELD')
      const rows = await c.db.all(`SELECT c.id FROM customer c WHERE c.entity=? AND c.state='active' AND c.contact_kind=? AND ${consentSql} ORDER BY c.id LIMIT 2000`, c.entity, j.channel, j.purpose, j.channel); let hold = 0
      const send: string[] = []; for (const r of rows) { const h = parseInt((await sha(d.id + r.id)).slice(0, 6), 16) % 10000; if (h < j.holdout_bp) hold++; else send.push(r.id) }
      return { audience: send.length, holdout: hold, sent: 0 }
    }
  },
  'reminder.prepare': {
    roles: ['marketing', 'care'], input: { channel: oneOf('email', 'sms', 'whatsapp') },
    async run(c, i) {
      const rows = await c.db.all(`SELECT w.id,w.scent,c.id customer FROM wear_note w JOIN customer c ON c.id=w.customer WHERE w.entity=? AND w.state='saved' AND w.remind_at<=? AND c.state='active' AND c.contact_kind=? AND ${consentSql} LIMIT 200`, c.entity, c.now, i.channel, 'reminder', i.channel), ready: string[] = []; let skipped = 0
      for (const r of rows) { let ok = false; for (const k of await c.db.all("SELECT id FROM sku WHERE scent=? AND kind IN ('bottle','partner') AND state='active'", r.scent)) ok ||= await released(c.db, k.id, c.entity, 'web', c.actor.market, c.now) && !!(await c.db.one('SELECT 1 FROM free_stock WHERE entity=? AND sku=? AND qty>0', c.entity, k.id)); if (ok) ready.push(r.id); else skipped++ }
      return { ready: ready.length, skipped, sent: 0 }
    }
  },
  'points.redeem': {
    roles: ['cashier', 'adviser', 'manager', 'care'], input: { customer: id },
    async run(c, i) {
      const g = Object.fromEntries((await c.db.all("SELECT key,value FROM setting WHERE entity=? AND key IN ('reward_points','reward_value')", c.entity)).map(x => [x.key, Number(x.value)])); need(g.reward_points > 0 && g.reward_value > 0, 'REWARD_NOT_SET'); await c.db.must('CUSTOMER', "SELECT 1 FROM customer WHERE id=? AND entity=? AND state='active'", i.customer, c.entity)
      const b = newId('bn'); c.object = i.customer; c.add("INSERT INTO points(entity,customer,delta,kind,ref,at) VALUES(?,?,?,'spent',?,?)", c.entity, i.customer, -g.reward_points, b, c.now); c.guard('POINTS', '(SELECT sum(delta) FROM points WHERE entity=? AND customer=?)>=0', c.entity, i.customer)
      c.add("INSERT INTO benefit VALUES(?,?,'reward',?,?,?,0,'points',?,1,?,?,'granted',NULL)", b, c.entity, c.actor.currency, g.reward_value, await sha(await creditCode(c.env, b)), b, i.customer, c.now + 90 * DAY); return { id: b, value: g.reward_value }
    }
  },

  'slot.save': { roles: ['manager', 'adviser'], place: i => i.location, input: { location: id, service: oneOf('consultation', 'refill'), starts: time, langs: s(20), operator: id, capacity: int(1, 50) }, async run(c, i) { await c.location(i.location); need(i.starts > c.now, 'PAST', 400); await c.db.must('OPERATOR', "SELECT 1 FROM staff WHERE id=? AND entity=? AND state='active'", i.operator, c.entity); if (i.service === 'refill') need(await c.db.one("SELECT 1 FROM doc WHERE entity=? AND kind='refill' AND state='approved' AND expires>? AND json_extract(data,'$.location')=? AND json_extract(data,'$.market')=?", c.entity, i.starts, i.location, c.actor.market), 'REFILL_NOT_APPROVED'); const x = newId('sl'); c.add('INSERT INTO slot(id,entity,location,service,starts,langs,operator,capacity) VALUES(?,?,?,?,?,?,?,?)', x, c.entity, i.location, i.service, i.starts, i.langs, i.operator, i.capacity); return { id: x } } },
  'booking.attend': { roles: ['adviser', 'manager'], input: { id }, async run(c, i) { await c.db.must('BOOKING', "SELECT 1 FROM booking WHERE id=? AND entity=? AND state='confirmed'", i.id, c.entity); c.add("UPDATE booking SET state='attended' WHERE id=?", i.id) } },
  'refill.finish': {
    roles: ['adviser', 'manager'], input: { job: id, rev: int(), location: id, pass: bool, reason: s() }, place: i => i.location,
    async run(c, i) {
      const d = await c.db.must('DOC', "SELECT * FROM doc WHERE id=? AND entity=? AND kind='refill_job' AND state IN ('open','working')", i.job, c.entity); need(d.rev === i.rev, 'STALE'); const j = JSON.parse(d.data), k = await c.db.must('SKU', "SELECT * FROM sku WHERE id=? AND entity=? AND kind='bottle'", j.sku, c.entity)
      need(await c.db.one("SELECT 1 FROM doc WHERE entity=? AND kind='refill' AND subject=? AND state='approved' AND expires>? AND json_extract(data,'$.location')=? AND json_extract(data,'$.market')=?", c.entity, k.id, c.now, i.location, c.actor.market), 'REFILL_NOT_APPROVED')
      need(j.bottle_brand === 'own' && j.condition === 'good' && j.owner_confirmed && j.bottle_ml * 1000 === k.volume_ul, 'BOTTLE_NOT_ELIGIBLE', 409, { offer: k.id })
      const l = await lotOf(c, j.source_lot), sk = await c.db.must('SKU', 'SELECT * FROM sku WHERE id=?', l.sku); need(sk.kind === 'refill' && sk.scent === k.scent, 'SOURCE_MISMATCH'); need(l.state === 'released', 'LOT_HELD'); need(i.pass && j.inspection === 'pass', 'INSPECTION')
      const used = Math.ceil((j.measured_ul + j.loss_ul) / 1000), off = Math.abs(j.measured_ul - k.volume_ul)
      if (off * 50 > k.volume_ul || j.loss_ul * 50 > k.volume_ul) { need(j.variance_note, 'VARIANCE_NOTE'); await openIssue(c, 'Refill quantity variance', 'refill:' + d.id) }
      move(c, l.id, used, [i.location, 'available'], [i.location, 'consumed'], 'refill', d.id); post(c, await c.day(i.location), 'refill:' + d.id, 'Refill consumption', [['cogs', used * l.unit_cost], ['inventory', -used * l.unit_cost]])
      c.guard('STALE', 'EXISTS(SELECT 1 FROM doc WHERE id=? AND rev=?)', d.id, d.rev); c.add("UPDATE doc SET state='ready',updated=? WHERE id=?", c.now, d.id); return { used_ml: used }
    }
  },

  'trade.reserve': {
    roles: ['manager', 'warehouse'], input: { quote: id, recipients: list(obj({ address: s(400, 0), sku: id, qty: int(1, 10000) }), 100, 1), keep_days: int(1, 90) },
    async run(c, i) {
      const q = await c.db.must('QUOTE', "SELECT * FROM doc WHERE id=? AND entity=? AND kind='trade_quote' AND state='accepted'", i.quote, c.entity), j = JSON.parse(q.data); need(q.expires > c.now, 'QUOTE_EXPIRED')
      const a = await c.db.must('TRADE_ACCOUNT', "SELECT * FROM doc WHERE id=? AND entity=? AND kind='trade_account' AND state='approved' AND expires>?", j.account, c.entity, c.now), aj = JSON.parse(a.data); need(aj.territories.includes(c.actor.market), 'TERRITORY')
      const allowed = new Map<string, number>(j.lines.map((l: string) => [l.split('|')[0], +l.split('|')[1]])), price = new Map<string, number>(j.lines.map((l: string) => [l.split('|')[0], +l.split('|')[2]])), want = new Map<string, number>()
      const bad = i.recipients.filter((r: Row) => r.address.trim().length < 12); need(!bad.length || j.partial, 'ADDRESS', 409, { bad: bad.length })
      for (const r of i.recipients) want.set(r.sku, (want.get(r.sku) ?? 0) + r.qty); const earlier = new Map((await c.db.all('SELECT sku,sum(qty) n FROM trade_parcel WHERE quote=? GROUP BY sku', q.id)).map(x => [x.sku, x.n]))
      for (const [k, n] of want) need((earlier.get(k) ?? 0) + n <= (allowed.get(k) ?? 0), 'OVER_QUOTE', 409, { sku: k })
      const value = [...want].reduce((x, [k, n]) => x + n * price.get(k)!, 0), owed = (await c.db.one("SELECT COALESCE(sum(l.amount),0) n FROM journal_line l JOIN journal j ON j.id=l.journal WHERE j.entity=? AND l.account=?", c.entity, 'receivable:trade:' + a.id))!.n; need(owed + value <= aj.credit_limit, 'CREDIT_LIMIT')
      const used = new Map<string, number>()
      for (const r of i.recipients) {
        const p = newId('tp'), ok = r.address.trim().length >= 12; let lot: string | null = null
        need(await released(c.db, r.sku, c.entity, 'trade', c.actor.market, c.now), 'NOT_RELEASED')
        if (ok) { const rows = await c.db.all("SELECT s.lot,s.qty FROM stock s JOIN lot l ON l.id=s.lot WHERE s.entity=? AND s.location=? AND s.bucket='available' AND l.sku=? AND l.state='released' AND (l.expiry IS NULL OR l.expiry>?) ORDER BY l.expiry IS NULL,l.expiry,l.received_at", c.entity, j.location, r.sku, c.now + 30 * DAY); const f = rows.find(x => x.qty - (used.get(x.lot) ?? 0) >= r.qty); need(f, 'SHORT', 409, { sku: r.sku }); lot = f.lot; used.set(f.lot, (used.get(f.lot) ?? 0) + r.qty); move(c, f.lot, r.qty, [j.location, 'available'], [j.location, 'reserved'], 'trade', p) }
        c.add('INSERT INTO trade_parcel VALUES(?,?,?,?,?,?,?,?,?,?,?)', p, c.entity, q.id, await seal(c.env, 'address', r.address), r.sku, r.qty, ok ? 'reserved' : 'held', ok ? '' : 'ADDRESS', lot, j.location, c.now + i.keep_days * DAY)
      }
      for (const k of want.keys()) c.guard('ALLOCATED', 'COALESCE((SELECT qty FROM free_stock WHERE entity=?1 AND location=?2 AND sku=?3),0)>=COALESCE((SELECT sum(exposure) FROM allocation WHERE entity=?1 AND location=?2 AND sku=?3),0)', c.entity, j.location, k)
      c.object = q.id; return { held: bad.length, reserved: i.recipients.length - bad.length }
    }
  },
  'trade.dispatch': {
    roles: ['warehouse', 'manager'], input: { parcel: id, evidence: s(200) },
    async run(c, i) {
      const p = await c.db.must('PARCEL', "SELECT * FROM trade_parcel WHERE id=? AND entity=? AND state='reserved'", i.parcel, c.entity), q = JSON.parse((await c.db.must('QUOTE', 'SELECT data FROM doc WHERE id=?', p.quote)).data), l = await lotOf(c, p.lot), unit = +q.lines.find((x: string) => x.startsWith(p.sku + '|')).split('|')[2], value = unit * p.qty, d = await c.day(p.location)
      const k = await c.db.must('SKU', 'SELECT tax_class FROM sku WHERE id=?', p.sku), t = await c.db.one("SELECT data FROM doc WHERE entity=? AND kind='tax' AND state='approved' AND json_extract(data,'$.tax_class')=? AND json_extract(data,'$.starts')<=? ORDER BY json_extract(data,'$.starts') DESC LIMIT 1", c.entity, k.tax_class, d); need(t, 'TAX_REVIEW'); const rate = JSON.parse(t.data).rate_bp, tax = value - Math.round(value * 10000 / (10000 + rate))
      c.guard('LOT_HELD', "(SELECT state FROM lot WHERE id=?)='released'", l.id); c.guard('PARCEL', "EXISTS(SELECT 1 FROM trade_parcel WHERE id=? AND state='reserved')", p.id); move(c, l.id, p.qty, [p.location, 'reserved'], [p.location, 'sold'], 'trade', p.id); c.add("UPDATE trade_parcel SET state='sent' WHERE id=?", p.id)
      const cost = l.unit_cost * p.qty; if (l.ownership === 'consignment') c.add('INSERT INTO consign_item(ref,entity,supplier,lot,amount,at) VALUES(?,?,?,?,?,?)', p.id, c.entity, l.supplier, l.id, cost, c.now)
      post(c, d, 'trade:' + p.id, 'Trade dispatch', [['receivable:trade:' + q.account, value], ['revenue:trade', tax - value], ['tax_payable', -tax], ['cogs', cost], [l.ownership === 'consignment' ? 'payable:consignment' : 'inventory', -cost]])
    }
  },
  'trade.address': { roles: ['manager', 'warehouse'], input: { parcel: id }, async run(c, i) { const p = await c.db.must('PARCEL', "SELECT * FROM trade_parcel WHERE id=? AND entity=? AND state IN ('held','reserved') AND purge_at>?", i.parcel, c.entity, c.now); void p; c.object = i.parcel } },

  'journal.adjust': {
    roles: ['finance'], dual: () => ['finance', 'owner'], step: true, input: { day, original_ym: opt(s(7)), lines: list(obj({ account: s(80), amount: int(-10000000000) }), 20, 2), evidence: s(300), reason: s() },
    async run(c, i) { const x = newId('ad'); post(c, i.day, 'adjust:' + x, i.reason + ' · ' + i.evidence, i.lines.map((l: Row) => [l.account, l.amount]), { original: i.original_ym }); c.object = x; return { id: x } }
  },
  'period.close': {
    roles: ['finance'], dual: () => ['owner', 'finance'], step: true, input: { ym: s(7, 7), stock_checked: bool, tax_checked: bool, supplier_checked: bool, note: s(300) },
    async run(c, i) {
      need(/^\d{4}-(0[1-9]|1[0-2])$/.test(i.ym), 'INPUT', 400); need(i.stock_checked && i.tax_checked && i.supplier_checked, 'CLOSE_CHECKS'); const rep = await monthReport(c.db, c.entity, i.ym)
      c.guard('OPEN_VARIANCE', "NOT EXISTS(SELECT 1 FROM variance WHERE entity=? AND state='open' AND strftime('%Y-%m',at/1000,'unixepoch')<=?)", c.entity, i.ym); c.guard('SHIFT_OPEN', "NOT EXISTS(SELECT 1 FROM shift WHERE entity=? AND state<>'sealed' AND substr(day,1,7)<=?)", c.entity, i.ym); c.guard('REFUND_PENDING', "NOT EXISTS(SELECT 1 FROM refund WHERE entity=? AND state='pending' AND substr(day,1,7)<=?)", c.entity, i.ym); c.guard('PAYMENT_UNRESOLVED', "NOT EXISTS(SELECT 1 FROM tender WHERE entity=? AND state='review' AND note<>'returned' AND substr(day,1,7)<=?)", c.entity, i.ym)
      c.guard('BOOKS_MOVED', "(SELECT count(*) FROM journal WHERE entity=? AND substr(day,1,7)=?)=?", c.entity, i.ym, rep.journals)
      const text = JSON.stringify(rep); c.object = i.ym; c.add("INSERT INTO period VALUES(?,?,'closed',?,?,?)", c.entity, i.ym, text, await sha(text), c.now); return { digest: await sha(text) }
    }
  },
  'onboard.stage': {
    roles: ['buyer', 'admin', 'finance'], input: { kind: oneOf('product', 'supplier', 'opening', 'order'), rows: list(v => v, 200, 1), exclude: opt(list(int(), 200), []) },
    async run(c, i) {
      const shapes: Record<string, any> = { product: obj({ key: id, house: s(80), name: s(80), kind: oneOf('bottle', 'partner', 'vial', 'kit'), ml: int(1, 5000), price: int(1) }), supplier: obj({ key: id, legal_name: s(), rights: s(200) }), opening: obj({ key: id, sku: id, lot: s(64), qty: int(1, 1000000), unit_cost: int() }), order: obj({ key: id, total: int(1), paid: int(), promised: day }) }
      const b = newId('on'), totals: Record<string, number> = {}, here = new Set<string>()
      for (let n = 0; n < i.rows.length; n++) {
        let verdict = 'accepted', reason = '', key = String(i.rows[n]?.key ?? '').slice(0, 80); if (i.exclude.includes(n + 1)) { verdict = 'excluded'; reason = 'Excluded by operator' } else try { const r = shapes[i.kind](i.rows[n], 'row'); if (i.kind === 'opening' && !(await c.db.one('SELECT 1 FROM sku WHERE entity=? AND code=?', c.entity, r.sku))) { verdict = 'quarantined'; reason = 'Unknown SKU' } if (i.kind === 'order' && r.paid > r.total) { verdict = 'quarantined'; reason = 'Paid above total' } } catch (e: any) { verdict = 'quarantined'; reason = 'Invalid ' + (e.detail?.field ?? 'row') }
        if (verdict === 'accepted' && (here.has(key) || await c.db.one("SELECT 1 FROM onboarding_row WHERE entity=? AND kind=? AND key=? AND verdict='accepted'", c.entity, i.kind, key))) verdict = 'repeat'; here.add(key); totals[verdict] = (totals[verdict] ?? 0) + 1; c.add('INSERT INTO onboarding_row VALUES(?,?,?,?,?,?,?,?)', b, n + 1, c.entity, i.kind, key, JSON.stringify(i.rows[n]).slice(0, 2000), verdict, reason)
      }
      return { id: b, totals }
    }
  },
  'audit.seal': { roles: ['admin', 'owner'], input: {}, async run(c) { const last = await c.db.one('SELECT * FROM audit_seal ORDER BY upto DESC LIMIT 1'), rows = await c.db.all('SELECT seq,id,at,entity,person,op,object,reason,revision,detail FROM audit WHERE seq>? ORDER BY seq LIMIT 500', last?.upto ?? 0); need(rows.length, 'NOTHING_NEW'); const h = await sha((last?.digest ?? '') + JSON.stringify(rows)); c.add('INSERT INTO audit_seal VALUES(?,?,?)', rows.at(-1)!.seq, h, c.now); return { upto: rows.at(-1)!.seq, digest: h } } }
})
export async function monthReport(db: any, entity: string, ym: string) {
  const accounts = await db.all('SELECT l.account,sum(l.amount) amount FROM journal j JOIN journal_line l ON l.journal=j.id WHERE j.entity=? AND substr(j.day,1,7)=? GROUP BY l.account ORDER BY l.account', entity, ym), n = await db.one('SELECT count(*) n FROM journal WHERE entity=? AND substr(day,1,7)=?', entity, ym)
  return { ym, journals: n.n, accounts }
}
export { variance, unseal, pickLots }
