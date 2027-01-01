// A bank line that was booked or matched wrongly is opened again: its entry is reversed, never deleted, and what it had settled waits once more.
import test, { afterEach, beforeEach } from 'node:test'
import assert from 'node:assert/strict'
import { open, refuses } from './rig.ts'
import type { Rig } from './rig.ts'
import { DAY, dayIn } from '../server/core.ts'
import type { Row } from '../server/core.ts'

let t: Rig, n = 0; beforeEach(async () => { t = await open() }); afterEach(() => t.close())
type M = 'ID' | 'MY'
const line = async (m: M, amount: number, day = dayIn(m, t.now)) => { const reference = 'WRONG-' + ++n; await t.do(m, 'finance', 'bank.import', { account: 'MAIN', rows: [{ reference, amount, day }] }); return (await t.db.one('SELECT id FROM bank_entry WHERE entity=? AND reference=?', t.w[m].entity, reference))!.id as string }
const back = (m: M, id: string, who = 'finance') => t.do(m, who, 'bank.reopen', { id, reason: 'Wrong one' }), use = (m: M, bank: string, as: string, more: Row = {}) => t.do(m, 'finance', 'bank.book', { bank, as, note: 'For ' + as, ...more })
const ledger = async (m: M) => (await t.db.all('SELECT l.account,sum(l.amount) n FROM journal_line l JOIN journal j ON j.id=l.journal WHERE j.entity=? GROUP BY l.account HAVING sum(l.amount)<>0 ORDER BY 1', t.w[m].entity)), state = async (id: string) => (await t.db.one('SELECT state FROM bank_entry WHERE id=?', id))!.state
const bill = async (m: M, amount: number) => { const supplier = t.w[m].doc['supplier.ember'], po = (await t.do(m, 'buyer', 'po.save', { supplier, lines: [{ sku: t.w[m].sku.P01, ordered: 20, unit_cost: 1000 }] })).id; return { supplier, id: (await t.do(m, 'finance', 'po.invoice', { po, number: m + '-B' + ++n, amount })).id as string } }
const mine = async (id: string) => t.db.all("SELECT id,ref,day,reverses,original_ym FROM journal WHERE ref>=?1 AND ref<?1||';' ORDER BY ref", 'bank:' + id)

for (const m of ['ID', 'MY'] as const) test(`[R109] ${m}: a wrong use is taken back and the line is booked again, as often as needed`, async () => {
  const id = await line(m, -5000), was = await ledger(m); await refuses(back(m, id), 'BANK'); await use(m, id, 'rent'); const rent = await ledger(m); await back(m, id); assert.deepEqual(await ledger(m), was); assert.equal(await state(id), 'open'); await refuses(back(m, id), 'BANK')
  await use(m, id, 'salary'); await back(m, id); await use(m, id, 'rent'); assert.deepEqual(await ledger(m), rent); const all = await mine(id); assert.equal(all.length, 5); assert.deepEqual(all.filter(j => j.reverses).map(j => j.reverses).sort(), [all[0]!.id, all[2]!.id].sort())
})
test('[R109] a supplier bill waits again, and the supplier account forgets a payment that was not theirs', async () => {
  const b = await bill('ID', 7000), id = await line('ID', -7000), due = async () => ((await t.view('ID', 'finance', 'settlements')).outgoing as Row[]).some(o => o.id === b.id), loose = async () => (await t.view('ID', 'finance', 'purchasing.account', { supplier: b.supplier })).loose
  await use('ID', id, 'supplier', { bills: [b.id] }); assert.equal(await due(), false); await back('ID', id); assert.equal(await due(), true); assert.equal(await loose(), 0)
  await use('ID', id, 'supplier'); assert.equal(await loose(), 1); await back('ID', id); await use('ID', id, 'rent'); assert.equal(await loose(), 0); await back('ID', id); await use('ID', id, 'supplier', { bills: [b.id] }); assert.equal(await due(), false)
})
for (const m of ['ID', 'MY'] as const) test(`[R109] ${m}: a payment goes back to the ones that wait, and its fee counts once`, async () => {
  const w = t.w[m], today = dayIn(m, t.now), id = await line(m, 9900), pay = async (k: string) => { const x = `tn_back${m}${k}`; await t.db.q("INSERT INTO tender(id,entity,order_id,merchant,kind,amount,currency,reference,state,day,person,at) VALUES(?,?,NULL,?,?,10000,?,?,'confirmed',?,'test',?)", x, w.entity, 'me_back' + m, m === 'ID' ? 'qris' : 'duitnow', m === 'ID' ? 'IDR' : 'MYR', x, today, t.now).run(); return x }
  await t.db.q("INSERT INTO merchant(id,entity,kind,label,reference,state) VALUES(?,?,?,'Provider','PB','active')", 'me_back' + m, w.entity, m === 'ID' ? 'qris' : 'duitnow').run(); const a = await pay('a'), b = await pay('b')
  const match = (target: string, fee = 100) => t.do(m, 'finance', 'bank.match', { bank: id, targets: [{ kind: 'tender', id: target, amount: 10000 }], fee, note: 'MDR' }), waits = async () => ((await t.view(m, 'finance', 'tenders')).unbanked as Row[]).map(x => x.id).filter(x => x === a || x === b).sort(), fee = async () => (await t.view(m, 'finance', 'paycost')).total.fee
  const was = await ledger(m); await match(a); assert.deepEqual(await waits(), [b]); assert.equal(await fee(), 100); await back(m, id); assert.deepEqual(await waits(), [a, b]); assert.deepEqual(await ledger(m), was); assert.equal(await fee(), 0); await match(b); assert.deepEqual(await waits(), [a]); assert.equal(await fee(), 100)
})
test('[R109] a payout and an earlier one below zero wait again', async () => {
  const w = t.w.ID, today = dayIn('ID', t.now), st = async (id: string, net: number) => { await t.db.q("INSERT INTO statement(id,entity,connection,ext,rev,state,day,currency,declared,net,digest) VALUES(?,?,?,?,1,'current',?,'IDR',?,?,'x')", id, w.entity, w.conn['shopee-id'], id, today, net, net).run(); return { kind: 'statement', id, amount: net } }
  const id = await line('ID', 5000), targets = [await st('st_up', 6000), await st('st_down', -1000)], banked = async () => ((await t.view('ID', 'finance', 'settlements')).statements as Row[]).filter(s => s.id.startsWith('st_')).map(s => s.banked); await t.do('ID', 'finance', 'bank.match', { bank: id, targets }); assert.deepEqual((await banked()).sort(), [-1000, 6000]); await back('ID', id); assert.deepEqual(await banked(), [0, 0])
})
test('[R109] a closed month stays as it was: the reversal stands in this month and names the old one', async () => {
  const today = dayIn('ID', t.now), old = dayIn('ID', t.now - 40 * DAY), id = await line('ID', -5000, old); await use('ID', id, 'rent'); await t.db.q("INSERT INTO period(entity,ym,state,report,digest,at) VALUES(?,?,'closed','{}','x',?)", t.w.ID.entity, old.slice(0, 7), t.now).run()
  await back('ID', id); await use('ID', id, 'tax'); const all = await mine(id); assert.deepEqual(all.map(j => [j.day, j.original_ym]), [[old, null], [today, old.slice(0, 7)], [today, old.slice(0, 7)]]); await back('ID', id); assert.deepEqual((await mine(id)).at(-1)!.original_ym, old.slice(0, 7))
})
test('[R109] only finance of the company opens a line, and one that confirms money already paid out stays', async () => {
  const id = await line('ID', -5000); await use('ID', id, 'rent'); await refuses(back('ID', id, 'owner'), 'FORBIDDEN'); await refuses(back('ID', id, 'manager'), 'FORBIDDEN'); await refuses(back('MY', id), 'BANK'); await refuses(t.do('ID', 'finance', 'bank.reopen', { id, reason: ' ' }), 'INPUT')
  const w = t.w.ID, supplier = w.doc['supplier.ember']; await t.db.q('INSERT INTO consign_item(ref,entity,supplier,lot,amount,gross,commission,at) VALUES(?,?,?,?,?,0,0,?)', 'made-up', w.entity, supplier, w.lot.S01, 900, t.now).run(); const s = await t.dual('ID', 'finance', 'owner', 'consign.settle', { supplier, day: dayIn('ID', t.now), expect: 900 }), b = await line('ID', -900)
  await use('ID', b, 'consignment', { target: s.id }); await refuses(back('ID', b), 'BANK_KEPT'); assert.equal(await state(b), 'matched')
})
