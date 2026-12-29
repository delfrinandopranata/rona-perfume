// Which goods nobody has counted for a while, and how exact the counts were.
import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { open, refuses } from './rig.ts'
import type { Rig } from './rig.ts'
import { DAY } from '../server/core.ts'
import type { Row } from '../server/core.ts'
import { staff } from '../tools/seed.ts'

let t: Rig
before(async () => { t = await open() }); after(async () => { await t.close() })
for (const m of ['ID', 'MY'] as const) test(`${m}: a lot is late until somebody counts it, and again after the chosen days`, async () => {
  const w = t.w[m], lot = w.lot.S01!, id = `${w.store}:${lot}`, see = (days = '30', who = 'manager') => t.view(m, who, 'uncounted', { days }) as Promise<Row>, late = async (days = '30') => ((await see(days)).items as Row[]).find(x => x.id === id), place = async () => ((await see()).places as Row[]).find(x => x.id === w.store)!
  const book = async () => (await t.db.one("SELECT qty FROM stock WHERE lot=? AND location=? AND bucket='available'", lot, w.store))!.qty as number, count = async (n: number) => (await t.do(m, 'warehouse', 'count.submit', { location: w.store, lot, counted: n })).id as string, back = (k: string, days: number) => t.db.batch([t.db.q('UPDATE stock_count SET at=? WHERE id=?', t.now - days * DAY, k)])
  assert.equal(await late(), undefined, 'goods that just came in were counted on arrival'); const real = t.now; t.now += 45 * DAY
  try {
    await t.db.batch([t.db.q('UPDATE session SET expires=?', t.now + DAY)]); for (const p of Object.values(w.who)) p.stepUp = t.now + DAY; const x = (await late())!; assert.deepEqual([x.counted, x.lot], [null, lot]); assert.equal(await late('60'), undefined); assert.ok(x.came <= real); const was = await place(); assert.ok(was.late >= 1 && was.lots >= was.late); assert.equal(was.counts, 0)
    const k = await count(await book()); assert.equal(await late(), undefined); let y = await place(); assert.deepEqual([y.late, y.done, y.counts, y.exact], [was.late - 1, was.done + 1, 1, 1])
    await back(k, 31); assert.equal((await late())!.counted, t.now - 31 * DAY); assert.equal((await place()).counts, 0, 'an old count says nothing about these days')
    // A difference waits for a manager: the lot was counted, but the count is not judged yet. A refused count leaves the lot late.
    const off = await count(await book() - 2); assert.equal(await late(), undefined); assert.equal((await place()).counts, 0); await t.do(m, 'manager', 'count.approve', { id: off, accept: false, reason: 'Count again' }); assert.ok(await late())
    const again = await count(await book() - 2); await t.do(m, 'manager', 'count.approve', { id: again, accept: true, reason: 'Counted twice' }); y = await place(); assert.deepEqual([y.counts, y.exact, y.short, y.over], [1, 0, 2, 0]); assert.equal(await late(), undefined)
    const held = w.lot.S02!, sees = async () => ((await see()).items as Row[]).some(i => i.lot === held); assert.equal(await sees(), true); await t.do(m, 'safety', 'lot.hold', { id: held, reason: 'Check' }); assert.equal(await sees(), false, 'a held lot is not counted')
    const all = await see(); assert.equal(all.late, (all.places as Row[]).reduce((n, r) => n + r.late, 0)); assert.ok(!('qty' in all.items[0]) && !('book' in all.items[0]), 'counts stay blind'); assert.equal((await see('45')).days, 60)
    assert.ok(((await see('30', 'owner')).places as Row[]).length >= (all.places as Row[]).length); for (const who of ['cashier', 'warehouse']) await refuses(see('30', who), 'FORBIDDEN')
    w.who.away = await staff(t.env, w.entity, m.toLowerCase() + '.away', [['manager', w.warehouse]], t.now); const far = await t.view(m, 'away', 'uncounted', { days: '30' }) as Row; assert.ok([...far.items.map((i: Row) => i.place), ...far.places.map((r: Row) => r.id)].every(i => i === w.warehouse))
  } finally { t.now = real }
})
