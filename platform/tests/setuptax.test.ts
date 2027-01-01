// The first steps count a product as ready only when a tax rule covers it, by the same rules as the till.
import test, { afterEach, beforeEach } from 'node:test'
import assert from 'node:assert/strict'
import { open, refuses } from './rig.ts'
import type { Rig } from './rig.ts'
import { DAY, dayIn } from '../server/core.ts'

let t: Rig; beforeEach(async () => { t = await open() }); afterEach(async () => { await t.close() })
type M = 'ID' | 'MY'
const at = async (m: M) => { const x = await t.view(m, 'owner', 'setup'), s = x.steps.find((s: any) => s.id === 'tax'); return { ready: x.ready as number, n: s.n, of: s.of, classes: s.classes, wait: s.wait } }
const rule = (m: M, tax_class: string, days: number) => t.do(m, 'finance', 'doc.save', { kind: 'tax', subject: tax_class, data: { tax_class, label: 'Example', rate_bp: 1200, inclusive: true, starts: dayIn(m, t.now + days * DAY), invoice: 'Example', evidence: ['Example'] } })
const move = (m: M, who: string, id: string, to: string) => t.do(m, who, 'doc.move', { id, rev: 1, to, reason: 'Checked' })
const recast = (m: M, what: string, to: string) => t.db.batch([t.db.q(`UPDATE sku SET tax_class=? WHERE entity=? AND ${what}`, to, t.w[m].entity)])

for (const m of ['ID', 'MY'] as const) test(`R117 R043 ${m}: the tax step counts every tax class in the range, and names the ones no rule covers`, async () => {
  const a = await at(m); assert.deepEqual([a.n, a.of, a.classes], [1, 1, []]); assert.ok(a.ready > 1)
  await recast(m, "code='S01'", 'candle'); let b = await at(m); assert.deepEqual([b.n, b.of, b.classes], [1, 2, ['candle']]); assert.equal(b.ready, a.ready - 1, 'the till refuses it, so it is not ready')
  const later = await rule(m, 'candle', 9); await move(m, 'finance', later.id, 'review'); await move(m, 'controller', later.id, 'approved'); assert.deepEqual((await at(m)).classes, ['candle'], 'a rule for later sells nothing today')
  const d = await rule(m, 'candle', 0); await move(m, 'finance', d.id, 'review'); b = await at(m); assert.deepEqual([b.n, b.classes, b.wait?.n], [1, ['candle'], 1], 'it waits for a second person')
  await move(m, 'controller', d.id, 'approved'); b = await at(m); assert.deepEqual([b.n, b.of, b.classes, b.ready], [2, 2, [], a.ready])
  await rule(m, 'cosmetic', 0); b = await at(m); assert.deepEqual([b.n, b.classes, b.ready], [1, ['cosmetic'], 1], 'a rule that is not agreed yet stops its class')
})
for (const m of ['ID', 'MY'] as const) test(`R117 R043 ${m}: the web shop can't open while tax stops the whole range`, async () => {
  const shut = await t.do(m, 'owner', 'shop.open', { open: false, reason: 'Break' }); if (shut.pending) await t.do(m, 'finance', 'approval.decide', { id: shut.pending, accept: true, reason: 'Agreed' })
  await recast(m, '1', 'cosmetics'); assert.deepEqual((await at(m)).n, 0); await refuses(t.do(m, 'owner', 'shop.open', { open: true, reason: 'Start' }), 'NOT_READY')
})
for (const m of ['ID', 'MY'] as const) test(`R117 R043 ${m}: before the first product, an approved rule for any class counts`, async () => {
  await t.db.batch([t.db.q("UPDATE sku SET state='retired' WHERE entity=?", t.w[m].entity), t.db.q("UPDATE doc SET data=json_set(data,'$.tax_class','candle') WHERE entity=? AND kind='tax'", t.w[m].entity)]); const a = await at(m); assert.deepEqual([a.n, a.of], [1, 1])
})
