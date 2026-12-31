// Each person's own working day on the start page.
import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { open, refuses } from './rig.ts'
import { DAY, localDay } from '../server/core.ts'
import type { Rig } from './rig.ts'

const H = 3600000
let t: Rig
before(async () => { t = await open(); await t.db.batch([t.db.q('UPDATE session SET expires=?', t.now + 90 * DAY)]) }); after(async () => { await t.close() })
for (const m of ['ID', 'MY'] as const) test(`${m}: the start page knows when and where somebody works, and with whom`, async () => {
  const w = t.w[m], was = t.now, tz = m === 'ID' ? 'Asia/Jakarta' : 'Asia/Kuala_Lumpur', off = m === 'ID' ? 7 : 8, day = localDay(tz, was + DAY), next = localDay(tz, was + 3 * DAY), at = (h: number) => { t.now = Date.parse(day) + (h - off) * H }
  const who = async (n: string) => (await t.db.one('SELECT id FROM staff WHERE entity=? AND handle=?', w.entity, `${m.toLowerCase()}.${n}`))!.id as string, plan = async (n: string, on: string, begins: string, until: string) => t.do(m, 'manager', 'roster.add', { location: w.store, staff: await who(n), day: on, begins, until }), see = (n = 'cashier') => t.view(m, n, 'myday')
  try {
    assert.deepEqual(await see(), { now: null, next: null })
    await plan('cashier', day, '10:00', '14:00'); await plan('cashier', day, '16:00', '20:00'); await plan('cashier', next, '09:00', '12:00'); await plan('adviser', day, '09:00', '12:00'); await plan('manager', day, '14:00', '16:00')
    let x = (await see()).next; assert.deepEqual([x.day, x.begins, x.today, x.beside], [day, '10:00', false, []])
    // Only those whose hours meet count as company, not whoever comes later that day.
    at(8); x = (await see()).next; assert.deepEqual([x.location, x.begins, x.until, x.today, x.beside], [w.store, '10:00', '14:00', true, [`${m.toLowerCase()}.adviser`]]); assert.equal((await see('manager')).next.beside.length, 0)
    const a = await t.do(m, 'cashier', 'attend.start', { location: w.store }); assert.equal((await see()).now.id, a.id); assert.equal((await see('adviser')).now, null); assert.equal((await see('adviser')).next.beside[0], `${m.toLowerCase()}.cashier`)
    at(14); await t.do(m, 'cashier', 'attend.stop', { id: a.id }); x = await see(); assert.equal(x.now, null); assert.deepEqual([x.next.begins, x.next.today], ['16:00', true])
    at(20); x = (await see()).next; assert.deepEqual([x.day, x.begins, x.today], [next, '09:00', false]); assert.equal((await see('adviser')).next, null)
    // Just after midnight in the store it is still the day before by universal time.
    t.now = Date.parse(next) - off * H + 60000; assert.equal((await see()).next.today, true)
    await refuses(see('finance'), 'FORBIDDEN')
  } finally { t.now = was }
})
