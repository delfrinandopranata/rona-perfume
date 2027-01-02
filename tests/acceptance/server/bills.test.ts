// A supplier invoice is a bill with a day to pay it. One bank line pays it, once and in full.
import { DAY } from '../../../platform/server/core.ts'
import { closeMonths } from '../../../platform/tools/archive.ts'
import { assert, check, hire, key, refusal } from '../lib/platform.ts'
import type { Rig, Row } from '../lib/platform.ts'
import { act, meet } from '../lib/meet.ts'

type M = 'ID' | 'MY'
let n = 0
const today = (r: Rig, days = 0) => new Date(r.now + days * DAY + 7 * 3600000).toISOString().slice(0, 10)
const line = async (r: Rig, m: M, amount: number, day = today(r)) => { const reference = 'SUP-' + ++n; await r.do(m, 'finance', 'bank.import', { account: 'MAIN', rows: [{ reference, amount, day }] }); return (await r.db.one('SELECT id FROM bank_entry WHERE entity=? AND reference=?', r.w[m].entity, reference))!.id as string }
/** An order whose goods have arrived. */
async function arrived(r: Rig, m: M, qty = 3, unit_cost = 1000, supplier = r.w[m].doc['supplier.ember']) {
  const w = r.w[m], sku = 'P01', po = (await r.do(m, 'buyer', 'po.save', { supplier, lines: [{ sku: w.sku[sku], ordered: qty, unit_cost }] })).id as string
  await r.do(m, 'warehouse', 'lot.receive', { location: w.store, sku: w.sku[sku], code: 'BILL-' + ++n, po, ownership: 'purchased', expiry: '2028-12-31', good: qty, damaged: 0 }); return po
}
/** A second supplier of the same partner brand. */
const second = (r: Rig, m: M) => { const house = r.w[m].house.ember; return r.approve(m, 'buyer', 'finance', 'supplier', house, { legal_name: 'Second Example', house, markets: [m], channels: ['*'], contact: 'Fictional', copy_rights: true, evidence: ['Example'], expires: '2027-11-01' }) }
const bill = async (r: Rig, m: M, po: string, amount: number, more: Row = {}) => (await r.do(m, 'finance', 'po.invoice', { po, number: 'INV-' + ++n, amount, ...more })).id as string
const pay = (r: Rig, m: M, bank: string, bills: string[], more: Row = {}, who = 'finance') => r.do(m, who, 'bank.book', { bank, as: 'supplier', bills, ...more })
const open = async (r: Rig, m: M) => ((await r.view(m, 'finance', 'purchasing')).bills as Row[]), ids = async (r: Rig, m: M) => (await open(r, m)).map(b => b.id as string), state = async (r: Rig, id: string) => (await r.db.one('SELECT state FROM bank_entry WHERE id=?', id))!.state

for (const m of ['ID', 'MY'] as M[]) {
  const other = m === 'ID' ? 'MY' : 'ID'
  check('R026.2 R109.2', `${m}: an invoice becomes a bill with its day, and one bank line clears what is owed`, async r => {
    const start = await r.account(m, 'payable:supplier'), bank = await r.account(m, 'bank'), po = await arrived(r, m); assert.equal(await r.account(m, 'payable:supplier') - start, -3000)
    const late = await bill(r, m, po, 1000, { due: today(r, -2) }), b = await bill(r, m, po, 2000, { due: today(r, 9) }), none = await bill(r, m, po, 5); assert.equal(await r.account(m, 'payable:supplier') - start, -3000, 'the goods were booked when they came, the paper adds nothing')
    const list = await open(r, m); assert.deepEqual(list.map(x => [x.id, x.due, x.amount]), [[late, today(r, -2), 1000], [none, null, 5], [b, today(r, 9), 2000]]); await r.do(m, 'finance', 'po.invoice_fix', { id: none, amount: 0, reason: 'Not ours' }); assert.deepEqual(await ids(r, m), [late, b])
    const l = await line(r, m, -3000); await pay(r, m, l, [late, b]); assert.deepEqual(await ids(r, m), []); assert.equal(await state(r, l), 'matched'); assert.equal(await r.account(m, 'payable:supplier'), start); assert.equal(await r.account(m, 'bank') - bank, -3000); await r.balanced()
  })
  check('R109.1 R060.2', `${m}: a bill is paid in full and once, and a refused payment changes nothing`, async r => {
    const po = await arrived(r, m), a = await bill(r, m, po, 1000), b = await bill(r, m, po, 700), theirs = await bill(r, m, await arrived(r, m, 1, 1000, await second(r, m)), 1000), was = [await r.account(m, 'bank'), await r.account(m, 'payable:supplier')], bad: string[] = [], l = await line(r, m, -1000), back = await line(r, m, 1000), both = await line(r, m, -2000)
    for (const [what, bank, bills, more] of [['less', l, [b]], ['more', l, [a, b]], ['money that came in', back, [a]], ['two suppliers', both, [a, theirs]], ['the same bill twice', both, [a, a]], ['an unknown bill', l, ['si_none']], ['as rent', l, [a], { as: 'rent', note: 'x' }], ['as a refund', l, [a], { as: 'refund', target: a }]] as [string, string, string[], Row?][]) if (await refusal(pay(r, m, bank, bills, more)) === 'ACCEPTED') bad.push(what)
    assert.deepEqual(bad, []); assert.deepEqual([await r.account(m, 'bank'), await r.account(m, 'payable:supplier')], was); assert.deepEqual(await state(r, l), 'open')
    const k = key(); await r.do(m, 'finance', 'bank.book', { bank: l, as: 'supplier', bills: [a] }, k); await r.do(m, 'finance', 'bank.book', { bank: l, as: 'supplier', bills: [a] }, k); assert.equal(await r.account(m, 'bank') - was[0], -1000); assert.notEqual(await refusal(pay(r, m, await line(r, m, -1000), [a])), 'ACCEPTED', 'a second payment'); assert.notEqual(await refusal(r.do(m, 'finance', 'po.invoice_fix', { id: a, amount: 5, reason: 'x' })), 'ACCEPTED', 'a paid bill is changed'); await r.balanced()
  })
  check('R060.2 R109.1', `${m}: two people at the same moment pay a bill once and at the amount that was on it`, async r => {
    await hire(r, m, 'finance2', [['finance']]); const po = await arrived(r, m), bad: string[] = [], book = (bank: string, bills: string[], who = 'finance') => act(r, m, who, 'bank.book', { bank, as: 'supplier', bills }), fix = (id: string, amount: number, who = 'finance2') => act(r, m, who, 'po.invoice_fix', { id, amount, reason: 'Typed wrongly' })
    const once = async (what: string, f: (b: string, x: string, y: string) => [ReturnType<typeof act>, ReturnType<typeof act>]) => { const b = await bill(r, m, po, 100), x = await line(r, m, -100), y = await line(r, m, -100), was = await r.account(m, 'bank'), o = await meet(r, ...f(b, x, y)), out = was - await r.account(m, 'bank'), row = await r.db.one('SELECT amount,paid FROM supplier_invoice WHERE id=?', b) as Row; if (o.codes.filter(c => c === 'done').length !== 1 || out !== (row.paid ? 100 : 0) || row.paid && row.amount !== 100) bad.push(`${what}: ${o.codes}, ${out} left the bank, the bill says ${JSON.stringify(row)}`) }
    await once('two lines', (b, x, y) => [book(x, [b]), book(y, [b], 'finance2')]); await once('one line', (b, x) => [book(x, [b]), book(x, [b], 'finance2')]); await once('paid while changed', (b, x) => [book(x, [b]), fix(b, 90)]); await once('changed while paid', (b, x) => [fix(b, 90, 'finance'), book(x, [b], 'finance2')]); await once('paid while withdrawn', (b, x) => [book(x, [b]), fix(b, 0)]); { const b = await bill(r, m, po, 100), x = await line(r, m, -100), was = await r.account(m, 'bank'), o = await meet(r, book(x, [b]), act(r, m, 'finance2', 'bank.book', { bank: x, as: 'rent', note: 'x' })); if (o.codes[0] === 'done' || was - await r.account(m, 'bank') !== 100 || !(await ids(r, m)).includes(b)) bad.push('the line went to rent, and the bill is called paid') }
    assert.deepEqual(bad, []); await r.balanced()
  })
  check('R026.2', `${m}: the same invoice twice gives one bill, also when two people type it at once`, async r => {
    const po = await arrived(r, m), number = 'TWICE-1', save = (who: string, x: string) => act(r, m, who, 'po.invoice', { po, number: x, amount: 100 }), bad: string[] = []; await hire(r, m, 'finance2', [['finance']])
    const o = await meet(r, save('finance', number), save('finance2', number)); if ((await open(r, m)).length !== 1) bad.push('at once: ' + (await open(r, m)).length + ' bills, ' + o.codes)
    const again = await r.do(m, 'buyer', 'po.invoice', { po, number, amount: 100 }); assert.equal(again.duplicate, true); for (const x of [' TWICE-1 ', 'twice-1', 'TWICE - 1']) { const was = (await open(r, m)).length; await r.do(m, 'finance', 'po.invoice', { po, number: x, amount: 100 }); if ((await open(r, m)).length !== was) bad.push(`"${x}" is a second bill`) } assert.deepEqual(bad, [])
  })
  check('R006.3', `${m}: only finance of the whole company pays or changes a bill of its own company`, async r => {
    const w = r.w[m], b = await bill(r, m, await arrived(r, m), 100), l = await line(r, m, -100), bad: string[] = []; await hire(r, m, 'near-finance', [['finance', w.store]])
    for (const who of Object.keys(w.who)) if (!w.who[who].grants.some((g: Row) => g.role === 'finance' && g.location === '*')) { if (await refusal(pay(r, m, l, [b], {}, who)) === 'ACCEPTED') bad.push(who + ' pays'); if (await refusal(r.do(m, who, 'po.invoice_fix', { id: b, amount: 100, reason: 'x' })) === 'ACCEPTED') bad.push(who + ' changes the bill') }
    if (await refusal(r.do(other, 'finance', 'po.invoice_fix', { id: b, amount: 1, reason: 'x' })) === 'ACCEPTED') bad.push('the other seller changes it'); if (await refusal(pay(r, other, await line(r, other, -100), [b])) === 'ACCEPTED') bad.push('the other seller pays it'); assert(!(await open(r, other)).length); assert.equal((await open(r, m))[0].amount, 100)
    for (const who of ['cashier', 'adviser', 'marketing', 'warehouse']) if (JSON.stringify(await r.view(m, who, 'purchasing').catch(() => ({}))).includes(b)) bad.push(who + ' reads bills'); assert.deepEqual(bad, [])
  })
  check('R112.1 R112.2', `${m}: a bill of a closed month is paid today and the closed month stays as it was`, async r => {
    const b = await bill(r, m, await arrived(r, m), 3000, { due: '2026-12-30' }), l = await line(r, m, -3000, '2026-12-30').catch(() => ''); r.now = Date.parse('2027-01-12T04:00:00Z'); await r.db.batch([r.db.q('UPDATE session SET expires=?', r.now + 30 * DAY)]); await closeMonths(r, m)
    const reports = () => r.db.all('SELECT * FROM period WHERE entity=? ORDER BY ym', r.w[m].entity), was = await reports(); assert(was.some(p => p.ym === '2026-12')); const bank = l || await line(r, m, -3000, '2026-12-30'); await pay(r, m, bank, [b]); assert.deepEqual(await r.db.one('SELECT day,original_ym FROM journal WHERE entity=? AND ref=?', r.w[m].entity, 'bank:' + bank), { day: '2027-01-12', original_ym: '2026-12' }); assert.deepEqual(await reports(), was); assert.deepEqual(await ids(r, m), []); await r.balanced()
  })
  check('R026.2 R004.1', `${m}: the start page of finance counts bills that are due, and nobody else's does`, async r => {
    const po = await arrived(r, m), job = async (who: string) => { const x = ((await r.view(m, who, 'console')).work as Row[]).find(w => w.id === 'bill'); return x ? [x.n, x.late] : null }; assert(!await job('finance')); const a = await bill(r, m, po, 100, { due: today(r, -1) }), b = await bill(r, m, po, 100, { due: today(r) }); await bill(r, m, po, 100, { due: today(r, 30) }); await bill(r, m, po, 100)
    assert.deepEqual(await job('finance'), [3, 1], 'one past its day, one due today and one without a day'); assert.equal(await job('buyer'), null); await pay(r, m, await line(r, m, -100), [a]); await r.do(m, 'finance', 'po.invoice_fix', { id: b, amount: 0, reason: 'Withdrawn' }); assert.deepEqual(await job('finance'), [1, 0], 'the one without a day')
    // Half past midnight in Kuala Lumpur is still the evening before in Jakarta.
    r.now = Date.parse('2026-12-31T16:30:00Z'); await r.db.batch([r.db.q('UPDATE session SET expires=?', r.now + DAY)]); await r.db.batch([r.db.q('UPDATE supplier_invoice SET amount=0 WHERE entity=?', r.w[m].entity)]); await bill(r, m, po, 100, { due: '2026-12-31' }); assert.deepEqual(await job('finance'), [1, m === 'MY' ? 1 : 0])
  })
  check('R036.2 R026.1', `${m}: units on order or waiting for their check are not suggested a second time`, async r => {
    const w = r.w[m], sku = w.sku.P01, bad: string[] = [], look = async () => { const x = ((await r.view(m, 'buyer', 'reorder')).items as Row[]).filter(i => i.sku === sku); return x.reduce((a, i) => a + i.suggest, 0) as number }
    for (let i = 0; i < 3; i++) await r.sale(m, sku); for (const s of await r.db.all("SELECT s.lot,s.location,s.qty FROM stock s JOIN lot l ON l.id=s.lot WHERE l.sku=? AND s.bucket='available' AND s.qty>0", sku)) await r.do(m, 'warehouse', 'stock.move', { lot: s.lot, location: s.location, from: 'available', to: 'damaged', qty: s.qty, reason: 'Water' })
    const need = await look(); assert(need >= 3); const po = (await r.do(m, 'buyer', 'po.save', { supplier: w.doc['supplier.ember'], lines: [{ sku, ordered: need, unit_cost: 1000 }] })).id; if (await look()) bad.push('ordered: still suggests ' + await look())
    const lot = (await r.do(m, 'warehouse', 'lot.receive', { location: w.store, sku, code: 'WAIT-1', po, ownership: 'purchased', expiry: '2028-12-31', good: need, damaged: 0 })).id; if (await look()) bad.push(`arrived and waiting for release: suggests ${await look()} more`); assert(lot); assert.deepEqual(bad, [])
  })
}
