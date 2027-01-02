// Hours that nobody worked are taken off the record, and the person sees who did it and why.
import test, { afterEach, beforeEach } from 'node:test'
import assert from 'node:assert/strict'
import { open, refuses } from './rig.ts'
import { staff } from '../tools/seed.ts'
import { DAY, localDay } from '../server/core.ts'
import type { Rig } from './rig.ts'
import type { Row } from '../server/core.ts'

const H = 3600000
let t: Rig; beforeEach(async () => { t = await open() }); afterEach(() => t.close())
type M = 'ID' | 'MY'
const zone = { ID: 'Asia/Jakarta', MY: 'Asia/Kuala_Lumpur' } as const
const person = async (m: M, name: string) => (await t.db.one('SELECT id FROM staff WHERE entity=? AND handle=?', t.w[m].entity, `${m.toLowerCase()}.${name}`))!.id as string
const see = (m: M, who: string, at: number) => t.view(m, who, 'attendance', { at: t.w[m].store, week: localDay(zone[m], at) })
const drop = (m: M, id: string, who = 'manager', reason = 'Written down for the wrong person') => t.do(m, who, 'attend.drop', { id, reason })
const add = async (m: M, came: number, left: number, name = 'cashier') => (await t.do(m, 'manager', 'attend.add', { location: t.w[m].store, staff: await person(m, name), came, left })).id as string
for (const m of ['ID', 'MY'] as const) test(`${m}: hours are taken off, and the person sees who did it and why`, async () => {
  const came = t.now - 20 * H, id = await add(m, came, came + 3 * H), month = async () => JSON.stringify(await t.view(m, 'manager', 'monthhours', { at: t.w[m].store, ym: localDay(zone[m], came).slice(0, 7) })), before = await month(); await drop(m, id); assert.notEqual(await month(), before)
  const x = await see(m, 'cashier', came), boss = (await t.db.one('SELECT name FROM staff WHERE id=?', await person(m, 'manager')))!.name; assert.equal((x.items as Row[]).some(r => r.id === id), false); assert.deepEqual((x.gone as Row[]).map(r => [r.id, r.came, r.left_at, r.reason, r.by]), [[id, came, came + 3 * H, 'Written down for the wrong person', boss]])
  assert.deepEqual((await see(m, 'adviser', came)).gone, [], 'colleagues see nothing of it'); assert.equal(((await see(m, 'manager', came)).gone as Row[]).length, 1); assert.deepEqual((await see(m, 'manager', came - 7 * DAY)).gone, [])
  await refuses(drop(m, id), 'ATTEND_GONE'); await add(m, came, came + 3 * H)
})
test('a start by accident is taken off, and the person can start again', async () => {
  const { id } = await t.do('ID', 'cashier', 'attend.start', { location: t.w.ID.store }); await drop('ID', id, 'owner'); assert.equal((await see('ID', 'cashier', t.now)).now, null); assert.equal(((await see('ID', 'cashier', t.now)).gone as Row[])[0]!.left_at, null); await t.do('ID', 'cashier', 'attend.start', { location: t.w.ID.store })
})
test('nobody takes off their own hours, those of another store or very old ones', async () => {
  const w = t.w.ID, came = t.now - 20 * H, id = await add('ID', came, came + H), own = await t.do('ID', 'manager', 'attend.start', { location: w.store }); w.who.far = await staff(t.env, w.entity, 'id.far', [['manager', w.second!]], t.now)
  await refuses(drop('ID', own.id), 'ATTEND_SELF'); await refuses(drop('ID', id, 'cashier'), 'FORBIDDEN'); await refuses(drop('ID', id, 'far'), 'LOCATION'); await refuses(drop('MY', id, 'owner'), 'ATTEND_GONE'); await refuses(drop('ID', id, 'manager', ' '), 'INPUT')
  await t.db.q('UPDATE attendance SET came=?,left_at=? WHERE id=?', t.now - 63 * DAY, t.now - 63 * DAY + H, id).run(); await refuses(drop('ID', id), 'ATTEND_OLD')
})
