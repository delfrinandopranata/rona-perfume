// Planned hours that were entered wrongly are changed where they stand, and the person hears of it.
import test, { afterEach, beforeEach } from 'node:test'
import assert from 'node:assert/strict'
import { open, refuses } from './rig.ts'
import { staff } from '../tools/seed.ts'
import { DAY, localDay } from '../server/core.ts'
import type { Rig } from './rig.ts'
import type { Row } from '../server/core.ts'

let t: Rig; beforeEach(async () => { t = await open() }); afterEach(() => t.close())
type M = 'ID' | 'MY'
const team = async (m: M) => {
  const w = t.w[m], tz = m === 'ID' ? 'Asia/Jakarta' : 'Asia/Kuala_Lumpur', on = (n: number) => localDay(tz, t.now + n * DAY); for (const [name, role] of [['one', 'cashier'], ['two', 'adviser'], ['boss', 'manager']] as const) w.who[name] = await staff(t.env, w.entity, `${m.toLowerCase()}.${name}`, [[role, w.store]], t.now)
  const plan = async (name: string, n: number, begins = '09:00', until = '17:00') => (await t.do(m, 'boss', 'roster.add', { location: w.store, staff: w.who[name]!.staff, day: on(n), begins, until })).id as string, edit = (id: string, begins: string, until: string, by = 'boss') => t.do(m, by, 'roster.edit', { id, begins, until })
  const news = async (name: string) => (((await t.view(m, name, 'roster')).news ?? []) as Row[]).map(r => [r.kind, r.begins, r.until]).sort(), read = async (name: string) => t.do(m, name, 'roster.read', { ids: ((await t.view(m, name, 'roster')).news as Row[]).map(r => r.id) }), row = async (id: string) => (await t.db.one('SELECT * FROM roster WHERE id=?', id))!
  return { w, on, plan, edit, news, read, row }
}
for (const m of ['ID', 'MY'] as const) test(`[R017] ${m}: planned hours are changed, and the person hears the old and the new ones`, async () => {
  const { plan, edit, news, read, row } = await team(m), id = await plan('one', 3); await edit(id, '10:00', '18:30'); const r = await row(id); assert.deepEqual([r.begins, r.until], ['10:00', '18:30']); assert.deepEqual(await news('one'), [['added', '10:00', '18:30']], 'the first hours were never read'); await read('one')
  await edit(id, '12:00', '24:00'); assert.deepEqual(await news('one'), [['added', '12:00', '24:00'], ['removed', '10:00', '18:30']]); await edit(id, '10:00', '18:30'); assert.deepEqual(await news('one'), [], 'a change that was taken back is no news'); assert.deepEqual(await news('two'), [])
})
test('[R017] nobody works twice at once, and the hours themselves are not in their own way', async () => {
  const { plan, edit } = await team('ID'), a = await plan('one', 3, '09:00', '12:00'); await plan('one', 3, '13:00', '17:00'); await edit(a, '10:00', '13:00'); await refuses(edit(a, '10:00', '13:30'), 'ROSTER_TWICE'); await refuses(edit(a, '10:00', '13:00'), 'ROSTER_SAME'); await refuses(edit(a, '13:00', '10:00'), 'ROSTER_HOURS'); await refuses(edit(a, '10:10', '13:00'), 'ROSTER_HOURS')
})
test('[R017] hours on offer stay on offer, and hours that a colleague wants are answered first', async () => {
  const { w, plan, edit, row } = await team('ID'), id = await plan('one', 3); await t.do('ID', 'one', 'roster.offer', { id, offer: true }); await edit(id, '10:00', '17:00'); assert.ok((await row(id)).offered_at); await t.do('ID', 'two', 'roster.take', { id, take: true }); await refuses(edit(id, '11:00', '17:00'), 'ROSTER_WAITS')
  await t.do('ID', 'boss', 'roster.pass', { id, taker: w.who.two!.staff, grant: true }); await edit(id, '11:00', '17:00'); assert.equal((await row(id)).staff, w.who.two!.staff)
})
test('[R017] only who leads the store changes them, and a day that is over stays', async () => {
  const { w, on, plan, edit } = await team('ID'), id = await plan('one', 3); await refuses(edit(id, '10:00', '17:00', 'one'), 'FORBIDDEN'); w.who.far = await staff(t.env, w.entity, 'id.far', [['manager', w.second!]], t.now); await refuses(edit(id, '10:00', '17:00', 'far'), 'LOCATION'); await refuses(t.do('MY', 'owner', 'roster.edit', { id, begins: '10:00', until: '17:00' }), 'ROSTER_GONE')
  await t.db.q('UPDATE roster SET day=? WHERE id=?', on(-1), id).run(); await refuses(edit(id, '10:00', '17:00'), 'ROSTER_OVER')
})
