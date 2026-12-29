// How often the drawer of each till was exact, over or short when it was counted.
import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { open, refuses } from './rig.ts'
import { staff } from '../tools/seed.ts'
import type { Rig } from './rig.ts'
import type { Row } from '../server/core.ts'
import { DAY } from '../server/core.ts'

let t: Rig
before(async () => { t = await open() }); after(async () => { await t.close() })
for (const m of ['ID', 'MY'] as const) test(`${m}: every count stands under its till as exact, over or short`, async () => {
  const w = t.w[m], was = t.now, see = (q: Record<string, string> = {}, who = 'finance') => t.view(m, who, 'tillgaps', q), of = (x: Row): Row => (x.items as Row[]).find(r => r.id === w.till) ?? { shifts: 0, over: 0, over_sum: 0, short: 0, short_sum: 0 }
  const a = of(await see()), count = async (off: number) => { const s = await t.do(m, 'cashier', 'shift.open', { till: w.till, float: 1000 }); await t.do(m, 'cashier', 'shift.close', { shift: s.id, counted: 1000 + off }); return s.id as string }
  try {
    await count(0); await count(-300); const late = await count(-200); await count(70); await t.do(m, 'cashier', 'shift.open', { till: w.till, float: 500 })
    const x = await see(), b = of(x); assert.deepEqual(['shifts', 'over', 'over_sum', 'short', 'short_sum'].map(k => b[k] - a[k]), [4, 1, 70, 2, 500], 'an open shift is not counted yet'); assert(b.till && b.store)
    for (const k of ['shifts', 'over', 'over_sum', 'short', 'short_sum']) assert.equal((x.items as Row[]).reduce((n, r) => n + r[k], 0), x.total[k])
    await t.do(m, 'manager', 'shift.approve', { shift: late, reason: 'Counted again' }); await t.do(m, 'finance', 'shift.adjust', { shift: late, amount: 200, reason: 'Found under the tray' }); assert.equal(of(await see()).short_sum, b.short_sum, 'the count itself was off')
    t.now = was + 40 * DAY; assert.equal(of(await see()).shifts, 0); assert.equal(of(await see({ days: '60' })).shifts, b.shifts); assert.equal((await see({ days: '7' })).days, 30); assert.equal((await see({}, 'manager')).days, 30)
    await refuses(see({}, 'cashier'), 'FORBIDDEN')
  } finally { t.now = was }
})
test('a manager of another store does not see these tills', async () => {
  const w = t.w.ID; w.who.away = await staff(t.env, w.entity, 'id.away', [['manager', w.second!]], t.now); assert((await t.view('ID', 'owner', 'tillgaps')).items.some((r: Row) => r.id === w.till)); assert((await t.view('ID', 'away', 'tillgaps')).items.every((r: Row) => r.id !== w.till))
})
