// Permission to read a marketplace shop ends on a day. Before that day somebody hears of it, and a shop whose permission was renewed keeps running.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { conn, fresh, live, t, vendor } from './channel-rig.ts'
import { held, keep } from '../server/vendors/shared.ts'
import { health } from '../web/src/staff/channels/health.ts'
import { DAY, Db } from '../server/core.ts'
import type { Row } from '../server/core.ts'

const job = async (m: 'ID' | 'MY', who = 'channels') => { const x = ((await t.view(m, who, 'work')).work as Row[]).find(x => x.id === 'access'); return x ? [x.n, x.late, x.href] : null }
const ends = (id: string, at: number, state = 'verified') => t.db.batch([t.db.q('UPDATE connection SET grant_expires=?,grant_state=? WHERE id=?', at, state, id)])
for (const m of ['ID', 'MY'] as const) test(`${m}: a shop whose access runs out is work two weeks ahead`, async () => {
  await fresh(); const route = 'shopee-' + m.toLowerCase(); vendor('shopee', (await conn(m, route)).shop, m); const id = await live(m, route)
  await ends(id, t.now + 15 * DAY); assert.equal(await job(m), null); await ends(id, t.now + 13 * DAY); assert.deepEqual(await job(m), [1, 0, '/staff/channels']); assert.equal(await job(m, 'cashier'), null); assert.equal(await job(m === 'ID' ? 'MY' : 'ID'), null, 'another country')
  await ends(id, t.now + 2 * DAY); assert.equal((await job(m))![1], 1)
  await t.do(m, 'channels', 'connection.test', { id }); assert.equal(await job(m), null, 'the check of the shop asks for the new day')
  // After a new sign-in nothing is read until somebody checks the shop.
  await ends(id, t.now + 90 * DAY, 'none'); assert.deepEqual(await job(m), [1, 1, '/staff/channels'])
  await t.do(m, 'channels', 'connection.mode', { id, to: 'fixture', reason: 'By file' }); assert.equal(await job(m), null, 'a shop on files needs no access')
})
test('a renewed token moves the day on which the shop would stop', async () => {
  await fresh(); vendor('lazada', (await conn('ID', 'lazada-id')).shop, 'ID'); const id = await live('ID', 'lazada-id'), at = { env: t.env, now: t.now }, c = await conn('ID', 'lazada-id'), old = t.now + DAY, next = t.now + 30 * DAY
  const g = (access: string, accessUntil: number, refreshUntil: number) => ({ access, refresh: 'r', accessUntil, refreshUntil, ref: 'x' }), day = async () => (await conn('ID', 'lazada-id')).grant_expires, db = new Db(t.env.DB)
  await db.batch([await keep(at, c, g('a', t.now, old))]); await ends(id, old); await held(at, c, async () => g('b', t.now + 4 * 3600000, next)); assert.equal(await day(), next)
  // A day that the marketplace set for the whole permission is not the day of the token, so it stays.
  await db.batch([await keep(at, c, g('a', t.now, old))]); await ends(id, old + 5); await held(at, c, async () => g('b', t.now + 4 * 3600000, next)); assert.equal(await day(), old + 5)
  // A shop that somebody disconnected stays as it is.
  await db.batch([await keep(at, c, g('a', t.now, old))]); await ends(id, old, 'revoked'); await held(at, c, async () => g('b', t.now + 4 * 3600000, next)); assert.equal(await day(), old)
})
test('the page of a shop names the step that helps', () => {
  const now = 1e12, is = (o: Row) => { const h = health({ id: 'a', mode: 'monitored', stopped: null, missing: [], contract: true, sign_in: true, renew_by: now + 30 * DAY, grant_state: 'verified', grant_expires: now + 90 * DAY, last_ok: now, last_error: '', held: 0, ...o }, now); return [h.level, h.say, h.act].join(' ') }
  assert.equal(is({}), 'good monitored none'); assert.equal(is({ grant_expires: now + 13 * DAY }), 'warn renew renew'); assert.equal(is({ grant_expires: now + 13 * DAY, sign_in: false, renew_by: null }), 'warn recheck test')
  assert.equal(is({ grant_expires: now + 2 * DAY, held: 4 }), 'warn renew renew', 'close to the day it comes before held orders'); assert.equal(is({ grant_expires: now + 13 * DAY, held: 4 }), 'warn held held')
  assert.equal(is({ grant_state: 'none' }), 'bad access test', 'signed in already'); assert.equal(is({ grant_state: 'expired' }), 'bad access signin'); assert.equal(is({ mode: 'paused', grant_state: 'expired' }), 'bad paused signin', 'a used-up token does not help'); assert.equal(is({ mode: 'paused', grant_state: 'none' }), 'bad paused test')
})
