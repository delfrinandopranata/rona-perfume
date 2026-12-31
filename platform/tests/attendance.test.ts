// When people really worked, beside the plan.
import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { open, refuses } from './rig.ts'
import { staff } from '../tools/seed.ts'
import { DAY, localDay } from '../server/core.ts'
import type { Rig } from './rig.ts'
import type { Row } from '../server/core.ts'

const H = 3600000
let t: Rig
before(async () => { t = await open(); await t.db.batch([t.db.q('UPDATE session SET expires=?', t.now + 90 * DAY)]) }); after(async () => { await t.close() })
const job = async (m: 'ID' | 'MY', who: string) => ((await t.view(m, who, 'work')).work as Row[]).find(x => x.id === 'unstopped')?.n
for (const m of ['ID', 'MY'] as const) test(`${m}: people say when they start and stop, and a lead corrects what was forgotten`, async () => {
  const w = t.w[m], was = t.now, tz = m === 'ID' ? 'Asia/Jakarta' : 'Asia/Kuala_Lumpur', see = (who: string, week = localDay(tz, t.now)) => t.view(m, who, 'attendance', { at: w.store, week }), start = (who = 'cashier') => t.do(m, who, 'attend.start', { location: w.store }), stop = (id: string, who = 'cashier') => t.do(m, who, 'attend.stop', { id }), fix = (id: string, came: number, left: number, who = 'manager') => t.do(m, who, 'attend.fix', { id, came, left })
  const cashier = (await t.db.one('SELECT id FROM staff WHERE entity=? AND handle=?', w.entity, `${m.toLowerCase()}.cashier`))!.id, manager = (await t.db.one('SELECT id FROM staff WHERE entity=? AND handle=?', w.entity, `${m.toLowerCase()}.manager`))!.id, add = (came: number, left: number, who = 'manager', of = cashier) => t.do(m, who, 'attend.add', { location: w.store, staff: of, came, left })
  try {
    assert.equal((await see('cashier')).now, null); const a = await start(); await refuses(start(), 'ATTEND_ON'); assert.equal((await see('cashier')).now.id, a.id); await refuses(stop(a.id, 'adviser'), 'ATTEND_GONE')
    t.now += 4 * H; await stop(a.id); await refuses(stop(a.id), 'ATTEND_GONE'); let x = (await see('cashier', localDay(tz, was))).items as Row[]; assert.deepEqual(x.map(r => [r.came, r.left_at, r.own, r.fixed_by]), [[was, was + 4 * H, 1, null]])
    // Colleagues don't see each other's hours, a lead sees them all.
    await start('adviser'); assert.deepEqual(((await see('cashier', localDay(tz, was))).items as Row[]).map(r => r.staff), [cashier]); assert.equal(((await see('adviser', localDay(tz, was))).items as Row[]).some(r => r.staff === cashier), false); assert.deepEqual((await see('cashier')).people, [])
    await refuses(t.do(m, 'finance', 'attend.start', { location: w.store }), 'FORBIDDEN'); await refuses(t.do(m, 'cashier', 'attend.start', { location: t.w[m === 'ID' ? 'MY' : 'ID'].store }), 'LOCATION')
    // A correction keeps what the person said, also when it is corrected twice.
    await refuses(fix(a.id, was, was + 5 * H, 'cashier'), 'FORBIDDEN'); await refuses(fix(a.id, was, was + 5 * H), 'ATTEND_FUTURE'); await refuses(fix(a.id, was, was - H), 'ATTEND_SPAN'); await refuses(fix(a.id, was - 17 * H, was), 'ATTEND_SPAN')
    await fix(a.id, was - H, was + 3 * H); await fix(a.id, was - 2 * H, was + 2 * H); x = ((await see('manager', localDay(tz, was - 2 * H))).items as Row[]).filter(r => r.id === a.id); assert.deepEqual([x[0].came, x[0].left_at, x[0].first_came, x[0].first_left], [was - 2 * H, was + 2 * H, was, was + 4 * H]); assert(x[0].fixed_by)
    await refuses(add(was + H, was + 3 * H), 'ATTEND_TWICE'); await refuses(add(was - 63 * DAY, was - 63 * DAY + H), 'ATTEND_OLD'); await refuses(add(was - 3 * H, was - 2.5 * H, 'manager', manager), 'ATTEND_SELF'); await add(was + 2 * H, was + 3 * H); await add(was - 3 * H, was - 2 * H)
    await refuses(add(was - 5 * H, was - 4 * H, 'manager', (await t.db.one('SELECT id FROM staff WHERE entity=? AND handle=?', w.entity, `${m.toLowerCase()}.finance`))!.id), 'ROSTER_STAFF')
    // A forgotten stop doesn't keep anybody from starting again. A lead hears of it, but not of their own.
    const b = (await t.db.one('SELECT id,came FROM attendance WHERE entity=? AND left_at IS NULL', w.entity))!; const own = await start('manager'); assert.equal(await job(m, 'owner'), undefined); t.now = b.came + 17 * H; await refuses(stop(b.id, 'adviser'), 'ATTEND_LONG'); assert.equal((await see('adviser')).now, null); await start('adviser')
    assert.equal(await job(m, 'manager'), 1); assert.equal(await job(m, 'owner'), 2); assert.equal(await job(m, 'cashier'), undefined); assert.deepEqual(((await see('manager')).forgotten as Row[]).map(r => r.id), [b.id]); assert.deepEqual((await see('adviser')).forgotten, [])
    await refuses(fix(own.id, b.came, b.came + H), 'ATTEND_SELF'); await fix(b.id, b.came, b.came + 8 * H); await fix(own.id, b.came, b.came + 8 * H, 'owner'); assert.equal(await job(m, 'owner'), undefined)
    await refuses(t.do(m === 'ID' ? 'MY' : 'ID', 'owner', 'attend.fix', { id: a.id, came: was, left: was + H }), 'ATTEND_GONE')
  } finally { t.now = was }
})
test('a manager of another store corrects nothing here, and midnight belongs to the day of the start', async () => {
  const w = t.w.ID, was = t.now; w.who.lead = await staff(t.env, w.entity, 'id.lead', [['manager', w.second!]], t.now); const cashier = (await t.db.one("SELECT id FROM staff WHERE entity=? AND handle='id.cashier'", w.entity))!.id, day = localDay('Asia/Jakarta', was - 9 * DAY), late = Date.parse(day + 'T22:00:00+07:00')
  const n = await t.do('ID', 'manager', 'attend.add', { location: w.store, staff: cashier, came: late, left: late + 4 * H }); await refuses(t.do('ID', 'lead', 'attend.fix', { id: n.id, came: late, left: late + H }), 'LOCATION'); await refuses(t.view('ID', 'lead', 'attendance', { at: w.store }), 'LOCATION')
  assert.equal(((await t.view('ID', 'cashier', 'attendance', { at: w.store, week: day })).items as Row[]).find(r => r.id === n.id)!.day, day)
})
