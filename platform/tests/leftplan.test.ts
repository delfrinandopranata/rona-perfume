// What becomes of planned hours and requests for days off when somebody leaves or works elsewhere.
import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { open } from './rig.ts'
import { staff } from '../tools/seed.ts'
import { DAY, localDay } from '../server/core.ts'
import type { Rig } from './rig.ts'
import type { Row } from '../server/core.ts'
import type { Role } from '../server/bus.ts'

let t: Rig
before(async () => { t = await open() }); after(async () => { await t.close() })
const markets = ['ID', 'MY'] as const, on = (m: string, n: number) => localDay(m === 'ID' ? 'Asia/Jakarta' : 'Asia/Kuala_Lumpur', t.now + n * DAY)
type M = typeof markets[number]
const hire = async (m: M, who: string, grants: [Role, string?][]) => (t.w[m].who[who] = await staff(t.env, t.w[m].entity, `${m.toLowerCase()}.${who}`, grants, t.now))
const plan = async (m: M, who: string, n: number, location = t.w[m].store) => (await t.do(m, 'owner', 'roster.add', { location, staff: t.w[m].who[who]!.staff, day: on(m, n), begins: '09:00', until: '17:00' })).id as string
const row = (id: string) => t.db.one('SELECT staff,offered_at IS NOT NULL offered,taker FROM roster WHERE id=?', id)
const job = async (m: M) => ((await t.view(m, 'manager', 'work')).work as Row[]).find(x => x.id === 'dayoff')?.n ?? 0

for (const m of markets) {
  test(`${m}: the planned hours of somebody who left go on offer, and a colleague can have them`, async () => {
    const w = t.w[m], gone = (await hire(m, 'goes', [['cashier', w.store]])).staff, mate = (await hire(m, 'stays', [['adviser', w.store]])).staff
    const today = await plan(m, 'goes', 0), next = await plan(m, 'goes', 5), other = await plan(m, 'stays', 6); await t.db.batch([t.db.q("INSERT INTO roster(id,entity,location,staff,day,begins,until,planned_by,at) SELECT 'rs_old'||?1,entity,location,staff,?2,begins,until,planned_by,at FROM roster WHERE id=?3", m, on(m, -3), today)])
    await t.do(m, 'stays', 'roster.offer', { id: other, offer: true }); await t.do(m, 'goes', 'roster.take', { id: other, take: true })
    await t.do(m, 'goes', 'dayoff.ask', { first: on(m, 20), last: on(m, 21) }); assert.equal(await job(m), 1)
    await t.do(m, 'owner', 'staff.suspend', { id: gone, reason: 'Left' })
    assert.deepEqual([(await row(today))!.offered, (await row(next))!.offered, (await row('rs_old' + m))!.offered], [1, 1, 0], 'days that are over stay as they were')
    assert.deepEqual([(await row(other))!.offered, (await row(other))!.taker], [1, null], 'somebody else can take what the leaver would have taken over')
    assert.equal(await job(m), 0); assert.equal(await t.db.one("SELECT 1 FROM day_off WHERE staff=? AND state='pending'", gone), null)
    await t.do(m, 'stays', 'roster.take', { id: next, take: true }); await t.do(m, 'manager', 'roster.pass', { id: next, taker: mate, grant: true }); assert.deepEqual([(await row(next))!.staff, (await row(next))!.offered], [mate, 0])
  })
  test(`${m}: so do those at a store where somebody no longer works, and only those`, async () => {
    const w = t.w[m], who = (await hire(m, 'moves', [['cashier', '*']])).staff, here = await plan(m, 'moves', 8), there = await plan(m, 'moves', 9, w.warehouse); await t.do(m, 'moves', 'dayoff.ask', { first: on(m, 30), last: on(m, 30) })
    await t.do(m, 'owner', 'staff.grants', { id: who, grants: ['cashier@' + w.warehouse], reason: 'Moved' }); assert.deepEqual([(await row(here))!.offered, (await row(there))!.offered], [1, 0]); assert.ok(await t.db.one("SELECT 1 FROM day_off WHERE staff=? AND state='pending'", who), 'the request goes along')
    await t.do(m, 'owner', 'staff.grants', { id: who, grants: ['finance'], reason: 'Office' }); assert.equal((await row(there))!.offered, 1); assert.equal(await t.db.one("SELECT 1 FROM day_off WHERE staff=? AND state='pending'", who), null)
  })
  test(`${m}: a request of somebody who had left before this is no work any more`, async () => {
    const who = (await hire(m, 'before', [['cashier', t.w[m].store]])).staff; await t.do(m, 'before', 'dayoff.ask', { first: on(m, 40), last: on(m, 40) }); assert.equal(await job(m), 1)
    await t.db.batch([t.db.q("UPDATE staff SET state='suspended' WHERE id=?", who)]); assert.equal(await job(m), 0)
  })
}
