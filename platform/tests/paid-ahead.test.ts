// A supplier that was paid before its bill came: the bill is named later, and nobody is asked to pay it again.
import { readFileSync } from 'node:fs'
import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { open, refuses } from './rig.ts'
import type { Rig } from './rig.ts'
import { dayIn } from '../server/core.ts'

let t: Rig, k = 0
type M = 'ID' | 'MY'
type Row = Record<string, any>
before(async () => { t = await open() }); after(() => t.close())
const both: M[] = ['ID', 'MY'], shop = (m: M, who = 'finance'): Promise<Row> => t.view(m, who, 'purchasing'), ahead = async (m: M, id: string) => ((await shop(m)).ahead as Row[]).find(x => x.id === id), due = async (m: M, id: string) => ((await shop(m)).bills as Row[]).some(b => b.id === id)
const line = async (m: M, amount: number) => { const reference = `AHEAD-${m}-${++k}`; await t.do(m, 'finance', 'bank.import', { account: 'MAIN', rows: [{ reference, amount, day: dayIn(m, t.now) }] }); return (await t.db.one('SELECT id FROM bank_entry WHERE reference=?', reference))!.id as string }
const use = (m: M, bank: string, as = 'supplier') => t.do(m, 'finance', 'bank.book', { bank, as, note: 'Deposit for the December order' }), name = (m: M, bank: string, bills: string[], who = 'finance') => t.do(m, who, 'bank.bills', { bank, bills })
const order = async (m: M) => (await t.do(m, 'buyer', 'po.save', { supplier: t.w[m].doc['supplier.ember'], lines: [{ sku: t.w[m].sku.P01, ordered: 20, unit_cost: 1000 }] })).id as string, bill = async (m: M, po: string, amount: number, credit = false) => (await t.do(m, 'finance', 'po.invoice', { po, number: 'PA-' + ++k, amount, credit })).id as string

test('[R109] a bill that comes after its payment is named on it, and the books stay as they are', async () => {
  for (const m of both) {
    const po = await order(m), b = await line(m, -5000); assert.equal(await ahead(m, b), undefined); await use(m, b); const row = (await ahead(m, b))!; assert.deepEqual([row.amount, row.note], [-5000, 'Deposit for the December order']); assert.match(row.reference, /^AHEAD-/)
    const one = await bill(m, po, 3000), two = await bill(m, po, 2000), owed = await t.account(m, 'payable:supplier'), bank = await t.account(m, 'bank')
    await refuses(name(m, b, [one]), 'BANK_DIFFERENCE'); await refuses(name(m, b, [one, 'si_none']), 'TARGET'); await refuses(name(m, b, [one, two], 'buyer'), 'FORBIDDEN'); assert(await ahead(m, b))
    await name(m, b, [one, two]); assert.equal(await ahead(m, b), undefined); assert(!await due(m, one) && !await due(m, two)); assert.equal(await t.account(m, 'payable:supplier'), owed); assert.equal(await t.account(m, 'bank'), bank); await t.balanced()
    await refuses(name(m, b, [one, two]), 'BANK'); const other = await line(m, -3000); await use(m, other); await refuses(name(m, other, [one]), 'TARGET')
    // The supplier's own account shows the payment now.
    const acc = await t.view(m, 'finance', 'purchasing.account', { supplier: t.w[m].doc['supplier.ember'] }) as Row; assert((acc.items as Row[]).some(i => i.what === 'paid' && i.amount === -5000)); assert.equal(acc.loose, 1)
    // A line opened again lets go of its bills, and is no supplier money until it is booked anew.
    await t.do(m, 'finance', 'bank.reopen', { id: b, reason: 'Wrong one' }); assert(await due(m, one)); assert.equal(await ahead(m, b), undefined); await use(m, b); assert(await ahead(m, b)); await t.do(m, 'finance', 'bank.reopen', { id: b, reason: 'Wrong one' }); await use(m, b, 'rent'); assert.equal(await ahead(m, b), undefined); await refuses(name(m, b, [one, two]), 'BANK')
  }
})
test('[R109] money a supplier sent back is named with its credit note, and two people name one payment once', async () => {
  for (const m of both) {
    const po = await order(m), a = await bill(m, po, 4000), c = await bill(m, po, 700, true), back = await line(m, 700); await use(m, back); await refuses(name(m, back, [a]), 'BANK_SIDE'); await name(m, back, [c]); assert(!await due(m, c)); assert(await due(m, a))
    const b = await line(m, -4000); await use(m, b); const both2 = await Promise.allSettled([name(m, b, [a]), name(m, b, [a])]); assert.equal(both2.filter(x => x.status === 'fulfilled').length, 1); assert.equal((await t.db.one('SELECT paid FROM supplier_invoice WHERE id=?', a))!.paid, b)
  }
})
test('[R109] who may not see costs sees no payment, and each country only its own', async () => {
  const b = await line('ID', -900); await use('ID', b); assert.equal(await ahead('MY', b), undefined); await refuses(name('MY', b, ['si_x']), 'BANK'); const w = await shop('ID', 'warehouse').catch(() => null); if (w) assert.deepEqual(w.ahead, [])
})
test('[R109] the migration marks the payments that were booked before it', async () => {
  const marks = () => t.db.all('SELECT id,loose FROM bank_entry WHERE loose IS NOT NULL ORDER BY id'), was = await marks(); assert(was.length > 2)
  const sql = readFileSync('platform/migrations/0105_paid_ahead.sql', 'utf8'); await t.db.q('UPDATE bank_entry SET loose=NULL').run(); await t.db.q(sql.slice(sql.indexOf('UPDATE bank_entry')).trim().replace(/;$/, '')).run(); assert.deepEqual(await marks(), was)
})
