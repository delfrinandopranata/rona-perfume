// A supplier bill paid in parts: each payment takes its share, and the rest stays open.
import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { open, refuses } from './rig.ts'
import type { Rig } from './rig.ts'
import { dayIn } from '../server/core.ts'

let t: Rig, k = 0
type M = 'ID' | 'MY'
type Row = Record<string, any>
before(async () => { t = await open() }); after(() => t.close())
const both: M[] = ['ID', 'MY'], shop = (m: M): Promise<Row> => t.view(m, 'finance', 'purchasing'), left = async (m: M, number: string) => { const b = ((await shop(m)).bills as Row[]).find(x => x.number === number); return b ? [b.amount, b.whole] : null }
const line = async (m: M, amount: number) => { const reference = `PART-${m}-${++k}`; await t.do(m, 'finance', 'bank.import', { account: 'MAIN', rows: [{ reference, amount, day: dayIn(m, t.now) }] }); return (await t.db.one('SELECT id FROM bank_entry WHERE reference=?', reference))!.id as string }
const pay = async (m: M, amount: number, bills: string[], part = true) => { const bank = await line(m, amount); await t.do(m, 'finance', 'bank.book', { bank, as: 'supplier', bills, part }); return bank }, reopen = (m: M, id: string) => t.do(m, 'finance', 'bank.reopen', { id, reason: 'Wrong one' })
const order = async (m: M) => (await t.do(m, 'buyer', 'po.save', { supplier: t.w[m].doc['supplier.ember'], lines: [{ sku: t.w[m].sku.P01, ordered: 20, unit_cost: 1000 }] })).id as string, bill = async (m: M, po: string, number: string, amount: number, credit = false) => (await t.do(m, 'finance', 'po.invoice', { po, number, amount, credit })).id as string
const account = (m: M): Promise<Row> => t.view(m, 'finance', 'purchasing.account', { supplier: t.w[m].doc['supplier.ember'] })

test('[R109] a bill is paid in parts, and the supplier still sees one bill', async () => {
  for (const m of both) {
    const po = await order(m), owed = await t.account(m, 'payable:supplier'), a = await bill(m, po, 'HALF', 9000)
    await refuses(pay(m, -4000, [a], false), 'BANK_DIFFERENCE'); await refuses(pay(m, -9001, [a]), 'BANK_DIFFERENCE')
    await pay(m, -4000, [a]); assert.deepEqual(await left(m, 'HALF'), [5000, 9000]); await pay(m, -2000, [a]); assert.deepEqual(await left(m, 'HALF'), [3000, 9000]); assert.equal(await t.account(m, 'payable:supplier'), owed + 6000)
    let x = await account(m); assert.deepEqual((x.items as Row[]).filter(i => i.number === 'HALF').map(i => [i.what, i.amount, i.open]), [['bill', 9000, true]]); assert.deepEqual((x.items as Row[]).filter(i => i.pays?.includes('HALF')).map(i => i.amount).sort(), [-2000, -4000]); assert.equal(x.closing, 3000)
    await pay(m, -3000, [a], false); assert.equal(await left(m, 'HALF'), null); x = await account(m); assert.equal((x.items as Row[]).find(i => i.number === 'HALF')!.open, false); assert.equal(x.closing, 0)
    // The same number is still one paper, and what arrived is compared with the whole of it.
    assert.equal((await t.do(m, 'finance', 'po.invoice', { po, number: 'half', amount: 9000 })).duplicate, true); await t.balanced()
  }
})
test('[R109] a credit note and a part can go together, several bills can not be paid in part', async () => {
  for (const m of both) {
    const po = await order(m), a = await bill(m, po, 'WITH', 5000), c = await bill(m, po, 'NOTE', 1000, true), b = await bill(m, po, 'OTHER', 2000)
    await refuses(pay(m, -3000, [a, b]), 'BANK_DIFFERENCE'); await pay(m, -3000, [a, c]);
    // Who still sees the whole bill can't write over what is left of it.
    await refuses(t.do(m, 'finance', 'po.invoice_fix', { id: a, amount: 5500, was: 5000, reason: 'Typed wrongly' }), 'STALE'); assert.deepEqual(await left(m, 'WITH'), [1000, 5000]); assert.equal(await left(m, 'NOTE'), null); await pay(m, -3000, [a, b], false); assert.equal(await left(m, 'WITH'), null)
  }
})
test('[R109] a payment opened again gives its part back, also when the rest is paid by then', async () => {
  for (const m of both) {
    const po = await order(m), a = await bill(m, po, 'BACK', 9000), first = await pay(m, -4000, [a]); await reopen(m, first); assert.deepEqual(await left(m, 'BACK'), [9000, 9000])
    const again = await pay(m, -4000, [a]), last = await pay(m, -5000, [a], false); await reopen(m, again); assert.equal(await left(m, 'BACK'), null); const open = ((await shop(m)).bills as Row[]).find(b => /^BACK \(/.test(b.number))!; assert.equal(open.amount, 4000); assert.equal((await account(m)).closing, 4000)
    await pay(m, -1500, [open.id]); assert.equal((await account(m)).closing, 2500); await pay(m, -2500, [open.id], false); assert.equal((await account(m)).closing, 0); await reopen(m, last); assert.deepEqual((await left(m, 'BACK'))![0], 5000); assert.equal((await account(m)).closing, 5000); await pay(m, -5000, [a], false)
  }
})
test('[R109] a deposit paid before the bill is named on it as a part, once, also by two people at the same moment', async () => {
  for (const m of both) {
    const bank = await line(m, -3000); await t.do(m, 'finance', 'bank.book', { bank, as: 'supplier', note: 'Deposit' }); const a = await bill(m, await order(m), 'LATER', 10000), name = () => t.do(m, 'finance', 'bank.bills', { bank, bills: [a], part: true })
    const got = await Promise.allSettled([name(), name()]); assert.equal(got.filter(x => x.status === 'fulfilled').length, 1); assert.deepEqual(await left(m, 'LATER'), [7000, 10000])
    const two = await Promise.allSettled([pay(m, -4000, [a]), pay(m, -4500, [a])]), won = two.filter(x => x.status === 'fulfilled').length; assert(won >= 1); const [rest] = (await left(m, 'LATER')) ?? [0]; assert((await t.db.one('SELECT sum(amount) n FROM supplier_invoice WHERE id=? OR part_of=?', a, a))!.n === 10000 && rest! > 0); await t.balanced()
  }
})
