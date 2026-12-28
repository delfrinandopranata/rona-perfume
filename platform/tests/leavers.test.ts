// People who leave: what they left open is finished by someone else, a lost link is made again, and a company keeps an owner.
import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { open } from './rig.ts'
import type { Rig } from './rig.ts'
import * as auth from '../server/auth.ts'
import { DAY } from '../server/core.ts'
import type { Row } from '../server/core.ts'
import type { Role } from '../server/bus.ts'
import { staff } from '../tools/seed.ts'

let t: Rig
before(async () => { t = await open() }); after(async () => { await t.close() })
const markets = ['ID', 'MY'] as const
type M = typeof markets[number]
const code = (e: Promise<unknown>) => e.then(() => 'done', (x: Row) => String(x.code))
const jobs = async (m: M, who: string) => ((await t.view(m, who, 'console')).work as Row[])
const n = async (m: M, who: string, id: string) => (await jobs(m, who)).find(x => x.id === id)?.n ?? 0
const row = async (m: M, who: string, id: string) => ((await t.view(m, who, 'shifts')).items as Row[]).find(x => x.id === id)!
const hire = async (m: M, who: string, grants: [Role, string?][], person?: string) => { t.w[m].who[who] = await staff(t.env, t.w[m].entity, `${m.toLowerCase()}.${who}`, grants, t.now, person); return t.w[m].who[who] }

test('R053 a till left open by someone who left is counted by a manager, and someone else approves the difference', async () => {
  for (const m of markets) {
    const w = t.w[m], gone = await hire(m, 'leaver', [['cashier', w.store]]); await hire(m, 'second', [['manager', w.store]]); await hire(m, 'far', [['manager', w.warehouse]])
    const sh = (await t.do(m, 'leaver', 'shift.open', { till: w.till, float: 1000 })).id as string, close = (who: string) => t.do(m, who, 'shift.close', { shift: sh, counted: 900 })
    assert.equal(await code(close('manager')), 'SHIFT', 'a till belongs to its cashier while they work'); assert.equal((await row(m, 'manager', sh)).left_open, 0); assert.equal(await n(m, 'manager', 'left'), 0)
    await t.do(m, 'owner', 'staff.suspend', { id: gone.staff, reason: 'Left' })
    assert.equal(await n(m, 'manager', 'left'), 1); assert.equal((await row(m, 'manager', sh)).left_open, 1); assert.equal((await row(m, 'finance', sh)).left_open, 0)
    assert.equal(await code(close('cashier')), 'SHIFT', 'another cashier still cannot'); assert.equal(await code(close('far')), 'SHIFT', 'nor a manager of another place'); assert.equal(await n(m, 'far', 'left'), 0)
    assert.equal(await code(t.do(m, 'manager', 'shift.cash', { shift: sh, kind: 'drop', amount: 1, reason: 'x' })), 'SHIFT', 'only the count is open to a manager')
    assert.equal((await close('manager')).state, 'variance'); const r = await row(m, 'manager', sh); assert.equal(r.closer, w.who.manager!.name); assert.equal(r.mine, 1)
    // Whoever counted does not approve their own count, with another account either.
    await hire(m, 'manager-too', [['manager', '*']], w.who.manager!.person); const yes = (who: string) => t.do(m, who, 'shift.approve', { shift: sh, reason: 'Counted again' })
    assert.equal(await n(m, 'manager', 'shift'), 0); assert.equal(await n(m, 'manager-too', 'shift'), 0); assert.equal(await n(m, 'second', 'shift'), 1)
    assert.equal(await code(yes('manager')), 'SELF_APPROVAL'); assert.equal(await code(yes('manager-too')), 'SELF_APPROVAL'); assert.equal(await code(yes('second')), 'done')
    assert.equal(await code(t.do(m, 'cashier', 'shift.open', { till: w.till, float: 0 })), 'done', 'the till is free again')
    await t.db.batch([t.db.q("UPDATE shift SET state='sealed',counted=0,expected=0 WHERE entity=? AND state='open'", w.entity)]);
  }
})
test('R053 so is one from an earlier day, or of someone who no longer holds a till in that store', async () => {
  for (const m of markets) {
    const w = t.w[m], was = t.now, moved = await hire(m, 'moved', [['cashier', w.store]]), start = async () => (await t.do(m, 'moved', 'shift.open', { till: w.till, float: 500 })).id as string
    const a = await start(); await t.do(m, 'owner', 'staff.grants', { id: moved.staff, grants: ['cashier@' + w.warehouse], reason: 'Moved' }); assert.equal((await t.do(m, 'manager', 'shift.close', { shift: a, counted: 500 })).state, 'sealed')
    await t.do(m, 'owner', 'staff.grants', { id: moved.staff, grants: ['cashier@' + w.store], reason: 'Back' }); const b = await start(); assert.equal(await code(t.do(m, 'manager', 'shift.close', { shift: b, counted: 500 })), 'SHIFT')
    try { t.now += DAY; assert.equal(await n(m, 'manager', 'left'), 1); assert.equal((await t.do(m, 'manager', 'shift.close', { shift: b, counted: 500 })).state, 'sealed') } finally { t.now = was }
  }
})
const enter = async (invite: string, now: number) => { const a = await auth.enrol(t.env, { invite }, now) as Row; return await auth.enrol(t.env, { invite, code: await auth.totp(a.secret, Math.floor(now / 30000)) }, now) as Row }
const made = async (m: M, who: string, op: string, i: Row) => { const r = await t.do(m, who, op, i), k = r.link ?? r.id, invite = auth.once.get(k)!; auth.once.delete(k); return { id: r.id as string, invite } }
test('R005 a sign-in link that ran out is made again, ends the earlier ones and works once', async () => {
  const w = t.w.ID, was = t.now, first = await made('ID', 'owner', 'staff.invite', { handle: 'late.one', name: 'Late', grants: ['cashier'] }), item = async () => ((await t.view('ID', 'owner', 'staff')).items as Row[]).find(x => x.id === first.id)!
  assert.equal((await item()).link, t.now + 2 * DAY)
  try {
    const early = await made('ID', 'owner', 'staff.link', { id: first.id }); assert.equal(await code(enter(first.invite, t.now)), 'INVITE', 'the first link has ended though its time has not')
    t.now += 2 * DAY + 1; w.who.owner!.stepUp = t.now + 3600000; await hire('ID', 'admin2', [['admin', '*']]); assert.equal(await code(enter(early.invite, t.now)), 'INVITE', 'two days and no more'); assert((await item()).link < t.now)
    const next = await made('ID', 'admin2', 'staff.link', { id: first.id })
    const k = await enter(next.invite, t.now); assert.equal(k.handle, 'late.one'); assert.equal(await code(enter(next.invite, t.now)), 'INVITE', 'it works once')
    assert.equal(await code(t.do('ID', 'owner', 'staff.link', { id: first.id })), 'NO_LINK', 'an active person needs none'); assert.equal((await item()).link, null)
    // The recovery link lasts an hour, and so does the one that replaces it.
    const back = await auth.recover(t.env, { handle: 'late.one', recovery: k.recovery }, '1.1.1.1', t.now), again = await made('ID', 'owner', 'staff.link', { id: first.id }); assert.equal((await item()).link, t.now + 3600000); assert.equal(await code(enter(back.invite, t.now)), 'INVITE')
    assert.equal(await code(enter(again.invite, t.now + 3600001)), 'INVITE'); assert.equal(await code(enter(again.invite, t.now + 1000)), 'done')
    // Nobody can read a link later, and the trail names who made it.
    const trail = await t.db.all("SELECT * FROM audit WHERE op='staff.link' AND object=?", first.id), all = JSON.stringify([trail, await t.db.all('SELECT * FROM idem'), await t.db.all('SELECT * FROM invite')])
    assert.deepEqual(new Set(trail.map(x => x.person)), new Set([w.who.owner!.person, w.who.admin2!.person])); for (const x of [first, early, next, again]) assert(!all.includes(x.invite))
  } finally { t.now = was }
})
test('R005 who may make a link, and for whom', async () => {
  const w = t.w.MY, boss = await made('MY', 'owner', 'staff.invite', { handle: 'my.boss', name: 'Boss', grants: ['owner'] }), helper = await made('MY', 'owner', 'staff.invite', { handle: 'my.helper', name: 'Helper', grants: ['cashier'] }), self = await made('MY', 'owner', 'staff.invite', { handle: 'my.self', name: 'Self', person: w.who.owner!.person, grants: ['cashier'] })
  await hire('MY', 'admin2', [['admin', '*']]); await hire('MY', 'near-owner', [['owner', w.store]]); const ask = (who: string, id: string) => code(t.do('MY', who, 'staff.link', { id }))
  assert.equal(await ask('manager', helper.id), 'FORBIDDEN'); assert.equal(await ask('near-owner', helper.id), 'COMPANY_ONLY'); assert.equal(await ask('admin2', boss.id), 'FORBIDDEN'); assert.equal(await ask('owner', self.id), 'SELF_LINK'); assert.equal(await ask('admin2', helper.id), 'done')
  assert.equal(await code(t.do('ID', 'owner', 'staff.link', { id: helper.id })), 'STAFF', 'the other company has its own people')
  const step = w.who.owner!.stepUp; w.who.owner!.stepUp = 0; assert.equal(await ask('owner', helper.id), 'STEP_UP'); w.who.owner!.stepUp = step
  await t.do('MY', 'owner', 'staff.suspend', { id: helper.id, reason: 'Never came' }); assert.equal(await ask('owner', helper.id), 'NO_LINK', 'someone switched off stays off')
})
test('R005 a company always keeps an owner who can sign in', async () => {
  for (const m of markets) {
    const w = t.w[m], owner = w.who.owner!.staff, drop = (who: string, id: string) => code(t.do(m, who, 'staff.grants', { id, grants: ['manager'], reason: 'New job' }))
    // Not counted: an owner who was only invited, one for a single store, and one who was switched off.
    await made(m, 'owner', 'staff.invite', { handle: m + '.soon', name: 'Soon', grants: ['owner'] }); await hire(m, 'one-store', [['owner', w.store]]); const off = await hire(m, 'off', [['owner', '*']]); await t.do(m, 'owner', 'staff.suspend', { id: off.staff, reason: 'Left' })
    assert.equal(await drop('owner', owner), 'LAST_OWNER'); assert.equal((await t.db.one("SELECT count(*) n FROM staff_grant WHERE staff=? AND role='owner'", owner))!.n, 1, 'nothing was changed')
    const two = await hire(m, 'two', [['owner', '*']])
    const both = await Promise.all([drop('owner', two.staff), drop('two', owner)]); assert.deepEqual(both.toSorted(), ['LAST_OWNER', 'done'], both.join())
    const stays = both[0] === 'done' ? 'owner' : 'two', left = both[0] === 'done' ? two.staff : owner; assert.equal(await code(t.do(m, stays, 'staff.grants', { id: left, grants: ['owner', 'admin'], reason: 'Again' })), 'done')
    // One owner loses the role while their own order to switch the other one off is under way.
    const other = stays === 'owner' ? 'two' : 'owner', seat = (who: string) => t.w[m].who[who].staff; assert.equal(await drop(stays, seat(other)), 'done'); assert.equal(await code(t.do(m, other, 'staff.suspend', { id: seat(stays), reason: 'Left' })), 'LAST_OWNER'); await t.do(m, stays, 'staff.grants', { id: seat(other), grants: ['owner', 'admin'], reason: 'Again' })
    const off2 = await Promise.all([code(t.do(m, 'owner', 'staff.suspend', { id: two.staff, reason: 'x' })), code(t.do(m, 'two', 'staff.suspend', { id: owner, reason: 'x' }))]); assert.equal(off2.filter(x => x === 'done').length, 1, off2.join())
    assert((await t.db.one("SELECT count(*) n FROM staff t JOIN staff_grant g ON g.staff=t.id WHERE t.entity=? AND t.state='active' AND g.role='owner' AND g.location='*'", w.entity))!.n >= 1)
  }
})
