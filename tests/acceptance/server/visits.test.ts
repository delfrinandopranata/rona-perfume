// A visitor booked by staff, an arrival taken back, and the names a person sees in approvals.
import { assert, check, hire, refusal } from '../lib/platform.ts'
import type { Rig, Row } from '../lib/platform.ts'
import { act, meet } from '../lib/meet.ts'
import * as pub from '../../../platform/server/public.ts'

type M = 'ID' | 'MY'
let hour = 0
/** Each at an hour of its own, because nobody receives two visits at once. */
const slot = async (r: Rig, m: M, capacity: number, location = r.w[m].store, by = 'manager') => (await r.do(m, by, 'slot.save', { location, service: 'consultation', starts: r.now + 7200000 + hour++ * 3600000, langs: '0,2', operator: r.w[m].who.adviser.staff, capacity })).id as string
const other = async (r: Rig, m: M) => r.w[m].second ?? (await r.do(m, 'owner', 'location.save', { name: 'Second store', kind: 'store', tz: m === 'MY' ? 'Asia/Kuala_Lumpur' : 'Asia/Jakarta' })).id as string

for (const m of ['ID', 'MY'] as M[]) {
  check('R101.1 R101.2', `${m}: staff, colleagues and the web share the last place, and only a cancellation frees it`, async r => {
    const row = async (s: string) => (await r.db.one('SELECT s.booked,(SELECT count(*) FROM booking WHERE slot=s.id AND state<>\'cancelled\') held FROM slot s WHERE s.id=?', s))!, web = (s: string, n: string) => pub.book(r.env, { slot: s, name: 'Web', secret: n.repeat(48) }, '1.2.3.' + n.charCodeAt(0), r.now)
    const a = await slot(r, m, 1), x = await meet(r, act(r, m, 'adviser', 'booking.make', { slot: a, name: 'One' }), act(r, m, 'manager', 'booking.make', { slot: a, name: 'Two' })); assert.equal(x.codes.filter(c => c === 'done').length, 1, String(x.codes)); assert.deepEqual(await row(a), { booked: 1, held: 1 })
    const b = await slot(r, m, 1), y = await meet(r, act(r, m, 'adviser', 'booking.make', { slot: b, name: 'One' }), () => web(b, 'b')); assert.equal(y.codes.filter(c => c === 'done').length, 1, String(y.codes)); assert.deepEqual(await row(b), { booked: 1, held: 1 })
    const c = await slot(r, m, 1), id = (await r.do(m, 'care', 'booking.make', { slot: c, name: 'Guest' })).id
    // An arrival keeps its place, and taking it back keeps it too, also when two people do it at once.
    await r.do(m, 'adviser', 'booking.attend', { id }); assert.notEqual(await refusal(r.do(m, 'adviser', 'booking.cancel', { id, reason: 'Arrived already' })), 'ACCEPTED'); assert.notEqual(await refusal(web(c, 'c')), 'ACCEPTED')
    const z = await meet(r, act(r, m, 'adviser', 'booking.attend', { id, undo: true }), act(r, m, 'manager', 'booking.attend', { id, undo: true })); assert.equal(z.codes.filter(k => k === 'done').length, 1); assert.deepEqual(await row(c), { booked: 1, held: 1 }); assert.notEqual(await refusal(web(c, 'd')), 'ACCEPTED')
    const v = await meet(r, act(r, m, 'adviser', 'booking.attend', { id }), act(r, m, 'manager', 'booking.cancel', { id, reason: 'Called off' })); assert.equal(v.codes.filter(k => k === 'done').length, 1); const now = await row(c); assert.equal(now.booked, now.held)
    if (now.booked) { await r.do(m, 'adviser', 'booking.attend', { id, undo: true }); await r.do(m, 'adviser', 'booking.cancel', { id, reason: 'Called off' }) } assert.deepEqual(await row(c), { booked: 0, held: 0 }); assert.notEqual(await refusal(r.do(m, 'adviser', 'booking.attend', { id, undo: true })), 'ACCEPTED', 'a cancelled visit is not an arrival'); await web(c, 'e'); assert.equal((await row(c)).booked, 1)
  })
  check('R006.3', `${m}: visits of another store are not booked, marked or taken back`, async r => {
    const far = await other(r, m), bad: string[] = []; for (const role of ['adviser', 'manager', 'care'] as const) await hire(r, m, 'far-' + role, [[role, far]])
    const s = await slot(r, m, 3), id = (await r.do(m, 'adviser', 'booking.make', { slot: s, name: 'Guest' })).id, foreign = m === 'ID' ? 'MY' : 'ID'
    for (const role of ['adviser', 'manager', 'care']) { if (await refusal(r.do(m, 'far-' + role, 'booking.make', { slot: s, name: 'X' })) === 'ACCEPTED') bad.push(role + ' books'); if (JSON.stringify(await r.view(m, 'far-' + role, 'visits')).includes(id)) bad.push(role + ' sees') }
    for (const role of ['adviser', 'manager']) for (const undo of [false, true]) { if (undo) await r.do(m, 'adviser', 'booking.attend', { id }); if (await refusal(r.do(m, 'far-' + role, 'booking.attend', { id, undo })) === 'ACCEPTED') bad.push(`${role} attends ${undo}`); if (await refusal(r.do(foreign, role, 'booking.attend', { id, undo })) === 'ACCEPTED') bad.push(`other seller attends ${undo}`); if (undo) await r.do(m, 'adviser', 'booking.attend', { id, undo }) }
    for (const role of ['cashier', 'warehouse', 'finance']) if (await refusal(r.do(m, role, 'booking.make', { slot: s, name: 'X' })) === 'ACCEPTED') bad.push(role + ' books'); assert.deepEqual(bad, [])
  })
  check('R006.1 R006.3', `${m}: approvals show a person no order, product cost or store beyond their own work`, async r => {
    const w = r.w[m], far = await other(r, m), bad: string[] = []; for (const role of ['manager', 'finance', 'cashier'] as const) await hire(r, m, 'far-' + role, [[role, far]])
    const s = await r.sale(m, w.sku.S01), o = await r.view(m, 'cashier', 'order', { id: s.id }), pay = o.tenders[0], back = await r.do(m, 'cashier', 'rma.open', { order: s.id, line: o.lines[0].id, qty: 1, reason: 'Private remark', seal: 'sealed' }); await r.do(m, 'cashier', 'rma.receive', { id: back.id, lot: w.lot.S01, location: w.store, seal: 'sealed' })
    const seen = async (who: string) => (await r.view(m, who, 'approvals')).items as Row[], input = (reason: string) => ({ order: s.id, tender: pay.id, amount: pay.amount, rma: back.id, reason }), p = (await r.do(m, 'cashier', 'refund.request', input('Damaged'))).pending
    assert.equal((await seen('manager')).find(a => a.id === p)?.names[s.id], o.number, 'the approver of the store sees the number'); for (const who of ['far-manager', 'far-finance', 'far-cashier', 'warehouse', 'adviser']) if ((await seen(who)).some(a => a.id === p)) bad.push(who + ' sees the refund of another store')
    // Someone of the other store names the order in a request of their own: refused, or at least without its number.
    for (const who of ['far-cashier', 'far-manager']) { const c = await refusal(r.do(m, who, 'refund.request', input('Damaged'))), t = JSON.stringify(await seen(who)); if (t.includes(o.number) || t.includes('Private remark')) bad.push(`${who} learns the order through a request (${c})`) }
    const c = await refusal(r.do(m, 'far-manager', 'switch.set', { scope: 'sku', target: w.sku.S01, state: 'open', reason: s.id, evidence: back.id })), t = JSON.stringify(await seen('far-manager')); if (t.includes(o.number) || t.includes('Private remark')) bad.push(`far-manager learns the order by naming it as a reason (${c})`)
    // A company-wide request is for people who work for the whole company.
    const sheet = await r.do(m, 'buyer', 'onboard.stage', { kind: 'opening', rows: [{ key: 'v1', sku: (await r.db.one('SELECT code FROM sku WHERE id=?', w.sku.S01))!.code, lot: 'V-1', qty: 3, unit_cost: 98765 }] }), q = (await r.do(m, 'buyer', 'onboard.apply', { id: sheet.id, rows: 1, worth: 296295, location: w.store })).pending; w.who['far-finance'].stepUp = r.now + 300000
    const f = (await seen('far-finance')).find(a => a.id === q), said = await refusal(r.do(m, 'far-finance', 'approval.decide', { id: q, accept: true, reason: 'Checked' })); if (said === 'ACCEPTED') bad.push('far-finance approves for the whole company'); if (f) bad.push(`far-finance sees the opening stock of another store, worth ${f.summary.worth}, can=${f.can}, answer ${said}`)
    for (const who of ['warehouse', 'cashier', 'adviser', 'manager']) if ((await seen(who)).some(a => a.id === q)) bad.push(who + ' sees the worth of opening stock')
    const foreign = m === 'ID' ? 'MY' : 'ID'; if (JSON.stringify(await r.view(foreign, 'owner', 'approvals')).includes(s.id)) bad.push('the other seller'); assert.deepEqual(bad, [])
  })
}
