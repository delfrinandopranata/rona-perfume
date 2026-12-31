// Two people act on the same thing at once. Each pair is tried in both orders, with the first stopped just before its write.
import { sweep } from '../../../platform/server/jobs.ts'
import { DAY } from '../../../platform/server/core.ts'
import { cancel, profile, quote, submit } from '../../../platform/server/public.ts'
import { applyImport } from '../../../platform/server/commands/channels.ts'
import { act, meet, meetEarly, settle } from '../lib/meet.ts'
import type { Act } from '../lib/meet.ts'
import { assert, check, collected, hire, key, lookup } from '../lib/platform.ts'
import type { Rig, Row } from '../lib/platform.ts'

type M = 'ID' | 'MY'
const one = async (r: Rig, sql: string, ...a: unknown[]) => (await r.db.one(sql, ...a))!
const buyer = { name: 'Buyer Ayu', contact: 'ayu@example.test', contact_kind: 'email' }
const both = [['a', 'b'], ['b', 'a']] as const
const steady = async (r: Rig) => { await r.balanced(); assert.deepEqual(await r.db.all("SELECT lot,bucket,qty FROM stock WHERE qty<0"), []) }
/** Refusals that tell the person nothing about what happened. */
const vague = ['INVARIANT', 'REFERENCE', 'CAPACITY', 'WHOLE_UNITS', 'DUPLICATE']
const clear = (codes: string[]) => assert.deepEqual(codes.filter(c => vague.includes(c)), [], codes.join())
const fresh = (r: Rig) => { for (const m of ['ID', 'MY'] as M[]) for (const x of Object.values(r.w[m].who) as Row[]) x.stepUp = r.now + 3600000 }
const at = async (r: Rig, iso: string) => { r.now = Date.parse(iso); await r.db.batch([r.db.q('UPDATE session SET expires=?', r.now + 30 * DAY)]); fresh(r) }
const paid = async (r: Rig, m: M, qty = 1) => { const x = await r.web(m, [{ sku: r.w[m].sku.S02, qty }], {}, buyer); await r.pay(m, x.o.id, x.q.total); return x }

for (const m of ['ID', 'MY'] as M[]) {
  check('R050.1 R054.1', `${m}: two tills sell the last bottle once`, async r => {
    const w = r.w[m], sku = w.sku.S02; await hire(r, m, 'other', [['cashier', w.store]]); fresh(r); const till2 = (await r.do(m, 'manager', 'till.save', { location: w.store, name: 'Till 2' })).id
    const a = (await r.do(m, 'cashier', 'shift.open', { till: w.till, float: 0 })).id, b = (await r.do(m, 'other', 'shift.open', { till: till2, float: 0 })).id
    for (let n = await r.free(sku); n > 1; n = await r.free(sku)) await r.web(m, [{ sku, qty: Math.min(9, n - 1) }]); assert.equal(await r.free(sku), 1)
    const total = (await r.view(m, 'cashier', 'price', { lines: JSON.stringify([{ sku, qty: 1 }]) })).total, sell = (who: string, shift: string) => act(r, m, who, 'pos.sale', { shift, lines: [{ sku, qty: 1 }], expect: total, tenders: [{ kind: 'cash', amount: total }] })
    const x = await meet(r, sell('cashier', a), sell('other', b)); assert.equal(x.second.code, 'done'); assert.notEqual(x.first.code, 'done'); clear(x.codes); assert.equal(await r.free(sku), 0)
    assert.equal((await one(r, "SELECT count(*) n FROM orders WHERE channel='pos' AND entity=?", w.entity)).n, 1); assert.equal((await one(r, "SELECT COALESCE(sum(amount),0) n FROM tender WHERE shift=?", a)).n, 0, 'the till that lost took no money'); assert.equal((await one(r, "SELECT sum(amount) n FROM tender WHERE shift=?", b)).n, total); await steady(r)
  })
  check('R055.2 R089.1', `${m}: a return is received, refused and finished once`, async r => {
    fresh(r); const back = async (qty = 1) => { const x = await collected(r, m, [{ sku: r.w[m].sku.S02, qty: 2 }], buyer), line = (await one(r, 'SELECT id FROM order_line WHERE order_id=?', x.o.id)).id, lot = (await one(r, 'SELECT lot FROM hold WHERE order_id=?', x.o.id)).lot; return { line, lot, order: x.o.id, id: (await r.do(m, 'cashier', 'rma.open', { order: x.o.id, line, qty, reason: 'Unwanted', seal: 'sealed' })).id as string } }
    const q = () => r.db.one("SELECT COALESCE(sum(qty),0) n FROM stock WHERE entity=? AND bucket='quarantine'", r.w[m].entity), take = (b: Row, who: string) => act(r, m, who, 'rma.receive', { id: b.id, lot: b.lot, location: r.w[m].store, seal: 'sealed' })
    const b1 = await back(), n = (await q())!.n, x = await meet(r, take(b1, 'cashier'), take(b1, 'warehouse')); assert.deepEqual(x.codes.filter(c => c === 'done').length, 1); clear(x.codes); assert.equal((await q())!.n, n + 1); assert.equal((await one(r, 'SELECT returned FROM order_line WHERE id=?', b1.line)).returned, 1)
    for (const order of both) { const b = await back(), k: Record<string, Act> = { a: take(b, 'warehouse'), b: act(r, m, 'manager', 'rma.refuse', { id: b.id, reason: 'Too late' }) }, y = await meet(r, k[order[0]], k[order[1]]); assert.equal(y.codes.filter(c => c === 'done').length, 1, y.codes.join()); clear(y.codes) }
    const b2 = await back(); await r.do(m, 'warehouse', 'rma.receive', { id: b2.id, lot: b2.lot, location: r.w[m].store, seal: 'sealed' }); const free = await r.free(r.w[m].sku.S02)
    const z = await meet(r, act(r, m, 'manager', 'rma.close', { id: b2.id, disposition: 'restock', location: r.w[m].store, reason: 'Sealed' }), act(r, m, 'safety', 'rma.close', { id: b2.id, disposition: 'dispose', location: r.w[m].store, reason: 'Unsure' })); assert.equal(z.codes.filter(c => c === 'done').length, 1); clear(z.codes); assert.equal(await r.free(r.w[m].sku.S02), free, 'the bottle is not both thrown away and for sale')
    // Two staff open a return for the same two bottles.
    const s = await collected(r, m, [{ sku: r.w[m].sku.S02, qty: 2 }], buyer), line = (await one(r, 'SELECT id FROM order_line WHERE order_id=?', s.o.id)).id, open = (who: string) => act(r, m, who, 'rma.open', { order: s.o.id, line, qty: 2, reason: 'Unwanted', seal: 'sealed' })
    const o = await meet(r, open('cashier'), open('manager')); assert.equal(o.codes.filter(c => c === 'done').length, 1, o.codes.join()); clear(o.codes); await steady(r)
  })
  check('R007.3 R059.1', `${m}: two approvers decide once, whatever they decide`, async r => {
    fresh(r); const ask = async () => { const x = await paid(r, m); await r.do(m, 'manager', 'order.cancel', { id: x.o.id, reason: 'Not wanted' }); const t = await one(r, 'SELECT id,amount FROM tender WHERE order_id=?', x.o.id), send = (less = 0) => r.do(m, 'care', 'refund.request', { order: x.o.id, tender: t.id, amount: t.amount - less, reason: 'Cancelled' }); return { id: (await send()).pending as string, twin: (await send(1)).pending as string, order: x.o.id as string } }
    const say = (id: string, who: string, accept: boolean, k = key()) => act(r, m, who, 'approval.decide', { id, accept, reason: accept ? 'Checked' : 'Not agreed' }, k), refunds = async (o: string) => (await one(r, 'SELECT count(*) n FROM refund WHERE order_id=?', o)).n
    for (const [mine, theirs, want] of [[true, true, 1], [true, false, 0], [false, true, 1]] as const) { const a = await ask(), x = await meet(r, say(a.id, 'finance', mine), say(a.id, 'controller', theirs)); assert.equal(x.second.code, 'done'); assert.equal(x.first.code, 'APPROVAL_CLOSED'); assert.equal(await refunds(a.order), want) }
    const twins = await ask(), y = await meet(r, say(twins.id, 'finance', true), say(twins.twin, 'controller', true)); assert.equal(y.codes.filter(c => c === 'done').length, 1, y.codes.join()); clear(y.codes); assert.equal(await refunds(twins.order), 1, 'two requests for one payment give one refund')
    // The requester loses the job while the approver decides.
    const d = await ask(), who = r.w[m].who.care.staff; const g = await meet(r, say(d.id, 'finance', true), act(r, m, 'owner', 'staff.suspend', { id: who, reason: 'Left' })); assert.equal(g.second.code, 'done'); await steady(r)
  })
  check('R059.1 R059.2', `${m}: a refund is confirmed, or failed, once`, async r => {
    fresh(r); const make = async () => { const x = await paid(r, m); await r.do(m, 'manager', 'order.cancel', { id: x.o.id, reason: 'Not wanted' }); const t = await one(r, 'SELECT id,amount FROM tender WHERE order_id=?', x.o.id); return { order: x.o.id, ...(await r.dual(m, 'care', 'finance', 'refund.request', { order: x.o.id, tender: t.id, amount: t.amount, reason: 'Cancelled' })) } as Row }
    const end = (id: string, who: string, outcome: string, n: string) => act(r, m, who, 'refund.confirm', { id, outcome, ...(outcome === 'confirmed' ? { reference: 'REFD-' + n } : { reason: 'Bank refused' }) })
    for (const [x, y] of [['confirmed', 'confirmed'], ['confirmed', 'failed'], ['failed', 'confirmed']]) { const f = await make(), z = await meet(r, end(f.id, 'finance', x, f.id + 'A'), end(f.id, 'manager', y, f.id + 'B')); assert.equal(z.codes.filter(c => c === 'done').length, 1, z.codes.join()); clear(z.codes); assert.equal((await one(r, 'SELECT state FROM refund WHERE id=?', f.id)).state, y) } await steady(r)
  })
  check('R112.3 R112.1', `${m}: a month closes with every sale in it, or not at all`, async r => {
    await at(r, '2026-12-31T16:59:00Z'); const w = r.w[m], night = m === 'ID' ? r.now : Date.parse('2026-12-31T15:59:00Z')
    const checks = { ym: '2026-12', stock_checked: true, tax_checked: true, supplier_checked: true, note: 'Checked' }, books = async () => (await one(r, "SELECT COALESCE(sum(amount),0) n FROM running WHERE entity=? AND kind='journal' AND key='' AND period='2026-12'", w.entity)), sealed = () => r.db.one("SELECT report,digest FROM period WHERE entity=? AND ym='2026-12'", w.entity)
    const x1 = await r.web(m, [{ sku: w.sku.S02, qty: 1 }], {}, buyer), x2 = await r.web(m, [{ sku: w.sku.S02, qty: 1 }], {}, buyer), pay = (x: any, ref: string) => act(r, m, 'finance', 'tender.record', { order: x.o.id, kind: 'transfer', amount: x.q.total, reference: ref, evidence: 'provider_confirmed' }, key(), night)
    await at(r, '2027-01-02T04:00:00Z'); const asked = (await r.do(m, 'finance', 'period.close', checks)).pending, approve = async (): Promise<Act> => act(r, m, 'owner', 'approval.decide', { id: asked, accept: true, reason: 'Checked' })
    // A payment of the last minute is written while the owner closes the month: the close has to notice.
    const one1 = await meet(r, await approve(), pay(x1, 'NIGHT-1')); assert.equal(one1.second.code, 'done'); assert.notEqual(one1.first.code, 'done', 'the sealed report would miss an entry'); clear(one1.codes); assert.equal(await sealed(), null)
    // The other way round the close is first, so the entry cannot land in the sealed month.
    const two = await meet(r, pay(x2, 'NIGHT-2'), await approve()); assert.equal(two.second.code, 'done', two.codes.join()); assert.equal(two.first.code, 'PERIOD_CLOSED'); const rep = JSON.parse((await sealed())!.report); assert.equal(rep.journals, (await one(r, "SELECT count(*) n FROM journal WHERE entity=? AND substr(day,1,7)='2026-12'", w.entity)).n)
    const sums = await r.db.all("SELECT l.account,sum(l.amount) amount FROM journal_line l JOIN journal j ON j.id=l.journal WHERE j.entity=? AND substr(j.day,1,7)='2026-12' GROUP BY l.account HAVING sum(l.amount)<>0 ORDER BY l.account", w.entity); assert.deepEqual(rep.accounts.filter((a: Row) => a.amount).map((a: Row) => ({ account: a.account, amount: a.amount })), sums)
    // The money is not lost: the same payment can be written in the new month.
    const again = await settle(pay(x2, 'NIGHT-2')(r.env, r.now)); assert.equal(again.code, 'PERIOD_CLOSED'); const now = await r.do(m, 'finance', 'tender.record', { order: x2.o.id, kind: 'transfer', amount: x2.q.total, reference: 'NIGHT-2', evidence: 'provider_confirmed' }); assert(['confirmed', 'review'].includes(now.state)); await steady(r); assert(await books())
  })
  check('R112.3', `${m}: a difference, a refund or a till that turns up during the close stops it`, async r => {
    await at(r, '2027-01-02T04:00:00Z'); const w = r.w[m], checks = { ym: '2026-12', stock_checked: true, tax_checked: true, supplier_checked: true, note: 'Checked' }, route = m === 'ID' ? 'shopee-id' : 'shopee-my', close = async (): Promise<Act> => act(r, m, 'owner', 'approval.decide', { id: (await r.do(m, 'finance', 'period.close', checks)).pending, accept: true, reason: 'Checked' })
    const x = await meet(r, await close(), act(r, m, 'finance', 'statement.import', { connection: w.conn[route], ext: 'LATE', day: '2026-12-30', declared: 5, lines: [{ order: 'NOBODY', kind: 'item_gross', amount: 10 }] })); assert.equal(x.second.code, 'done'); assert(['OPEN_VARIANCE', 'BOOKS_MOVED'].includes(x.first.code), x.first.code)
    assert.equal(await r.db.one("SELECT 1 FROM period WHERE entity=? AND ym='2026-12'", w.entity), null)
    const twice = await settle(act(r, m, 'finance', 'period.close', checks)(r.env, r.now)); assert.equal(twice.code, 'OPEN_VARIANCE')
  })
  check('R112.3', `${m}: two owners closing the same month seal it once`, async r => {
    await at(r, '2027-01-02T04:00:00Z'); const checks = { ym: '2026-12', stock_checked: true, tax_checked: true, supplier_checked: true, note: 'Checked' }, a = (await r.do(m, 'finance', 'period.close', checks)).pending
    assert.equal((await settle(act(r, m, 'finance', 'period.close', { ...checks, note: 'Again' })(r.env, r.now))).code, 'ASKED')
    const x = await meet(r, act(r, m, 'owner', 'approval.decide', { id: a, accept: true, reason: 'Checked' }), act(r, m, 'controller', 'approval.decide', { id: a, accept: true, reason: 'Checked' })); assert.equal(x.second.code, 'done', x.codes.join()); assert.notEqual(x.first.code, 'done'); assert.equal((await one(r, "SELECT count(*) n FROM period WHERE entity=? AND ym='2026-12'", r.w[m].entity)).n, 1)
  })
  check('R052.1 R052.2', `${m}: a payment that meets the end of an order is never lost and never pays for released bottles`, async r => {
    const w = r.w[m], sku = w.sku.S02, expire: Act = (env, now) => sweep(env, now), order = async () => { const x = await r.web(m, [{ sku, qty: 1 }], {}, buyer), e = (await one(r, 'SELECT expires FROM orders WHERE id=?', x.o.id)).expires as number; return { ...x, id: x.o.id as string, expires: e } }
    const state = async (o: string) => { const x = await one(r, "SELECT state,pay,(SELECT count(*) FROM hold h WHERE h.order_id=o.id AND h.state IN ('held','picked')) held,(SELECT COALESCE(sum(amount),0) FROM tender t WHERE t.order_id=o.id) money FROM orders o WHERE id=?", o); return { ...x } as Row }, pay = (x: any, ref: string, k = key(), when?: number) => act(r, m, 'finance', 'tender.record', { order: x.id, kind: 'transfer', amount: x.q.total, reference: ref, evidence: 'provider_confirmed' }, k, when)
    const writes = (s: string) => /state=\?|order\.expire/.test(s) && s.includes('order.expire')
    // Paid in the last second, while the clean-up is about to end the order.
    let x = await order(), was = await r.free(sku); await at(r, new Date(x.expires + 500).toISOString()); let y = await meet(r, expire, pay(x, 'LAST-1', key(), x.expires - 500), writes); assert.equal(y.second.result!.state, 'confirmed'); let s = await state(x.id); assert.deepEqual([s.state, s.pay, s.held, s.money], ['open', 'paid', 1, x.q.total]); assert.equal(await r.free(sku), was)
    // The clean-up ends the order while the payment is being written. The clerk is told, and the second try keeps the money for review.
    x = await order(); was = await r.free(sku); await at(r, new Date(x.expires + 500).toISOString()); const k = key(); y = await meet(r, pay(x, 'LAST-2', k, x.expires - 500), expire); assert.equal(y.first.code, 'ORDER_CHANGED'); assert.equal((await state(x.id)).state, 'expired'); const again = await settle(pay(x, 'LAST-2', k)(r.env, r.now)); assert.equal(again.result?.state, 'review', again.code)
    s = await state(x.id); assert.deepEqual([s.state, s.held, s.money], ['expired', 0, x.q.total]); assert.equal(await r.free(sku), was + 1); const t = await one(r, "SELECT id FROM tender WHERE order_id=? AND state='review'", x.id); await r.dual(m, 'finance', 'owner', 'tender.return', { id: t.id, reference: 'BACK-22', reason: 'Order had ended' })
    // Late, but before the clean-up: money waits for a person, and the bottle stays with the order until then.
    x = await order(); await at(r, new Date(x.expires + 500).toISOString()); y = await meet(r, expire, pay(x, 'LAST-3'), writes); assert.equal(y.second.result!.state, 'review'); s = await state(x.id); assert.deepEqual([s.state, s.held, s.money], ['open', 1, x.q.total]); await sweep(r.env, r.now + 1000); assert.equal((await state(x.id)).state, 'open')
    // The same bank message arrives twice.
    x = await order(); y = await meet(r, pay(x, 'LAST-4'), pay(x, 'LAST-4')); assert.equal(y.codes.filter(c => c === 'done').length, 1, y.codes.join()); assert.equal((await state(x.id)).money, x.q.total)
    // The buyer cancels while the payment is written, both ways.
    const drop = (z: Row): Act => (env, now) => cancel(env, { secret: z.secret }, now); x = await order(); y = await meet(r, pay(x, 'LAST-5'), drop(x)); assert.deepEqual(y.codes, ['ORDER_CHANGED', 'done']); x = await order(); y = await meet(r, drop(x), pay(x, 'LAST-6')); assert.deepEqual(y.codes, ['ORDER_CHANGED', 'done']); assert.equal((await state(x.id)).pay, 'paid'); await steady(r)
  })
  check('R061.2', `${m}: collecting, cancelling and packing one order do not cross`, async r => {
    fresh(r); const ready = async () => { const x = await paid(r, m); await r.pick(m, x.o.id); return { ...x, id: x.o.id as string, code: (await lookup(r, x.secret)).pickup as string } }
    for (const order of both) { const x = await ready(), k: Record<string, Act> = { a: act(r, m, 'cashier', 'order.collect', { code: x.code }), b: act(r, m, 'manager', 'order.cancel', { id: x.id, reason: 'Not wanted' }) }, y = await meet(r, k[order[0]], k[order[1]]); assert.equal(y.codes.filter(c => c === 'done').length, 1, y.codes.join()); clear(y.codes); const o = await one(r, "SELECT state,(SELECT sum(fulfilled) FROM order_line WHERE order_id=o.id) out FROM orders o WHERE id=?", x.id); assert.equal(o.state === 'cancelled', o.out === 0, JSON.stringify(o)) }
    // A recall stops the lot while the bottle is handed over.
    const x = await ready(), lot = (await one(r, 'SELECT lot FROM hold WHERE order_id=?', x.id)).lot, y = await meet(r, act(r, m, 'cashier', 'order.collect', { code: x.code }), act(r, m, 'safety', 'recall.open', { lot, reason: 'Loose cap' })); assert.equal(y.second.code, 'done'); assert.notEqual(y.first.code, 'done', 'a recalled bottle left the store'); clear(y.codes); await steady(r)
  })
  check('R056.1', `${m}: a till is counted while a cash sale goes through`, async r => {
    fresh(r); const w = r.w[m], shift = (await r.do(m, 'cashier', 'shift.open', { till: w.till, float: 0 })).id, sku = w.sku.S02, total = (await r.view(m, 'cashier', 'price', { lines: JSON.stringify([{ sku, qty: 1 }]) })).total, sell = () => act(r, m, 'cashier', 'pos.sale', { shift, lines: [{ sku, qty: 1 }], expect: total, tenders: [{ kind: 'cash', amount: total }] })
    const x = await meet(r, act(r, m, 'cashier', 'shift.close', { shift, counted: 0 }), sell()); assert.equal(x.second.code, 'done'); if (x.first.code === 'done') { const s = await one(r, 'SELECT expected FROM shift WHERE id=?', shift); assert.equal(s.expected, total, 'the count missed a sale') } else { clear(x.codes); assert.equal((await one(r, 'SELECT state FROM shift WHERE id=?', shift)).state, 'open') }
    if (x.first.code !== 'done') { const y = await meet(r, sell(), act(r, m, 'cashier', 'shift.close', { shift, counted: total })); assert.equal(y.second.code, 'done'); assert.notEqual(y.first.code, 'done', 'a sale went into a counted till'); clear(y.codes) } await steady(r)
  })
  for (const [moment, together] of [['when it is about to write', meet], ['when it has only begun', meetEarly]] as const) check('R050.2', `${m}: a request sent twice gives the same answer twice, also when the second finishes ${moment}`, async r => {
    fresh(r); const w = r.w[m], sku = w.sku.S02, wrong: string[] = [], twice = async (name: string, who: string, op: string, input: Row) => { const k = key(), x = await together(r, act(r, m, who, op, input, k), act(r, m, who, op, input, k)); assert.equal(x.second.code, 'done', name); if (x.first.code !== 'done') wrong.push(`${name}: ${x.first.code}`); else if (x.first.result?.id !== x.second.result?.id) wrong.push(name + ': another result') }
    const shift = (await r.do(m, 'cashier', 'shift.open', { till: w.till, float: 0 })).id, total = (await r.view(m, 'cashier', 'price', { lines: JSON.stringify([{ sku, qty: 1 }]) })).total, sale = { shift, lines: [{ sku, qty: 1 }], expect: total, tenders: [{ kind: 'cash', amount: total }] }
    await twice('sale at the till', 'cashier', 'pos.sale', sale); const a = await r.web(m, [{ sku, qty: 1 }], {}, buyer); await twice('payment', 'finance', 'tender.record', { order: a.o.id, kind: 'transfer', amount: a.q.total, reference: 'TWICE-1', evidence: 'provider_confirmed' }); await r.pick(m, a.o.id)
    await twice('collection', 'cashier', 'order.collect', { code: (await lookup(r, a.secret)).pickup }); const line = (await one(r, 'SELECT id FROM order_line WHERE order_id=?', a.o.id)).id, lot = (await one(r, 'SELECT lot FROM hold WHERE order_id=?', a.o.id)).lot, back = await r.do(m, 'cashier', 'rma.open', { order: a.o.id, line, qty: 1, reason: 'Unwanted', seal: 'sealed' })
    await twice('return', 'warehouse', 'rma.receive', { id: back.id, lot, location: w.store, seal: 'sealed' }); const b = await paid(r, m); await twice('cancellation', 'manager', 'order.cancel', { id: b.o.id, reason: 'Not wanted' }); const t = await one(r, 'SELECT id,amount FROM tender WHERE order_id=?', b.o.id), ask = (await r.do(m, 'care', 'refund.request', { order: b.o.id, tender: t.id, amount: t.amount, reason: 'Cancelled' })).pending
    await twice('approval', 'finance', 'approval.decide', { id: ask, accept: true, reason: 'Checked' }); await twice('refund', 'finance', 'refund.confirm', { id: (await one(r, 'SELECT id FROM refund WHERE order_id=?', b.o.id)).id, outcome: 'confirmed', reference: 'TWICE-2' })
    for (let n = await r.free(sku); n > 1; n = await r.free(sku)) await r.web(m, [{ sku, qty: Math.min(9, n - 1) }]); await twice('sale of the last bottle', 'cashier', 'pos.sale', sale); await twice('till count', 'cashier', 'shift.close', { shift, counted: total * 2 }); await steady(r)
    assert.deepEqual(wrong, [], 'the work was done once, but one of the two answers says it was refused')
  })
  check('R050.2', `${m}: only the same request of the same person gets the first answer`, async r => {
    fresh(r); const w = r.w[m], pay = (x: any, who: string, k: string, amount = x.q.total) => act(r, m, who, 'tender.record', { order: x.o.id, kind: 'transfer', amount, reference: 'SAME-' + x.o.id, evidence: 'provider_confirmed' }, k)
    for (const together of [meet, meetEarly]) {
      const x = await r.web(m, [{ sku: w.sku.S02, qty: 1 }], {}, buyer), k = key(), y = await together(r, pay(x, 'finance', k, x.q.total - 1), pay(x, 'finance', k)); assert.equal(y.second.code, 'done'); assert.notEqual(y.first.code, 'done', 'a changed amount under the same key was answered as if done')
      const a = await r.web(m, [{ sku: w.sku.S02, qty: 1 }], {}, buyer), n = key(), z = await together(r, pay(a, 'manager', n), pay(a, 'finance', n)); assert.equal(z.second.code, 'done'); assert.notEqual(z.first.result?.id, z.second.result!.id, 'one person got the answer of another'); assert.equal((await one(r, "SELECT COALESCE(sum(amount),0) n FROM tender WHERE order_id=? AND state='confirmed'", a.o.id)).n, a.q.total)
    } await steady(r)
  })
  check('R050.2 R050.1', `${m}: a buyer's order for the last bottle, sent twice at once, gives the same order twice`, async r => {
    const w = r.w[m], sku = w.sku.S02; for (let n = await r.free(sku); n > 1; n = await r.free(sku)) await r.web(m, [{ sku, qty: Math.min(9, n - 1) }]); const q = await quote(r.env, { market: m, location: w.store, lines: [{ sku, qty: 1 }], fulfil: 'pickup' }, '8.8.8.8', r.now), body = { quote: q.id, secret: 'd'.repeat(48), total: q.total, lang: 2 }, send: Act = (env, now) => submit(env, body, '8.8.8.9', now)
    const x = await meet(r, send, send, s => /INSERT INTO orders/.test(s)); assert.deepEqual(x.codes, ['done', 'done']); assert.equal(x.first.result!.id, x.second.result!.id); assert.equal(await r.free(sku), 0); await steady(r)
  })
}
check('R103.1', 'one refill finished by two people uses the stock once, and never from a lot that is held meanwhile', async r => {
  fresh(r); const { store, sku } = r.w.ID, src = (await r.do('ID', 'warehouse', 'lot.receive', { location: store, sku: sku.R01, code: 'RF-FREE', ownership: 'own', unit_cost: 0, expiry: '2028-01-01', good: 500, damaged: 0 })).id
  await r.approve('ID', 'studio', 'safety', 'lotfile', src, { batch: 'B', quality: 'pass', retention_sample: 'S', packaging_copy: '1', documents: ['x'] }); await r.do('ID', 'safety', 'lot.release', { id: src, reason: 'x' })
  await r.approve('ID', 'manager', 'safety', 'refill', sku.S01, { market: 'ID', manufacturer_ok: true, process: 'x', safety_ok: true, location: store, evidence: ['x'], expires: '2027-06-01' })
  const left = async () => (await one(r, "SELECT qty FROM stock WHERE lot=? AND bucket='available'", src)).qty, job = async () => (await r.do('ID', 'adviser', 'doc.save', { kind: 'refill_job', data: { sku: sku.S01, bottle_brand: 'own', bottle_ml: 30, condition: 'good', owner_confirmed: true, source_lot: src, bottle_lot: 'OLD', measured_ul: 30000, loss_ul: 0, inspection: 'pass' } })).id
  const finish = (id: string, who: string) => act(r, 'ID', who, 'refill.finish', { job: id, rev: 1, location: store, pass: true, reason: 'x' })
  const a = await job(), n = await left(), x = await meet(r, finish(a, 'adviser'), finish(a, 'manager')); assert.equal(x.second.code, 'done'); assert.equal(x.first.code, 'STALE'); assert.equal(await left(), n - 30)
  const b = await job(), y = await meet(r, finish(b, 'adviser'), act(r, 'ID', 'safety', 'lot.hold', { id: src, reason: 'Smell' })); assert.equal(y.second.code, 'done'); assert.equal(y.first.code, 'LOT_HELD'); assert.equal((await one(r, "SELECT sum(qty) n FROM stock WHERE lot=? AND bucket='consumed'", src)).n, 30); await steady(r)
})
check('R004.1', 'a paper that moves on while a colleague saves it does not fall back', async r => {
  fresh(r); const data = { topic: 'Broken cap', customer: '', location: r.w.ID.store, note: 'Call back', due: '2027-01-20' }, id = (await r.do('ID', 'care', 'doc.save', { kind: 'care', data })).id
  const x = await meet(r, act(r, 'ID', 'care', 'doc.save', { id, rev: 1, kind: 'care', data: { ...data, note: 'Called' } }), act(r, 'ID', 'manager', 'doc.move', { id, rev: 1, to: 'working', reason: 'Mine' })); assert.equal(x.second.code, 'done', x.codes.join()); assert.equal(x.first.code, 'STALE'); assert.equal((await one(r, 'SELECT state FROM doc WHERE id=?', id)).state, 'working')
})
check('R037.1', 'two people who save the contents of one set at once do not mix their lists', async r => {
  fresh(r); const { sku } = r.w.ID, save = (who: string, components: Row[]) => act(r, 'ID', who, 'recipe.save', { kit: sku.D01, components }), last = () => r.db.all('SELECT component,units FROM recipe WHERE kit=?1 AND edition=(SELECT max(edition) FROM recipe WHERE kit=?1)', sku.D01)
  const parts = await last(); assert(parts.length > 1); const x = await meet(r, save('studio', [{ sku: parts[0].component, units: 2 }]), save('buyer', [{ sku: parts[1].component, units: 3 }])); assert.equal(x.second.code, 'done', x.codes.join()); assert.equal(x.first.code, 'STALE'); assert.deepEqual((await last()).map(y => [y.component, y.units]), [[parts[1].component, 3]])
  assert.equal((await settle(save('studio', [{ sku: parts[0].component, units: 1 }, { sku: parts[0].component, units: 1 }])(r.env, r.now))).code, 'TWICE')
})
check('R066.1', 'an order file that a colleague rejects while it is applied takes in nothing more', async r => {
  fresh(r); const head = 'route,shop,order,line,listing,units,unit_amount,currency', rows = Array.from({ length: 5 }, (_, i) => `shopee-id,alpha,HALT-${i},1,I1,1,389000,IDR`), stage = async (more: string[]) => (await r.do('ID', 'channels', 'import.stage', { connection: r.w.ID.conn['shopee-id'], csv: [head, ...more].join('\n') + '\n' })).id as string
  const apply = (id: string): Act => (env, now) => applyImport(env, r.w.ID.who.channels, id, now), reject = (id: string) => act(r, 'ID', 'channels', 'import.reject', { id, reason: 'Wrong file' }), state = async (id: string) => (await one(r, 'SELECT state FROM import_batch WHERE id=?', id)).state, taken = async () => (await one(r, "SELECT count(*) n FROM ext_line WHERE ext_order LIKE 'HALT-%'")).n
  const a = await stage(rows), x = await meet(r, apply(a), reject(a)); assert.deepEqual(x.codes, ['IMPORT', 'done']); assert.equal(await taken(), 0); assert.equal(await state(a), 'rejected'); assert.equal((await one(r, "SELECT count(*) n FROM inbox WHERE state='review'")).n, 0, 'a rejected file leaves no order waiting')
  const b = await stage([rows[0]]), y = await meet(r, reject(b), apply(b)); assert.deepEqual(y.codes, ['IMPORT', 'done']); assert.equal(await state(b), 'applied'); assert.equal(await taken(), 1); await steady(r)
})
check('R066.1 R050.1', 'two lines of one product that are both short stay two cases', async r => {
  fresh(r); const w = r.w.ID, head = 'route,shop,order,line,listing,units,unit_amount,currency,variation,pickup_point,attribution,revision,status,deadline'
  const send = async (rows: string[]) => { const b = await r.do('ID', 'channels', 'import.stage', { connection: w.conn['shopee-id'], csv: [head, ...rows].join('\n') + '\n' }); return applyImport(r.env, w.who.channels, b.id, r.now) }, line = (n: number, units: number, rev = 1, status = 'new') => `shopee-id,alpha,GAP,${n},I1,${units},389000,IDR,,,,${rev},${status},`
  const stock = await one(r, "SELECT l.sku FROM listing l WHERE l.item='I1' AND l.connection=?", w.conn['shopee-id']); for (let n = await r.free(stock.sku); n > 0; n = await r.free(stock.sku)) await r.web('ID', [{ sku: stock.sku, qty: Math.min(9, n) }])
  await send([line(1, 2), line(2, 2), line(3, 1)]); const o = await one(r, "SELECT order_id id FROM ext_line WHERE ext_order='GAP'"), open = () => r.db.all("SELECT id,qty FROM oversell WHERE order_id=? AND state='open' ORDER BY qty,id", o.id), held = () => r.db.all("SELECT x.qty-x.cancelled due,COALESCE((SELECT sum(qty) FROM hold h WHERE h.line=x.id AND h.state='held'),0) held FROM order_line x JOIN ext_line e ON e.line=x.id WHERE x.order_id=? ORDER BY e.ext_line", o.id)
  assert.deepEqual((await open()).map(x => x.qty), [1, 2, 2]); await send([line(1, 2, 2, 'cancelled')]); assert.deepEqual((await open()).map(x => x.qty), [1, 2], 'a cancelled line closed the case of another'); assert.equal((await settle(act(r, 'ID', 'manager', 'order.unhold', { id: o.id, reason: 'x' })(r.env, r.now))).code, 'STILL_BLOCKED')
  const lot = (await r.do('ID', 'warehouse', 'lot.receive', { location: (await one(r, 'SELECT location FROM orders WHERE id=?', o.id)).location, sku: stock.sku, code: 'GAP-LOT', ownership: 'own', unit_cost: 100, expiry: '2028-01-01', good: 10, damaged: 0 })).id
  await r.approve('ID', 'studio', 'safety', 'lotfile', lot, { batch: 'B', quality: 'pass', retention_sample: 'S', packaging_copy: '1', documents: ['x'] }); await r.do('ID', 'safety', 'lot.release', { id: lot, reason: 'x' })
  const [small, big] = await open(), fix = (id: string, who = 'manager') => act(r, 'ID', who, 'oversell.resolve', { id, reason: 'Found' }), x = await meet(r, fix(big.id), fix(big.id, 'channels')); assert.equal(x.second.code, 'done'); assert.equal(x.first.code, 'OVERSELL'); assert.equal((await settle(fix(small.id)(r.env, r.now))).code, 'done')
  assert.deepEqual((await held()).map(x => [x.due, x.held]), [[0, 0], [2, 2], [1, 1]], 'each line got its own bottles'); assert.equal((await settle(act(r, 'ID', 'manager', 'order.unhold', { id: o.id, reason: 'x' })(r.env, r.now))).code, 'done'); await steady(r)
})
check('R103.1', 'two people who set the same hours of one adviser at once set them once', async r => {
  fresh(r); const w = r.w.ID, load = (who: string, starts: number[]) => act(r, 'ID', who, 'slot.load', { location: w.store, service: 'consultation', starts, minutes: 60, langs: '0', operator: w.who.adviser.staff, capacity: 1 }), H = 3600000, from = r.now + 9 * DAY
  const x = await meet(r, load('adviser', [from, from + H]), load('manager', [from + H / 2])); assert.equal(x.second.code, 'done'); assert.equal(x.first.code, 'STALE'); assert.equal((await one(r, "SELECT count(*) n FROM slot WHERE operator=? AND starts BETWEEN ? AND ?", w.who.adviser.staff, from, from + 2 * H)).n, 1)
  const again = await settle(load('adviser', [from, from + H * 2])(r.env, r.now)); assert.deepEqual(again.result, { set: 1, left: 1 })
})
check('R004.1', 'two answers to one doubled barcode: the first stands and the second is told', async r => {
  fresh(r); const { sku } = r.w.ID, value = '8990000999991', add = async (target: string) => (await r.do('ID', 'buyer', 'alias.add', { kind: 'barcode', value, target })).id, a = await add(sku.S01), b = await add(sku.S02), keep = (who: string, id: string) => act(r, 'ID', who, 'alias.resolve', { keep: id, reason: 'Checked' })
  const x = await meet(r, keep('buyer', a), keep('studio', b)); assert.equal(x.second.code, 'done'); assert.equal(x.first.code, 'STALE'); assert.deepEqual((await r.db.all('SELECT id FROM alias WHERE value=? AND state=\'active\'', value)).map(y => y.id), [b])
})
check('R005.1', 'a customer who writes in the profile while it is erased leaves nothing behind', async r => {
  fresh(r); const w = r.w.ID
  for (const [n, body] of [{ action: 'rename', name: 'Ayu Lestari' }, { action: 'save', note: 'For my sister Dewi' }, { action: 'ask', topic: 'other', note: 'Call me, Ayu' }].entries()) {
    const x = await r.web('ID', [{ sku: w.sku.S02, qty: 1 }], {}, { ...buyer, contact: `ayu${n}@example.test` }), secret = x.secret as string, id = (await one(r, 'SELECT customer FROM orders WHERE id=?', x.o.id)).customer, slug = (await one(r, 'SELECT slug FROM scent WHERE entity=? AND state=\'published\'', w.entity)).slug
    await profile(r.env, { secret, action: 'consent', purpose: 'journal', channel: 'none', grant: true }, r.now)
    const y = await meet(r, (env, now) => profile(env, { secret, ...body, ...(body.action === 'save' ? { slug } : {}) }, now), act(r, 'ID', 'care', 'customer.erase', { id, basis: 'Asked by phone' })); assert.equal(y.second.code, 'done', y.codes.join()); assert.equal(y.first.code, 'PROFILE')
    assert.equal((await one(r, 'SELECT name FROM customer WHERE id=?', id)).name, ''); assert.equal((await one(r, "SELECT count(*) n FROM wear_note WHERE customer=? AND note<>''", id)).n, 0); assert.equal((await one(r, "SELECT count(*) n FROM doc WHERE kind='care' AND data LIKE '%Ayu%'")).n, 0)
  }
})
