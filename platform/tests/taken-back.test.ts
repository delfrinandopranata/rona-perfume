// A broken thing marked as working, or a found item closed, by mistake is put back on its list.
import test, { afterEach, beforeEach } from 'node:test'
import assert from 'node:assert/strict'
import { open, refuses } from './rig.ts'
import { staff } from '../tools/seed.ts'
import { DAY, localDay } from '../server/core.ts'
import type { Rig } from './rig.ts'
import type { Row } from '../server/core.ts'

let t: Rig; beforeEach(async () => { t = await open() }); afterEach(() => t.close())
type M = 'ID' | 'MY'
const fault = (m: M) => t.do(m, 'cashier', 'fault.add', { location: t.w[m].store, thing: 'Till printer', wrong: 'No paper feed', stops: true }), item = (m: M) => t.do(m, 'cashier', 'found.add', { location: t.w[m].store, thing: 'Black umbrella', kept: 'Back office' })
const row = async (m: M, view: string, id: string) => ((await t.view(m, 'manager', view, { at: t.w[m].store })).items as Row[]).find(r => r.id === id)!
for (const m of ['ID', 'MY'] as const) {
  test(`${m}: what is still broken goes back on the list, with its repair`, async () => {
    const { id } = await fault(m), tz = m === 'ID' ? 'Asia/Jakarta' : 'Asia/Kuala_Lumpur', ready = localDay(tz, t.now + DAY), again = (who = 'cashier') => t.do(m, who, 'fault.again', { id }); await t.do(m, 'manager', 'fault.plan', { id, repair: 'Electrician', ready }); await refuses(again(), 'FAULT_BACK')
    await t.do(m, 'adviser', 'fault.fixed', { id }); assert.equal((await row(m, 'faults', id)).again, true); await again(); const r = await row(m, 'faults', id); assert.deepEqual([r.fixed_at, r.fixed_by, r.repair, r.ready, r.stops, r.again], [null, null, 'Electrician', ready, 1, false]); await t.do(m, 'cashier', 'fault.fixed', { id })
    await t.db.q('UPDATE fault SET fixed_at=? WHERE id=?', t.now - 8 * DAY, id).run(); assert.equal((await row(m, 'faults', id)).again, false); await refuses(again(), 'FAULT_BACK')
  })
  test(`${m}: an item that is still here goes back on the list, with its place`, async () => {
    const { id } = await item(m), back = (kept = 'Till', who = 'adviser') => t.do(m, who, 'found.back', { id, kept }); await refuses(back(), 'FOUND_BACK'); await t.do(m, 'cashier', 'found.end', { id, ended: 'returned' }); await refuses(back(' '), 'INPUT'); await back(); const r = await row(m, 'found', id); assert.deepEqual([r.ended, r.ended_at, r.ended_by, r.kept], [null, null, null, 'Till']); await t.do(m, 'cashier', 'found.end', { id, ended: 'police' })
  })
}
test('only the people of that store put things back', async () => {
  const w = t.w.ID, a = await fault('ID'), b = await item('ID'); w.who.far = await staff(t.env, w.entity, 'id.far', [['manager', w.second!]], t.now); await t.do('ID', 'cashier', 'fault.fixed', { id: a.id }); await t.do('ID', 'cashier', 'found.end', { id: b.id, ended: 'cleared' })
  await refuses(t.do('ID', 'far', 'fault.again', { id: a.id }), 'LOCATION'); await refuses(t.do('ID', 'far', 'found.back', { id: b.id, kept: 'Till' }), 'LOCATION'); await refuses(t.do('ID', 'finance', 'fault.again', { id: a.id }), 'FORBIDDEN'); await refuses(t.do('MY', 'owner', 'fault.again', { id: a.id }), 'FAULT_BACK'); await refuses(t.do('MY', 'owner', 'found.back', { id: b.id, kept: 'Till' }), 'FOUND_BACK')
})
test('a full list takes nothing back', async () => {
  const w = t.w.MY, a = await fault('MY'), b = await item('MY'), by = (await t.db.one('SELECT staff FROM fault WHERE id=?', a.id))!.staff; await t.do('MY', 'cashier', 'fault.fixed', { id: a.id }); await t.do('MY', 'cashier', 'found.end', { id: b.id, ended: 'cleared' })
  await t.db.batch([t.db.q("WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i+1 FROM n WHERE i<100) INSERT INTO fault(id,entity,location,thing,wrong,stops,staff,at) SELECT 'f'||i,?1,?2,'x','x',0,?3,?4 FROM n", w.entity, w.store, by, t.now), t.db.q("WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i+1 FROM n WHERE i<200) INSERT INTO found_item(id,entity,location,thing,kept,staff,at) SELECT 'l'||i,?1,?2,'x','x',?3,?4 FROM n", w.entity, w.store, by, t.now)])
  await refuses(t.do('MY', 'cashier', 'fault.again', { id: a.id }), 'FAULT_MANY'); await refuses(t.do('MY', 'cashier', 'found.back', { id: b.id, kept: 'Till' }), 'FOUND_MANY')
})
