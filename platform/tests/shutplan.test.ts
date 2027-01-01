// The work plan on days on which the store is closed: a copied week leaves them out, and a planned day that closes is named.
import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { open } from './rig.ts'
import type { Rig } from './rig.ts'
import { DAY, localDay } from '../server/core.ts'
import { monday } from '../server/commands/roster.ts'
import type { Row } from '../server/core.ts'

let t: Rig
before(async () => { t = await open() }); after(async () => { await t.close() })
for (const [m, tz] of [['ID', 'Asia/Jakarta'], ['MY', 'Asia/Kuala_Lumpur']] as const) test(`${m}: nobody is planned on a closed day by copying a week`, async () => {
  const w = t.w[m], staff = (await t.db.one('SELECT id FROM staff WHERE entity=? AND handle=?', w.entity, `${m.toLowerCase()}.adviser`))!.id as string, plus = (d: string, n: number) => new Date(Date.parse(d) + n * DAY).toISOString().slice(0, 10), first = plus(monday(localDay(tz, t.now)), 7), then = plus(first, 7)
  const go = (op: string, input: Row) => t.do(m, 'manager', op, { location: w.store, ...input }), plan = async (week: string) => ((await t.view(m, 'manager', 'roster', { at: w.store, week })).items as Row[]).filter(r => r.staff === staff).map(r => r.day), named = async () => (await t.view(m, 'manager', 'hours', { at: w.store })).meets as Row[]
  await t.db.batch([t.db.q('DELETE FROM roster WHERE entity=?', w.entity)]); for (const n of [0, 2, 4]) await go('roster.add', { staff, day: plus(first, n), begins: '10:00', until: '17:00' })
  // Closed every Wednesday and on one Monday. One Wednesday opens all the same.
  await go('hours.week', { week: Array.from({ length: 7 }, (_, n) => n === 2 ? '' : '10:00-22:00') }); await go('hours.day', { day: then, shut: true })
  assert.equal((await go('roster.copy', { week: then })).copied, 1); assert.deepEqual(await plan(then), [plus(then, 4)])
  await go('hours.day', { day: plus(then, 2), shut: false, begins: '11:00', until: '15:00' }); assert.equal((await go('roster.copy', { week: then })).copied, 1); assert.deepEqual(await plan(then), [plus(then, 2), plus(then, 4)])
  // Somebody may still be planned by hand, as for a count. The store's hours name the day.
  assert.deepEqual(await named(), []); await go('roster.add', { staff, day: then, begins: '10:00', until: '12:00' }); assert.deepEqual(await named(), [{ day: then, guests: 0, orders: 0, staff: 1 }])
  await go('roster.add', { staff, day: then, begins: '13:00', until: '15:00' }); assert.equal((await named())[0]!.staff, 1, 'people, not hours'); await go('hours.drop', { day: then }); assert.deepEqual(await named(), [])
})
