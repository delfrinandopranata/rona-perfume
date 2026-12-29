// A tax rule that has started without approval stops sales. Finance hears about it on the start page before that day and while it lasts.
import test, { afterEach, beforeEach } from 'node:test'
import assert from 'node:assert/strict'
import { open, refuses } from './rig.ts'
import type { Rig } from './rig.ts'
import { DAY, dayIn } from '../server/core.ts'

let t: Rig; beforeEach(async () => { t = await open() }); afterEach(async () => { await t.close() })
type M = 'ID' | 'MY'
const on = (m: M, days: number) => dayIn(m, t.now + days * DAY), rule = (m: M, starts: string, tax_class = 'cosmetic') => t.do(m, 'finance', 'doc.save', { kind: 'tax', subject: tax_class, data: { tax_class, label: 'Example', rate_bp: 1200, inclusive: true, starts, invoice: 'Example', evidence: ['Example'] } })
const job = async (m: M, who = 'finance') => { const x = (await t.view(m, who, 'work')).work.find((x: any) => x.id === 'taxstop'); return x && [x.n, x.late, x.href] }, buy = (m: M) => t.web(m, [{ sku: t.w[m].sku.S01!, qty: 1 }])

for (const m of ['ID', 'MY'] as const) test(`R043 ${m}: a new tax rule without approval is a job for finance two weeks ahead, and late once sales stop`, async () => {
  assert.equal(await job(m), undefined); const d = await rule(m, on(m, 20)); assert.equal(await job(m), undefined, 'three weeks ahead is early'); await buy(m)
  t.now += 7 * DAY; assert.deepEqual(await job(m), [1, 0, '/staff/records/tax']); assert.equal(await job(m, 'cashier'), undefined); await buy(m)
  t.now += 13 * DAY; assert.deepEqual(await job(m), [1, 1, '/staff/records/tax']); await refuses(buy(m), 'TAX_REVIEW')
  await t.do(m, 'finance', 'doc.move', { id: d.id, rev: 1, to: 'review', reason: 'Ready' }); assert.deepEqual((await job(m))?.slice(0, 2), [1, 1], 'sent for review, but sales still stand still')
  await t.do(m, 'controller', 'doc.move', { id: d.id, rev: 1, to: 'approved', reason: 'Checked' }); assert.equal(await job(m), undefined); await buy(m)
})
test('R043 a rule given up lets sales go on, and one for goods nobody sells is no job', async () => {
  const d = await rule('ID', on('ID', 0)); await refuses(buy('ID'), 'TAX_REVIEW'); await rule('ID', on('ID', 0), 'unused'); assert.deepEqual((await job('ID'))?.slice(0, 2), [1, 1])
  await t.do('ID', 'finance', 'doc.move', { id: d.id, rev: 1, to: 'retired', reason: 'Typed twice' }); assert.equal(await job('ID'), undefined); await buy('ID')
})
test('R043 editing the rule in force stops sales at once, and that is late work', async () => {
  const d = (await t.db.one("SELECT id,rev,subject,data FROM doc WHERE entity=? AND kind='tax' AND state='approved' AND json_extract(data,'$.tax_class')='cosmetic'", t.w.ID.entity))!
  await t.do('ID', 'finance', 'doc.save', { id: d.id, rev: d.rev, kind: 'tax', subject: d.subject, data: { ...JSON.parse(d.data), label: 'New words' } }); assert.deepEqual((await job('ID'))?.slice(0, 2), [1, 1]); await refuses(buy('ID'), 'TAX_REVIEW')
})
