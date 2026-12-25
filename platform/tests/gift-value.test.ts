// R099: digital gift value needs finance and the owner before it exists, and is owed until it is used.
import assert from 'node:assert/strict'
import { after, before, test } from 'node:test'
import * as pub from '../server/public.ts'
import type { Row } from '../server/core.ts'
import { iso, open, refuses } from './rig.ts'
import type { Rig } from './rig.ts'

let t: Rig, sh = '', doc = ''
const DAY = 86400000, owed = () => t.account('ID', 'gift_liability'), terms = (o: Row = {}) => ({ legal_treatment: 'Example legal treatment', accounting_treatment: 'Liability until used', refund_rule: 'Unused value goes back the way it was paid', amounts: [{ amount: 250000 }, { amount: 500000 }], valid_days: 365, evidence: ['Example memo'], expires: iso(t.now + 300 * DAY), ...o })
const sell = (amount = 500000, o: Row = {}, key?: string) => t.do('ID', 'cashier', 'gift_value.sell', { shift: sh, amount, kind: 'cash', ...o }, key), code = async (id: string) => (await t.view('ID', 'cashier', 'gift_code', { id })).code as string
const total = async (qty = 1) => (await t.view('ID', 'cashier', 'price', { lines: JSON.stringify([{ sku: t.w.ID.sku.S01, qty }]) })).total as number
const buy = async (tenders: Row[], o: Row = {}, who = 'cashier') => t.do('ID', who, 'pos.sale', { shift: sh, lines: [{ sku: t.w.ID.sku.S01, qty: 1 }], expect: await total(), tenders, ...o }), left = async (c: string) => (await t.do('ID', 'cashier', 'gift_value.check', { code: c })).balance as number
before(async () => { t = await open(); sh = (await t.do('ID', 'cashier', 'shift.open', { till: t.w.ID.till, float: 1000000 })).id }); after(() => t.close())

test('R099 nothing is sold, used or shown until finance and the owner have both signed', async () => {
  const shown = async () => { const text = JSON.stringify([await pub.catalogue(t.env, 'ID', t.now), (await t.view('ID', 'cashier', 'till')).gift]); return /gift_value|digital_value|250000/.test(text) }
  await refuses(sell(), 'GIFT_NOT_APPROVED'); await refuses(buy([{ kind: 'gift_value', amount: await total(), code: 'A'.repeat(20) }]), 'GIFT_NOT_APPROVED'); assert.equal(await shown(), false)
  await refuses(t.do('ID', 'owner', 'doc.save', { kind: 'digital_value', subject: '', data: terms() }), 'FORBIDDEN'); await refuses(t.do('ID', 'manager', 'doc.save', { kind: 'digital_value', subject: '', data: terms() }), 'FORBIDDEN')
  const bare = await t.do('ID', 'finance', 'doc.save', { kind: 'digital_value', subject: '', data: terms({ evidence: [] }) }), go = (who: string, id: string, to: string) => t.do('ID', who, 'doc.move', { id, rev: 1, to, reason: 'Checked' })
  await go('finance', bare.id, 'review'); await refuses(go('owner', bare.id, 'approved'), 'EVIDENCE')
  doc = (await t.do('ID', 'finance', 'doc.save', { kind: 'digital_value', subject: '', data: terms() })).id; await go('finance', doc, 'review'); await refuses(sell(), 'GIFT_NOT_APPROVED')
  await refuses(go('finance', doc, 'approved'), 'FORBIDDEN'); await go('owner', doc, 'approved'); assert.deepEqual((await t.view('ID', 'cashier', 'till')).gift, { amounts: [250000, 500000] })
  const my = (await t.do('MY', 'cashier', 'shift.open', { till: t.w.MY.till, float: 0 })).id; await refuses(t.do('MY', 'cashier', 'gift_value.sell', { shift: my, amount: 250000, kind: 'cash' }), 'GIFT_NOT_APPROVED')
})
test('R099 the money is owed when sold and becomes revenue only with a sale', async () => {
  const revenue = await t.account('ID', 'revenue'), key = 'gift-sale-replay-1', g = await sell(500000, {}, key), c = await code(g.id), price = await total()
  assert.equal((await sell(500000, {}, key)).id, g.id); assert.equal(await owed(), -500000); assert.equal(await t.account('ID', 'revenue'), revenue); await refuses(sell(123), 'GIFT_AMOUNT'); assert(price < 500000)
  const s = await buy([{ kind: 'gift_value', amount: price, code: c.toLowerCase().match(/.{4}/g)!.join(' ') }]); assert.equal(await owed(), price - 500000); assert(await t.account('ID', 'revenue') < revenue); assert.equal(await t.account('ID', 'deposits'), 0)
  assert.equal(await left(c), 500000 - price); await refuses(buy([{ kind: 'gift_value', amount: price, code: c }]), 'GIFT_BALANCE')
  const rest = 500000 - price; await refuses(buy([{ kind: 'gift_value', amount: rest, code: c }, { kind: 'gift_value', amount: price - rest, code: c }]), 'GIFT_BALANCE'); assert.equal(await left(c), rest)
  await buy([{ kind: 'gift_value', amount: rest, code: c }, { kind: 'cash', amount: price - rest }]); assert.equal(await owed(), 0); await refuses(t.view('ID', 'cashier', 'gift_code', { id: g.id }), 'GIFT_CODE')
  const trail = JSON.stringify([await t.db.all('SELECT * FROM audit'), await t.db.all('SELECT * FROM idem'), await t.db.all('SELECT * FROM tender'), await t.db.all('SELECT * FROM gift_value')]); assert(!trail.toUpperCase().includes(c)); assert(!trail.toUpperCase().includes(c.match(/.{4}/g)!.join(' ')))
  assert(!(await t.view('ID', 'finance', 'tenders')).unbanked.some((x: Row) => x.kind === 'gift_value')); assert.equal((await t.view('ID', 'manager', 'order', { id: s.id })).tenders[0].kind, 'gift_value'); await t.balanced()
})
test('R099 two tills cannot spend the same value twice', async () => {
  const c = await code((await sell()).id), price = await total(), pay = [{ kind: 'gift_value', amount: price, code: c }], r = await Promise.allSettled([buy(pay), buy(pay), buy(pay)])
  assert.equal(r.filter(x => x.status === 'fulfilled').length, 1); assert.equal(await left(c), 500000 - price); await t.balanced()
})
test('R099 a returned item puts its value back on the same gift, even after it ended', async () => {
  const c = await code((await sell()).id), price = await total(), s = await buy([{ kind: 'gift_value', amount: price, code: c }]), o = await t.view('ID', 'manager', 'order', { id: s.id }), before = await owed()
  await t.db.batch([t.db.q('UPDATE gift_value SET expires=? WHERE id=(SELECT gift FROM gift_value_entry WHERE ref=?)', t.now - 1, o.tenders[0].id)]); await refuses(buy([{ kind: 'gift_value', amount: 1000, code: c }, { kind: 'cash', amount: price - 1000 }]), 'GIFT_EXPIRED')
  const back = await t.do('ID', 'manager', 'rma.open', { order: s.id, line: o.lines[0].id, qty: 1, reason: 'Wrong scent', seal: 'sealed' }); await t.do('ID', 'manager', 'rma.receive', { id: back.id, lot: t.w.ID.lot.S01, location: t.w.ID.store, seal: 'sealed' })
  const refund = await t.dual('ID', 'manager', 'finance', 'refund.request', { order: s.id, tender: o.tenders[0].id, amount: price, rma: back.id, reason: 'Wrong scent' }); await t.do('ID', 'manager', 'refund.confirm', { id: refund.id, outcome: 'confirmed' }); await refuses(t.do('ID', 'manager', 'refund.confirm', { id: refund.id, outcome: 'confirmed' }), 'REFUND')
  assert.equal(await left(c), 500000); assert.equal(await owed(), before - price); assert.equal((await t.do('ID', 'cashier', 'gift_value.check', { code: c })).usable, true); await t.balanced()
})
test('R099 unused value goes back the way it was paid, once, with a second person', async () => {
  const g = await sell(250000), c = await code(g.id), before = await owed(), cash = await t.account('ID', 'cash'), give = (id: string, o: Row = {}) => t.dual('ID', 'cashier', 'manager', 'gift_value.cancel', { id, shift: sh, reason: 'Bought by mistake', ...o })
  await give(g.id); assert.equal(await owed(), before + 250000); assert.equal(await t.account('ID', 'cash'), cash - 250000); assert.equal(await left(c), 0); await refuses(give(g.id), 'GIFT_USED')
  const b = await sell(250000, { kind: 'transfer', reference: 'GV-REF-1' }); await refuses(sell(250000, { kind: 'transfer', reference: 'GV-REF-1' }), 'DUPLICATE'); await refuses(give(b.id), 'REFERENCE_REQUIRED'); await give(b.id, { reference: 'GV-BACK-1' }); assert.equal(await owed(), before + 250000)
  const used = await sell(), d = await code(used.id); await buy([{ kind: 'gift_value', amount: await total(), code: d }]); await refuses(give(used.id), 'GIFT_USED')
})
test('R099 a discount waiting for approval never stores a gift code', async () => {
  const c = await code((await sell()).id), price = await total(); await refuses(buy([{ kind: 'gift_value', amount: price - 1000, code: c }], { expect: price - 1000, discount: 1000, reason: 'Damaged box' }), 'GIFT_DISCOUNT'); assert(!JSON.stringify(await t.db.all('SELECT input FROM approval')).includes(c))
})
test('R099 a suspended approval stops selling and use, and the money can still go back', async () => {
  const g = await sell(250000), c = await code(g.id), price = await total(); await t.do('ID', 'owner', 'doc.move', { id: doc, rev: 1, to: 'suspended', reason: 'Rule changed' })
  await refuses(sell(), 'GIFT_NOT_APPROVED'); await refuses(buy([{ kind: 'gift_value', amount: price, code: c }]), 'GIFT_NOT_APPROVED'); assert.deepEqual((await t.view('ID', 'cashier', 'till')).gift, { amounts: [] }); assert.equal((await t.do('ID', 'cashier', 'gift_value.check', { code: c })).usable, false)
  await t.dual('ID', 'cashier', 'manager', 'gift_value.cancel', { id: g.id, shift: sh, reason: 'Stopped' }); const seen = (await t.view('ID', 'manager', 'approvals')).items.find((x: any) => x.op === 'gift_value.cancel' && x.summary.reason === 'Stopped'); assert.equal(seen.summary.amount, (await t.db.one('SELECT value FROM gift_value WHERE id=?', g.id))!.value); assert.ok(seen.names[sh] && seen.summary.kind); const m = (await t.view('ID', 'finance', 'membership')).gift; assert.equal(m.approved, false); assert.equal(m.owed, -await owed()); assert.equal(m.sold - m.used - m.cancelled, m.owed)
  const x = await t.do('ID', 'cashier', 'shift.close', { shift: sh, counted: (await t.db.one("SELECT 1000000+COALESCE((SELECT sum(amount) FROM tender WHERE shift=?1 AND kind='cash' AND state='confirmed'),0)-(SELECT sum(amount) FROM cash_move WHERE shift=?1) n", sh))!.n }); assert.equal(x.state, 'sealed'); await t.balanced()
})
