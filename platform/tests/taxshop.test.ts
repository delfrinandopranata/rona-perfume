// What tax stops at the till is not offered in the web shop either. When it stops the whole range, the shop stays as it is and says that ordering is paused.
import test, { afterEach, beforeEach } from 'node:test'
import assert from 'node:assert/strict'
import { open } from './rig.ts'
import type { Rig } from './rig.ts'
import { DAY, dayIn } from '../server/core.ts'
import { handle } from '../server/index.ts'

let t: Rig; beforeEach(async () => { t = await open() }); afterEach(async () => { await t.close() })
type M = 'ID' | 'MY'
/** A command that comes over HTTP withdraws the kept list. The rig's own do not. */
const fresh = () => t.db.batch([t.db.q('DELETE FROM shop_page')])
const on = (m: M, days: number) => dayIn(m, t.now + days * DAY), rule = async (m: M, starts: string, tax_class = 'cosmetic') => { const d = await t.do(m, 'finance', 'doc.save', { kind: 'tax', subject: tax_class, data: { tax_class, label: 'Example', rate_bp: 1200, inclusive: true, starts, invoice: 'Example', evidence: ['Example'] } }); await fresh(); return d }
const shop = async (m: M) => { const x = JSON.parse(await (await handle(new Request('https://rona.example/api/v1/shop/catalogue?market=' + m), t.env, t.now)).text()); return { codes: x.items.map((i: any) => i.code) as string[], checkout: x.checkout as boolean } }
const approve = async (m: M, id: string) => { await t.do(m, 'finance', 'doc.move', { id, rev: 1, to: 'review', reason: 'Ready' }); await t.do(m, 'controller', 'doc.move', { id, rev: 1, to: 'approved', reason: 'Checked' }); await fresh() }
/** Another class for one product, as if it had been written that way, and a list that is read again. */
const reclass = (m: M, tax_class: string) => t.db.batch([t.db.q('UPDATE sku SET tax_class=? WHERE id=?', tax_class, t.w[m].sku.S01!), t.db.q('DELETE FROM shop_page')])

for (const m of ['ID', 'MY'] as const) test(`R043 ${m}: a product without a tax rule is not in the shop until a rule is approved, and the rest stays`, async () => {
  const all = await shop(m); assert.ok(all.codes.includes('S01') && all.checkout)
  await reclass(m, 'cosmetics'); const less = await shop(m); assert.deepEqual(less, { codes: all.codes.filter(c => c !== 'S01'), checkout: true })
  const d = await rule(m, on(m, 0), 'cosmetics'); t.now += 1000; assert.deepEqual(await shop(m), less, 'a rule that waits sells nothing'); await approve(m, d.id); t.now += 1000; assert.deepEqual(await shop(m), all)
})
test('R043 a rule that stops the whole range pauses ordering and leaves the shop as it is, also from the copy that is kept', async () => {
  const all = await shop('ID'), d = await rule('ID', on('ID', 0)); t.now += 1000; const paused = { codes: all.codes, checkout: false }
  assert.deepEqual(await shop('ID'), paused); assert.deepEqual(await shop('ID'), paused, 'the kept copy'); t.now += 11 * 60000; assert.deepEqual(await shop('ID'), paused, 'the copy with fresh stock')
  assert.equal((await shop('MY')).checkout, true); await approve('ID', d.id); t.now += 1000; assert.deepEqual(await shop('ID'), all)
})
test('R043 the kept list ends on the day a tax rule starts', async () => {
  await reclass('ID', 'cosmetics'); const d = await rule('ID', on('ID', 1), 'cosmetics'); await approve('ID', d.id); const start = Date.parse(on('ID', 1) + 'T00:00:00+07:00'); t.now = start - 60000
  assert.ok(!(await shop('ID')).codes.includes('S01')); t.now = start + 11 * 60000; assert.ok((await shop('ID')).codes.includes('S01'))
})
