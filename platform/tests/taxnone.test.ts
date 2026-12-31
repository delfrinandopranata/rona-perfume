// A product whose tax class no rule covers has a price and can't be sold. Finance hears of it before a customer does.
import test, { afterEach, beforeEach } from 'node:test'
import assert from 'node:assert/strict'
import { open, refuses } from './rig.ts'
import type { Rig } from './rig.ts'
import { DAY, dayIn } from '../server/core.ts'

let t: Rig; beforeEach(async () => { t = await open() }); afterEach(async () => { await t.close() })
type M = 'ID' | 'MY'
const on = (m: M, days: number) => dayIn(m, t.now + days * DAY), rule = (m: M, starts: string, tax_class: string) => t.do(m, 'finance', 'doc.save', { kind: 'tax', subject: tax_class, data: { tax_class, label: 'Example', rate_bp: 1200, inclusive: true, starts, invoice: 'Example', evidence: ['Example'] } })
const job = async (m: M, id = 'taxnone', who = 'finance') => { const x = (await t.view(m, who, 'work')).work.find((x: any) => x.id === id); return x && [x.n, x.late, x.href] }
const product = async (m: M, code: string, tax_class: string) => { const s = (await t.db.one('SELECT scent FROM sku WHERE id=?', t.w[m].sku.S01!))!.scent; return (await t.do(m, 'buyer', 'sku.save', { scent: s, code, kind: 'bottle', volume_ul: 10000, edition: 'travel', tax_class })).id as string }
const priced = (m: M, sku: string) => t.db.batch([t.db.q("INSERT INTO price(id,entity,sku,amount,currency,starts,state) VALUES('pr_'||?1,?2,?1,50000,?3,?4,'approved')", sku, t.w[m].entity, m === 'ID' ? 'IDR' : 'MYR', t.now - DAY)])

for (const m of ['ID', 'MY'] as const) test(`R043 ${m}: a product with a price whose tax class has no rule is a job for finance until a rule is in force`, async () => {
  assert.equal(await job(m), undefined); const a = await product(m, 'TR-' + m, 'cosmetics'); assert.equal(await job(m), undefined, 'not for sale yet')
  await priced(m, a); await priced(m, await product(m, 'TS-' + m, 'cosmetics')); assert.deepEqual(await job(m), [2, 2, '/staff/records/tax']); assert.equal(await job(m, 'taxnone', 'cashier'), undefined)
  const far = await rule(m, on(m, 30), 'cosmetics'); assert.deepEqual((await job(m))?.[0], 2, 'a rule for next month sells nothing today'); await t.do(m, 'finance', 'doc.move', { id: far.id, rev: 1, to: 'retired', reason: 'Wrong day' })
  const d = await rule(m, on(m, 0), 'cosmetics'); assert.equal(await job(m), undefined, 'the rule that waits is the job now'); assert.equal((await job(m, 'taxstop'))?.[0], 1)
  await t.do(m, 'finance', 'doc.move', { id: d.id, rev: 1, to: 'review', reason: 'Ready' }); await t.do(m, 'controller', 'doc.move', { id: d.id, rev: 1, to: 'approved', reason: 'Checked' }); assert.equal(await job(m), undefined); assert.equal(await job(m, 'taxstop'), undefined)
})
test('R043 a product nobody sells any more, and packaging, need no tax rule', async () => {
  const a = await product('ID', 'OLD-1', 'other'); await priced('ID', a); assert.equal((await job('ID'))?.[0], 1)
  await t.db.batch([t.db.q("UPDATE sku SET kind='packaging' WHERE id=?", a)]); assert.equal(await job('ID'), undefined)
  await t.db.batch([t.db.q("UPDATE sku SET kind='bottle',state='retired' WHERE id=?", a)]); assert.equal(await job('ID'), undefined)
})
for (const m of ['ID', 'MY'] as const) test(`R043 ${m}: the page of a product says when tax stops its sale, as the till does`, async () => {
  await t.do(m, 'cashier', 'shift.open', { till: t.w[m].till, float: 0 }); const till = () => t.view(m, 'cashier', 'price', { lines: JSON.stringify([{ sku: s01, qty: 1 }]) }), why = async (sku: string, who = 'cashier') => (await t.view(m, who, 'sku', { id: sku, channel: 'pos' })).blockers as string[], s01 = t.w[m].sku.S01!, is = async (what: string[], note?: string) => { assert.deepEqual((await why(s01)).filter(b => b.startsWith('TAX_')), what, note); if (what.length) await refuses(till(), 'TAX_REVIEW'); else await till() }
  const a = await product(m, 'TP-' + m, 'cosmetics'); assert.deepEqual((await why(a)).filter(b => b.startsWith('TAX_')), ['TAX_NONE']); assert.ok((await why(a, 'buyer')).includes('TAX_NONE'), 'whoever wrote it reads it'); await is([])
  await rule(m, on(m, 3), 'cosmetic'); await is([], 'a rule for later stops nothing today'); await rule(m, on(m, 0), 'cosmetic'); await is(['TAX_WAITS'])
  await t.db.batch([t.db.q("UPDATE sku SET kind='packaging' WHERE id=?", a)]); assert.deepEqual((await why(a)).filter(b => b.startsWith('TAX_')), [], 'what is never sold needs no rule')
})
