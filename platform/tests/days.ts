// Random shop days for one company, then the questions an auditor would ask. The same seed makes the same choices.
//   node platform/tests/days.ts [first seed] [how many] [steps]
import { open } from './rig.ts'
import type { Rig } from './rig.ts'
import { Fail } from '../server/core.ts'
import type { Row } from '../server/core.ts'
import { monthReport } from '../server/commands/finance.ts'
import { sweep } from '../server/jobs.ts'
import { giftValueCode } from '../server/gift-value.ts'
import { creditCode } from '../server/books.ts'

const draw = (seed: number) => () => { seed = seed + 0x6d2b79f5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296 }

/** Each line is one thing that must hold at any moment. The query returns what breaks it. Param: entity */
const rules: Record<string, string> = {
  'every entry adds up to zero': 'SELECT j.ref,sum(l.amount) total FROM journal j JOIN journal_line l ON l.journal=j.id WHERE j.entity=?1 GROUP BY j.id HAVING total<>0',
  'no stock below zero': 'SELECT lot,bucket,qty FROM stock WHERE entity=?1 AND qty<0',
  'stock is the sum of its movements': 'SELECT s.lot,s.bucket,s.qty,m.q FROM stock s LEFT JOIN (SELECT lot,loc,bucket,sum(q) q FROM (SELECT lot,to_loc loc,to_bucket bucket,qty q FROM movement WHERE entity=?1 UNION ALL SELECT lot,from_loc,from_bucket,-qty FROM movement WHERE entity=?1 AND from_loc IS NOT NULL) GROUP BY 1,2,3) m ON m.lot=s.lot AND m.loc=s.location AND m.bucket=s.bucket WHERE s.entity=?1 AND s.qty<>COALESCE(m.q,0)',
  'reserved and picked units are the open holds': "SELECT s.lot,s.location,s.bucket,s.qty FROM stock s WHERE s.entity=?1 AND s.bucket IN ('reserved','picked') AND s.qty<>COALESCE((SELECT sum(h.qty) FROM hold h WHERE h.lot=s.lot AND h.location=s.location AND h.state=CASE s.bucket WHEN 'picked' THEN 'picked' ELSE 'held' END),0)",
  'a line never holds, sends and cancels more than it has': "SELECT x.id,x.qty,x.fulfilled,x.cancelled FROM order_line x JOIN orders o ON o.id=x.order_id WHERE x.entity=?1 AND (x.fulfilled+x.cancelled>x.qty OR x.returned>x.fulfilled OR (o.state IN ('open','held') AND x.fulfilled+x.cancelled+COALESCE((SELECT sum(qty) FROM hold h WHERE h.line=x.id AND h.state IN ('held','picked')),0)<>x.qty))",
  'a finished order has nothing left to send': "SELECT o.id,o.state FROM orders o JOIN order_line x ON x.order_id=o.id WHERE o.entity=?1 AND o.state IN ('done','cancelled','expired') AND x.fulfilled+x.cancelled<>x.qty",
  'an order that says paid is paid': "SELECT o.id,o.pay,o.total,COALESCE(sum(t.amount),0) n FROM orders o LEFT JOIN tender t ON t.order_id=o.id AND t.state='confirmed' WHERE o.entity=?1 AND o.pay IN ('paid','part','unpaid') GROUP BY o.id HAVING o.pay<>CASE WHEN n>=o.total THEN 'paid' WHEN n>0 THEN 'part' ELSE 'unpaid' END",
  'no more goes back than came in': "SELECT t.id FROM tender t JOIN refund r ON r.tender=t.id AND r.state<>'failed' WHERE t.entity=?1 GROUP BY t.id HAVING sum(r.amount)>t.amount",
  'revenue and tax are what the handed-over units cost the buyer': `SELECT * FROM (SELECT (SELECT COALESCE(sum(x.net*x.fulfilled/x.qty),0) FROM order_line x WHERE x.entity=?1)+(SELECT COALESCE(sum(fee),0) FROM orders WHERE entity=?1 AND state='done')
    -(SELECT COALESCE(sum(r.amount),0) FROM refund r WHERE r.entity=?1 AND r.state='confirmed' AND r.rma IS NOT NULL) sold,-(SELECT COALESCE(sum(l.amount),0) FROM journal j JOIN journal_line l ON l.journal=j.id WHERE j.entity=?1 AND l.account IN ('revenue','sales_returns','tax_payable','shipping_income')) booked) WHERE sold<>booked`,
  'tax given back never passes the tax of the line': "SELECT x.id FROM order_line x JOIN rma m ON m.line=x.id JOIN refund r ON r.rma=m.id AND r.state='confirmed' WHERE x.entity=?1 GROUP BY x.id HAVING sum(r.amount)>x.net",
  'money held for buyers is what they paid and did not receive': `SELECT * FROM (SELECT (SELECT COALESCE(sum(amount),0) FROM tender WHERE entity=?1 AND state='confirmed' AND order_id IS NOT NULL)-(SELECT COALESCE(sum(r.amount),0) FROM refund r WHERE r.entity=?1 AND r.state='confirmed' AND r.rma IS NULL)-(SELECT COALESCE(sum(x.net*x.fulfilled/x.qty),0) FROM order_line x JOIN orders o ON o.id=x.order_id WHERE o.entity=?1 AND o.pay<>'external')-(SELECT COALESCE(sum(fee),0) FROM orders WHERE entity=?1 AND state='done' AND pay<>'external') held,
    -(SELECT COALESCE(sum(l.amount),0) FROM journal j JOIN journal_line l ON l.journal=j.id WHERE j.entity=?1 AND l.account='deposits') booked) WHERE held<>booked`,
  'unmatched money is what still waits for a match': `SELECT * FROM (SELECT (SELECT COALESCE(sum(amount),0) FROM tender WHERE entity=?1 AND state='review' AND note NOT IN ('unverified','returned')) waiting,-(SELECT COALESCE(sum(l.amount),0) FROM journal j JOIN journal_line l ON l.journal=j.id WHERE j.entity=?1 AND l.account='unallocated') booked) WHERE waiting<>booked`,
  'the drawers and the books hold the same cash': `SELECT * FROM (SELECT (SELECT COALESCE(sum(CASE WHEN s.state='sealed' THEN s.counted-s.float_amount ELSE 0 END+(SELECT COALESCE(sum(amount),0) FROM cash_move m WHERE m.shift=s.id AND m.kind='late_adjust')+CASE WHEN s.state='sealed' THEN 0 ELSE (SELECT COALESCE(sum(amount),0) FROM tender t WHERE t.shift=s.id AND t.kind='cash' AND t.state='confirmed')
    -(SELECT COALESCE(sum(r.amount),0) FROM refund r JOIN tender t ON t.id=r.tender WHERE r.shift=s.id AND t.kind='cash' AND r.state='confirmed')+(SELECT COALESCE(sum(CASE kind WHEN 'paid_in' THEN amount WHEN 'late_adjust' THEN 0 ELSE -amount END),0) FROM cash_move m WHERE m.shift=s.id) END),0) FROM shift s WHERE s.entity=?1) drawers,(SELECT COALESCE(sum(l.amount),0) FROM journal j JOIN journal_line l ON l.journal=j.id WHERE j.entity=?1 AND l.account='cash') booked) WHERE drawers<>booked`,
  'the owner of consigned goods is owed what the books say': `SELECT * FROM (SELECT (SELECT COALESCE(sum(amount),0) FROM consign_item WHERE entity=?1 AND statement IS NULL) items,-(SELECT COALESCE(sum(l.amount),0) FROM journal j JOIN journal_line l ON l.journal=j.id WHERE j.entity=?1 AND l.account='payable:consignment') booked) WHERE items<>booked`,
  'gift value owed is what holders have left': `SELECT * FROM (SELECT (SELECT COALESCE(sum(e.amount),0) FROM gift_value_entry e JOIN gift_value g ON g.id=e.gift WHERE g.entity=?1) left_over,-(SELECT COALESCE(sum(l.amount),0) FROM journal j JOIN journal_line l ON l.journal=j.id WHERE j.entity=?1 AND l.account='gift_liability') booked) WHERE left_over<>booked`,
  'points never fall below zero by a return alone': "SELECT customer,sum(delta) n FROM points WHERE entity=?1 AND kind IN ('earned','reversed') GROUP BY customer HAVING n<0",
  'the running totals match the entries': "SELECT r.key,r.period FROM running r WHERE r.entity=?1 AND r.kind='ledger' AND r.amount<>(SELECT COALESCE(sum(l.amount),0) FROM journal j JOIN journal_line l ON l.journal=j.id WHERE j.entity=?1 AND l.account=r.key AND substr(j.day,1,7)=r.period)",
  'a credit is used by at most one live order': "SELECT used_order FROM benefit WHERE entity=?1 AND state='redeemed' AND NOT EXISTS(SELECT 1 FROM orders o WHERE o.id=benefit.used_order AND o.state IN ('open','held','done'))"
}
/** Everything that does not agree right now, in words. */
export async function disagree(t: Rig, m: 'ID' | 'MY') {
  const out: string[] = [], e = t.w[m].entity
  for (const [name, sql] of Object.entries(rules)) { const bad = await t.db.all(sql, e); if (bad.length) out.push(`${name}: ${JSON.stringify(bad.slice(0, 2))}`) }
  const ym = new Date(t.now).toISOString().slice(0, 7), r = await monthReport(t.db, e, ym), book = r.accounts.find(a => a.account === 'inventory')?.balance ?? 0
  if (r.at_report.stock_at_cost !== book) out.push(`stock at cost matches the books: ${r.at_report.stock_at_cost - book} away`)
  return out
}

export async function days(seed: number, steps: number, m: 'ID' | 'MY' = 'ID', every = 10) {
  const t = await open(), w = t.w[m], rnd = draw(seed), int = (a: number, b: number) => a + Math.floor(rnd() * (b - a + 1)), pick = <T>(x: T[]) => x[Math.floor(rnd() * x.length)], one = (sql: string, ...a: any[]) => t.db.all(sql, w.entity, ...a).then(r => r.length ? pick(r) : null)
  const did: Record<string, [number, Record<string, number>]> = {}, log: string[] = [], sellable = ['S01', 'S02', 'S03', 'P01', 'P02', 'V01', 'V02', 'V03', 'D01'].filter(k => w.sku[k]), qr = m === 'ID' ? 'qris' : 'duitnow', cash = (n: number) => m === 'ID' ? n * 1000 : n * 10
  let nth = 0
  const go = async (who: string, op: string, input: Row): Promise<any> => { log.push(`${who} ${op} ${JSON.stringify(input)}`); w.who[who].stepUp = t.now + 3600000; const r = await t.do(m, who, op, input, `random-day-${seed}-${++nth}`); return r }
  const both = async (who: string, by: string, op: string, input: Row) => { const a = await go(who, op, input); return a.pending ? (await go(by, 'approval.decide', { id: a.pending, accept: rnd() < .9, reason: 'Checked' })).result : a }
  const drawer = async (who = 'cashier') => (await t.db.one("SELECT * FROM shift WHERE entity=? AND staff=? AND state='open'", w.entity, w.who[who].staff)) ?? await go(who, 'shift.open', { till: w.till, float: cash(int(0, 500)) })
  const file = (lot: string, own: boolean) => t.approve(m, own ? 'studio' : 'buyer', 'safety', own ? 'lotfile' : 'authenticity', lot, own ? { batch: 'X', quality: 'pass', retention_sample: 'Shelf A', packaging_copy: 'Edition 1', documents: ['Synthetic certificate'] } : { packaging: 'match', lot_evidence: 'Carton label', provenance: 'Fictional distributor', expiry_checked: true })
  const lines = () => { const n = int(1, 3), from = [...sellable]; return Array.from({ length: n }, () => ({ sku: w.sku[from.splice(Math.floor(rnd() * from.length), 1)[0]], qty: rnd() < .7 ? 1 : int(2, 4) })) }
  const lot = () => one("SELECT * FROM lot WHERE entity=? AND state<>'rejected'"), order = (more: string) => one(`SELECT * FROM orders WHERE entity=? AND ${more}`), place = () => pick([w.store, w.store, w.warehouse, ...(w.second ? [w.second] : [])])
  if (w.doc['supplier.ember']) for (const [k, deal] of [['ember', { commission_basis: 'share', commission_bp: 3333 }], ['veil', { commission_basis: 'unit_cost' }]] as [string, Row][]) if (w.doc['supplier.' + k]) await t.approve(m, 'buyer', 'finance', 'consignment', w.doc['supplier.' + k], { ...deal, return_days: 30, evidence: ['Signed terms'], expires: '2027-11-01' })
  const lane = await t.approve(m, 'warehouse', 'safety', 'lane', '', { carrier: 'Fictional carrier', service: 'Road', direction: 'outward', mode: 'road', from: 'A', to: 'B', max_ml: 100, max_units: 10, fee: 15001, classification: 'Example', contract: 'Example', accepted: true, promise_days: 3, expires: '2027-11-01' })
  const gifts = [cash(250), cash(500)]; await t.approve(m, 'finance', 'owner', 'digital_value', '', { legal_treatment: 'Example', accounting_treatment: 'Liability until used', refund_rule: 'Goes back the way it was paid', amounts: gifts.map(amount => ({ amount })), valid_days: 365, evidence: ['Example memo'], expires: '2027-09-01' })
  const acts: [number, string, () => Promise<unknown>][] = [
    [12, 'till sale', async () => {
      const sh = await drawer(), l = lines(), credit = rnd() < .15 ? await one("SELECT id FROM benefit WHERE entity=? AND state='granted'") : null, code = credit ? await creditCode(t.env, credit.id) : undefined
      const back = rnd() < .1 ? await one("SELECT id FROM rma WHERE entity=? AND state<>'refused'") : null, who = rnd() < .3 ? await one("SELECT id FROM customer WHERE entity=? AND state='active'") : null
      const q = await t.view(m, 'cashier', 'price', { lines: JSON.stringify(l), ...(code ? { credit: code } : {}) }), first = rnd() < .3 && q.total > 1 ? int(1, q.total - 1) : q.total
      if (!q.total) return
      await go('cashier', 'pos.sale', { shift: sh.id, lines: l, expect: q.total, tenders: [{ kind: rnd() < .7 ? 'cash' : qr, amount: first, reference: 'POS-' + nth }, ...(first < q.total ? [{ kind: 'transfer', amount: q.total - first, reference: 'POT-' + nth }] : [])], ...(code ? { credit: code } : {}), ...(back ? { exchange: back.id } : {}), ...(who ? { customer: who.id } : {}) })
    }],
    [14, 'web order', async () => { const far = rnd() < .5; await t.web(m, lines(), far ? { fulfil: 'delivery', lane } : {}, { ...(far ? { address: 'Jalan Contoh 1, Kota' } : {}), ...(rnd() < .5 ? { contact: `buyer${int(1, 9)}@example.test`, contact_kind: 'email', name: 'Buyer' } : {}) }) }],
    [18, 'payment', async () => { const o = await order("channel='web' AND pay<>'paid'"); if (!o) return; const left = o.total - (await t.db.one("SELECT COALESCE(sum(amount),0) n FROM tender WHERE order_id=? AND state='confirmed'", o.id))!.n, amount = rnd() < .7 ? left : int(1, Math.max(1, o.total)); if (amount < 1) return; const kind = pick(['transfer', qr, 'cash'])
      await go('cashier', 'tender.record', { order: o.id, amount, kind, ...(kind === 'cash' ? { shift: (await drawer()).id, evidence: 'cash_counted' } : { reference: 'PAY-' + nth, evidence: rnd() < .1 ? 'screenshot' : 'provider_confirmed' }) }) }],
    [3, 'stray payment', async () => { await go('finance', 'tender.record', { location: w.store, amount: cash(int(1, 900)), kind: 'transfer', reference: 'STRAY-' + nth, evidence: 'provider_confirmed' }) }],
    [6, 'match', async () => { const x = await one("SELECT * FROM tender WHERE entity=? AND state='review'"), o = x?.order_id && rnd() < .7 ? { id: x.order_id } : await order("state='open' AND channel='web'"); if (x && o) await go('controller', 'tender.match', { id: x.id, order: o.id, reference: 'M-' + nth + 'xx', reason: 'Seen' }) }],
    [4, 'dismiss or send back', async () => { const x = await one("SELECT * FROM tender WHERE entity=? AND state='review'"); if (x) x.note === 'unverified' ? await go('finance', 'tender.dismiss', { id: x.id, reason: 'Not real' }) : await both('finance', 'controller', 'tender.return', { id: x.id, reference: 'BACK-' + nth, reason: 'Sent back' }) }],
    [14, 'pick', async () => { const o = await order("state='open' AND channel='web' AND EXISTS(SELECT 1 FROM hold h WHERE h.order_id=orders.id AND h.state='held')"); if (o) await t.pick(m, o.id) }],
    [3, 'swap lot', async () => { const h = await one("SELECT h.id,x.sku,h.location FROM hold h JOIN order_line x ON x.id=h.line WHERE h.entity=? AND h.state IN ('held','picked')"), l = h && await one('SELECT id FROM lot WHERE entity=? AND sku=?', h.sku); if (l) await go('warehouse', 'pick.swap', { hold: h!.id, lot: l.id, reason: 'Scratched box' }) }],
    [10, 'collect', async () => { const o = await order("state='open' AND fulfil='pickup' AND ready_at IS NOT NULL"); if (o) await go('manager', 'order.collect', { order: o.id, exception: 'Known customer' }) }],
    [8, 'pack', async () => { const o = await order("state='open' AND fulfil='delivery'"), h = o ? await t.db.all("SELECT id FROM hold WHERE order_id=? AND state='picked' AND parcel IS NULL", o.id) : []; if (h.length) await go('warehouse', 'parcel.pack', { order: o!.id, holds: (rnd() < .5 ? h.slice(0, 1) : h).map(x => x.id), lane, documents: 'Synthetic' }) }],
    [16, 'parcel', async () => { const p = await one("SELECT * FROM parcel WHERE entity=? AND state NOT IN ('claim','cancelled','delivered')"); if (p) await go('warehouse', 'parcel.update', { id: p.id, to: pick(p.state === 'packed' ? ['labelled', 'labelled', 'label_unknown', 'cancelled'] : p.state === 'label_unknown' ? ['labelled', 'cancelled'] : p.state === 'labelled' ? ['accepted', 'accepted', 'accepted', 'cancelled'] : ['delivered', 'failed', 'claim']), tracking: 'TRK-' + nth, evidence: 'Seen' }) }],
    [3, 'cancel', async () => { const o = await order("state IN ('open','held')"); if (o) await go('manager', 'order.cancel', { id: o.id, reason: 'Asked' }) }],
    [5, 'cancel units', async () => { const x = await one("SELECT x.* FROM order_line x JOIN orders o ON o.id=x.order_id WHERE x.entity=? AND o.state IN ('open','held') AND o.pay='paid'"); if (x) await go('care', 'order.cancel_units', { id: x.order_id, line: x.id, qty: int(1, x.qty), reason: 'Asked' }) }],
    [2, 'unhold', async () => { const o = await order("state='held'"); if (o) await go('manager', 'order.unhold', { id: o.id, reason: 'Clear' }) }],
    [9, 'open return', async () => { const x = await one('SELECT * FROM order_line WHERE entity=? AND fulfilled>0'); if (x) await go('cashier', 'rma.open', { order: x.order_id, line: x.id, qty: int(1, x.fulfilled), reason: 'Changed mind', seal: pick(['sealed', 'opened']) }) }],
    [9, 'receive return', async () => { const r = await one("SELECT * FROM rma WHERE entity=? AND state='requested'"), h = r && await one("SELECT lot FROM hold WHERE entity=? AND line=? AND state='done'", r.line); if (h) await go('warehouse', 'rma.receive', { id: r!.id, lot: h.lot, location: rnd() < .7 ? w.store : place(), seal: r!.seal }) }],
    [8, 'close return', async () => { const r = await one("SELECT r.*,(SELECT to_loc FROM movement WHERE ref=r.id AND reason='return') loc FROM rma r WHERE r.entity=? AND r.state='received'"); if (r) await go('safety', 'rma.close', { id: r.id, disposition: pick(['restock', 'restock', 'dispose', 'supplier']), location: r.loc, reason: 'Inspected' }) }],
    [1, 'refuse return', async () => { const r = await one("SELECT * FROM rma WHERE entity=? AND state='requested'"); if (r) await go('manager', 'rma.refuse', { id: r.id, reason: 'Too late' }) }],
    [12, 'refund', async () => { const x = await one("SELECT * FROM tender WHERE entity=? AND state='confirmed' AND order_id IS NOT NULL AND (order_id IN (SELECT order_id FROM rma WHERE state IN ('received','closed')) OR order_id IN (SELECT order_id FROM order_line WHERE cancelled>0))"); if (!x) return
      const r = rnd() < .7 ? await one("SELECT * FROM rma WHERE entity=? AND order_id=? AND state IN ('received','closed')", x.order_id) : null; await both('care', 'finance', 'refund.request', { order: x.order_id, tender: x.id, amount: r ? rnd() < .6 ? Math.max(1, Math.min(r.value, x.amount)) : int(1, Math.max(1, r.value)) : int(1, x.amount), ...(r ? { rma: r.id } : {}), reason: 'Returned' }) }],
    [12, 'pay refund', async () => { const r = await one("SELECT r.*,t.kind FROM refund r JOIN tender t ON t.id=r.tender WHERE r.entity=? AND r.state='pending'"); if (r) rnd() < .1 ? await go('finance', 'refund.confirm', { id: r.id, outcome: 'failed', reason: 'Refused' }) : r.kind === 'cash' ? await go('cashier', 'refund.confirm', { id: r.id, outcome: 'confirmed', shift: (await drawer()).id }) : await go('finance', 'refund.confirm', { id: r.id, outcome: 'confirmed', reference: 'RF-' + nth }) }],
    [3, 'till cash', async () => { await go('cashier', 'shift.cash', { shift: (await drawer()).id, kind: pick(['drop', 'paid_out', 'paid_in']), amount: cash(int(1, 800)), reason: 'Float' }) }],
    [3, 'close till', async () => { const s = await drawer(), x = await t.db.one("SELECT ?2+COALESCE((SELECT sum(CASE WHEN l.amount IS NULL THEN 0 ELSE l.amount END) FROM journal j JOIN journal_line l ON l.journal=j.id WHERE l.account='cash' AND j.ref IN (SELECT 'tender:'||id FROM tender WHERE shift=?1 UNION SELECT 'refund:'||id FROM refund WHERE shift=?1 UNION SELECT 'cash:'||id FROM cash_move WHERE shift=?1)),0) n", s.id, s.float_amount ?? 0); await go('cashier', 'shift.close', { shift: s.id, counted: Math.max(0, x!.n + (rnd() < .3 ? int(-5, 5) : 0)) }) }],
    [3, 'approve till', async () => { const s = await one("SELECT * FROM shift WHERE entity=? AND state='variance'"); if (s) await go('manager', 'shift.approve', { shift: s.id, reason: 'Miscounted' }) }],
    [1, 'late till fix', async () => { const s = await one("SELECT * FROM shift WHERE entity=? AND state='sealed'"); if (s) await go('finance', 'shift.adjust', { shift: s.id, amount: int(1, 9) * (rnd() < .5 ? -1 : 1), reason: 'Found' }) }],
    [6, 'receive goods', async () => { const k = pick(sellable.filter(x => x !== 'D01')), own = !k.startsWith('P'), lent = !own && rnd() < .7, good = int(0, 40); const r = await go('warehouse', 'lot.receive', { location: place(), sku: w.sku[k], code: 'L-' + nth, ownership: own ? 'own' : lent ? 'consignment' : 'purchased', ...(own ? {} : { supplier: w.house[k === 'P01' ? 'ember' : 'veil'] }), unit_cost: cash(int(1, 300)) + int(0, 9), expiry: '2028-06-01', good, damaged: good ? int(0, 2) : 1 }); if (rnd() < .9) { await file(r.id, own); await go('safety', 'lot.release', { id: r.id, reason: 'Complete' }) } }],
    [1, 'hold lot', async () => { const l = await lot(); if (l) await go('safety', 'lot.hold', { id: l.id, reason: 'Check' }) }],
    [3, 'release lot', async () => { const l = await one("SELECT * FROM lot WHERE entity=? AND state IN ('held','quarantine')"); if (l) await go('safety', 'lot.release', { id: l.id, reason: 'Fine' }) }],
    [.3, 'reject lot', async () => { const l = await one("SELECT * FROM lot WHERE entity=? AND state='held'"); if (l) await go('safety', 'lot.reject', { id: l.id, reason: 'Bad' }) }],
    [5, 'move stock', async () => { const s = await one("SELECT * FROM stock WHERE entity=? AND qty>0 AND bucket IN ('available','quarantine','damaged','exception','recall')"); if (s) await both('warehouse', 'safety', 'stock.move', { lot: s.lot, location: s.location, from: s.bucket, to: pick(['quarantine', 'damaged', 'disposed', 'supplier_return']), qty: int(1, Math.min(3, s.qty)), reason: 'Handling' }) }],
    [4, 'send transfer', async () => { const s = await one("SELECT * FROM stock WHERE entity=? AND qty>0 AND bucket='available'"); if (s) await go('warehouse', 'transfer.send', { lot: s.lot, from: s.location, to: place(), qty: int(1, Math.min(6, s.qty)) }) }],
    [4, 'receive transfer', async () => { const x = await one("SELECT * FROM transfer WHERE entity=? AND state='sent'"); if (x) await go('warehouse', 'transfer.receive', { id: x.id, received: rnd() < .8 ? x.sent : int(0, x.sent) }) }],
    [3, 'count', async () => { const s = await one("SELECT * FROM stock WHERE entity=? AND bucket='available'"); if (s) await go('warehouse', 'count.submit', { location: s.location, lot: s.lot, counted: Math.max(0, s.qty + int(-2, 2)) }) }],
    [3, 'approve count', async () => { const k = await one("SELECT * FROM stock_count WHERE entity=? AND state='open'"); if (k) await go('finance', 'count.approve', { id: k.id, accept: rnd() < .8, reason: 'Recounted' }) }],
    [2, 'build sets', async () => { const r = await go('warehouse', 'kit.assemble', { kit: w.sku.D01, location: w.store, units: int(1, 5), code: 'K-' + nth }); await file(r.id, true); await go('safety', 'lot.release', { id: r.id, reason: 'Complete' }) }],
    [2, 'sample', async () => { await go('adviser', 'sample.give', { location: w.store, sku: w.sku[pick(['V01', 'V02', 'V03'])], ref: 'v-' + nth, subject: 'Visitor ' + int(1, 9) }) }],
    [2, 'open tester', async () => { const s = await one("SELECT * FROM stock WHERE entity=? AND qty>0 AND bucket='available' AND location=?", w.store); if (s) await go('manager', 'tester.open', { location: s.location, lot: s.lot, check_days: 30 }) }],
    [1, 'close tester', async () => { const x = await one("SELECT * FROM tester WHERE entity=? AND state='open'"); if (x) await go('manager', 'tester.close', { id: x.id, outcome: 'Empty' }) }],
    [1, 'pay supplier', async () => { const x = await one('SELECT supplier,sum(amount) n FROM consign_item WHERE entity=? AND statement IS NULL GROUP BY supplier HAVING n<>0'); if (x) await both('finance', 'controller', 'consign.settle', { supplier: x.supplier, day: new Date(t.now).toISOString().slice(0, 10), expect: x.n }) }],
    [.4, 'recall', async () => { const l = await lot(); if (l) await go('safety', 'recall.open', { lot: l.id, reason: 'Leak' }) }],
    [1, 'spend points', async () => { const c = await one("SELECT customer FROM points WHERE entity=? GROUP BY customer HAVING sum(delta)>=50"); if (c) await go('cashier', 'points.redeem', { customer: c.customer }) }],
    [2, 'sell gift value', async () => { await go('cashier', 'gift_value.sell', { shift: (await drawer()).id, amount: gifts[0], kind: 'cash' }) }],
    [5, 'use gift value', async () => {
      const g = await one('SELECT g.id,(SELECT sum(amount) FROM gift_value_entry WHERE gift=g.id) n FROM gift_value g WHERE entity=?'); if (!g?.n) return
      const l = lines(), q = await t.view(m, 'cashier', 'price', { lines: JSON.stringify(l) }), part = Math.min(g.n, q.total), code = await giftValueCode(t.env, g.id)
      await go('cashier', 'pos.sale', { shift: (await drawer()).id, lines: l, expect: q.total, tenders: [{ kind: 'gift_value', amount: part, code }, ...(part < q.total ? [{ kind: 'cash', amount: q.total - part }] : [])] })
    }],
    [2, 'daily jobs', async () => { await sweep(t.env, t.now) }]
  ]
  // Two people often act at the same moment. Whatever wins, the answers still have to agree.
  const total = acts.reduce((a, x) => a + x[0], 0), found: string[] = []
  try {
    for (let n = 1; n <= steps && !found.length; n++) {
      t.now += int(1, 60) * 60000 / 4; let at = 0
      await Promise.all(Array.from({ length: rnd() < .25 ? int(2, 3) : 1 }, async (_, i) => {
        if (!i || rnd() < .5) at = rnd() * total
        let left = at; const act = acts.find(x => (left -= x[0]) < 0)!, seen = did[act[1]] ??= [0, {}], mark = log.length
        try { await act[2](); if (log.length > mark || act[1] === 'web order' || act[1] === 'pick') seen[0]++ } catch (e: any) { if (!(e instanceof Fail)) { found.push(`${act[1]} broke: ${e.message}`); return } seen[1][e.code] = (seen[1][e.code] ?? 0) + 1; if (e.status >= 500 && e.code !== 'CHECKOUT_PAUSED') found.push(`${act[1]} answered ${e.code}`) }
      }))
      if (n % every === 0 || n === steps) found.push(...await disagree(t, m))
    }
    return { found, did, log }
  } finally { await t.close() }
}
if (process.argv[1] === import.meta.filename) {
  const [first, many, steps] = [2, 3, 4].map((i, k) => Number(process.argv[i] ?? [1, 5, 400][k]))
  for (let s = first; s < first + many; s++) { const r = await days(s, steps, s % 3 ? 'ID' : 'MY'); console.log(`seed ${s}: ${r.found.length ? r.found.join('\n  ') : 'agrees'}`); if (r.found.length) console.log(r.log.slice(-12).map(x => '    ' + x.slice(0, 260)).join('\n')); if (process.env.SHOW) console.log(Object.entries(r.did).map(([k, [n, no]]) => `  ${k}: ${n} done ${JSON.stringify(no)}`).join('\n')) }
}
