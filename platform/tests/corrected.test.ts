// What a store wrote down can be put right while it is open: something broken, something found and a one-time task.
import test, { after, before } from 'node:test'
import assert from 'node:assert/strict'
import { open, refuses } from './rig.ts'
import { DAY, localDay } from '../server/core.ts'
import { staff } from '../tools/seed.ts'
import type { Rig } from './rig.ts'
import type { Row } from '../server/core.ts'

let t: Rig; before(async () => { t = await open() }); after(() => t.close())
const row = async (m: 'ID' | 'MY', view: string, id: string) => ((await t.view(m, 'manager', view, { at: t.w[m].store })).items as Row[]).find(r => r.id === id)!
for (const m of ['ID', 'MY'] as const) {
  const tz = m === 'ID' ? 'Asia/Jakarta' : 'Asia/Kuala_Lumpur', other = m === 'ID' ? 'MY' : 'ID'
  test(`${m}: a report of something broken is put right, also when it stops sales after all, and keeps its repair`, async () => {
    const { id } = await t.do(m, 'cashier', 'fault.add', { location: t.w[m].store, thing: 'Cashbox', wrong: 'Stuck', stops: false }); await t.do(m, 'manager', 'fault.plan', { id, repair: 'Electrician', ready: localDay(tz, t.now + DAY) }); const was = await row(m, 'faults', id)
    t.now += 60000; const edit = (who = 'adviser', market = m as 'ID' | 'MY') => t.do(market, who, 'fault.edit', { id, thing: 'Card reader', wrong: 'No card works', stops: true }); await edit(); assert.deepEqual(await row(m, 'faults', id), { ...was, thing: 'Card reader', wrong: 'No card works', stops: 1 })
    await refuses(edit('finance'), 'FORBIDDEN'); await refuses(edit('manager', other), 'FAULT_GONE'); await t.do(m, 'cashier', 'fault.fixed', { id }); await refuses(edit(), 'FAULT_GONE')
  })
  test(`${m}: a found item is described better and moved to another place, until it has left the store`, async () => {
    const { id } = await t.do(m, 'cashier', 'found.add', { location: t.w[m].store, thing: 'Scarf', kept: 'Till' }), was = await row(m, 'found', id)
    t.now += 60000; const edit = (who = 'adviser', market = m as 'ID' | 'MY') => t.do(market, who, 'found.edit', { id, thing: 'Blue scarf', kept: 'Safe' }); await edit(); assert.deepEqual(await row(m, 'found', id), { ...was, thing: 'Blue scarf', kept: 'Safe' })
    await refuses(edit('finance'), 'FORBIDDEN'); await refuses(edit('manager', other), 'FOUND_GONE'); await t.do(m, 'cashier', 'found.end', { id, ended: 'returned' }); await refuses(edit(), 'FOUND_GONE')
  })
  test(`${m}: a one-time task gets other words, and keeps its words when only the day changes`, async () => {
    const day = (n: number) => localDay(tz, t.now + n * DAY), { id } = await t.do(m, 'manager', 'errand.add', { location: t.w[m].store, task: 'Pant the wall', due: day(1) })
    await t.do(m, 'manager', 'errand.plan', { id, due: day(1), task: 'Paint the wall' }); assert.equal((await row(m, 'errands', id)).task, 'Paint the wall'); await t.do(m, 'manager', 'errand.plan', { id, due: day(2) }); const r = await row(m, 'errands', id); assert.deepEqual([r.task, r.due], ['Paint the wall', day(2)])
    await refuses(t.do(m, 'manager', 'errand.plan', { id, due: day(2), task: ' ' }), 'INPUT'); await t.do(m, 'cashier', 'errand.done', { id, done: true }); await refuses(t.do(m, 'manager', 'errand.plan', { id, due: day(2), task: 'X' }), 'ERRAND_DONE')
  })
}
test('somebody of another store can not change what this one wrote down', async () => {
  const w = t.w.ID, a = await t.do('ID', 'cashier', 'fault.add', { location: w.store, thing: 'Lamp', wrong: 'Dark', stops: false }), b = await t.do('ID', 'cashier', 'found.add', { location: w.store, thing: 'Key', kept: 'Till' }); w.who.far = await staff(t.env, w.entity, 'id.far', [['manager', w.second!]], t.now)
  await refuses(t.do('ID', 'far', 'fault.edit', { id: a.id, thing: 'X', wrong: 'X', stops: true }), 'LOCATION'); await refuses(t.do('ID', 'far', 'found.edit', { id: b.id, thing: 'X', kept: 'X' }), 'LOCATION')
})
