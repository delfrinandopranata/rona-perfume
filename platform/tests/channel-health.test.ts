// What the marketplace overview says first: how each shop is, one next step, and which promises may fail today. Requirements R065, R072 and R075.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { join } from 'node:path'
import { fresh, load, t } from './channel-rig.ts'
import { LATE, health, ladder, needs, risks, undated, urgent } from '../web/src/staff/channels/health.ts'
import type { Row } from '../server/core.ts'

const { words } = await import(join(import.meta.dirname, '../web/src/staff/channels/lang.ts')) as { words: Record<string, string[]> }
const now = 1e12, day = 864e5, shop = (o: Row = {}): Row => ({ id: 'a', mode: 'monitored', stopped: null, missing: [], contract: true, sign_in: true, renew_by: now + 90 * day, grant_state: 'verified', grant_expires: now + 90 * day, last_ok: now - 6e5, last_error: '', held: 0, ...o })
const is = (o: Row, hand = 0) => { const h = health(shop(o), now, hand); return [h.level, h.say, h.act, h.to].filter(Boolean).join(' ') }

test('R065 setting up a shop always names one step, in the order it has to be done', () => {
  const s = { mode: 'fixture', missing: ['KEY'], contract: false, renew_by: null, grant_state: 'none', grant_expires: null, last_ok: null }
  assert.equal(is({ ...s, mode: 'disabled' }), 'off off mode fixture'); assert.equal(is(s), 'setup files keys'); assert.equal(is({ ...s, missing: [] }), 'setup files contract'); assert.equal(is({ ...s, missing: [], contract: true }), 'setup files signin')
  assert.equal(is({ ...s, missing: [], contract: true, renew_by: now + 90 * day }), 'setup files test'); assert.equal(is({ mode: 'fixture' }), 'setup files mode read'); assert.equal(is({ mode: 'fixture', grant_expires: now - 1 }), 'setup files test')
  assert.equal(is({ mode: 'read' }), 'setup read mode shadow'); assert.equal(is({ mode: 'limited' }), 'good limited mode monitored'); assert.equal(is({}), 'good monitored none')
  assert.equal(is({ ...s, missing: null }), 'good files none', 'a partner on files has nothing to connect'); assert.deepEqual(needs(shop({ missing: null }), now), []); assert.equal(needs(shop({ sign_in: false }), now).length, 3)
})
test('R072 a shop that cannot be trusted never reads as working, and the worst problem comes first', () => {
  assert.equal(is({ stopped: 'i1', held: 3, last_ok: null }), 'bad stopped compare'); assert.equal(is({ grant_state: 'expired' }), 'bad access signin'); assert.equal(is({ grant_state: 'expired', sign_in: false }), 'bad access test')
  assert.equal(is({ last_ok: now - LATE - 1 }), 'bad late test'); assert.equal(is({ last_ok: null }), 'bad late test'); assert.equal(is({ last_ok: now - LATE }), 'good monitored none')
  assert.equal(is({ held: 2, last_error: 'orders held' }), 'warn held held'); assert.equal(is({}, 1), 'warn byhand confirm'); assert.equal(is({ last_error: 'timeout' }), 'warn failed none'); assert.equal(is({ renew_by: now + day }), 'warn renew renew')
  assert.equal(is({ mode: 'paused' }), 'bad paused mode read'); assert.equal(is({ mode: 'paused', grant_state: 'revoked', renew_by: null }), 'bad paused signin')
  const [a, b] = [health(shop({ stopped: 'x' }), now), health(shop(), now)]; assert.ok(urgent(a, b) < 0)
})
test('R010 every state and step on the overview has its words', () => {
  const keys = [...['good', 'files', 'warn', 'bad', 'setup', 'off'].map(k => 'is.' + k), ...['stopped', 'off', 'paused', 'access', 'held', 'late', 'byhand', 'failed', 'renew', 'recheck', 'files', ...ladder.slice(1)].map(k => 'say.' + k), ...['compare', 'signin', 'renew', 'test', 'keys', 'contract', 'held', 'confirm'].flatMap(k => ['do.' + k, 'how.' + k]), 'how.none', 'how.wait', ...ladder.flatMap(k => ['to.' + k, 'how.to.' + k]), ...['late', 'due', 'oversell', 'held', 'stock'].map(k => 'risk.' + k), ...['keys', 'contract', 'signin', 'test'].map(k => 'need.' + k)]
  assert.deepEqual(keys.filter(k => !words['ch.' + k]), [])
})
test('R075 orders to ship today, late orders and orders without a time are counted per shop', async () => {
  await fresh(); const csv = (o: string, at: string) => `shopee-id,alpha,${o},1,I1,1,389000,IDR,,,,1,new,${at}`, iso = (h: number) => new Date(t.now + h * 36e5).toISOString()
  await load('ID', 'shopee-id', [csv('D1', iso(5)), csv('D2', iso(72)), csv('D3', '')]); const look = async () => t.view('ID', 'channels', 'channels') as Promise<Row>, id = t.w.ID.conn['shopee-id'], one = (x: Row) => x.due.find((d: Row) => d.connection === id)
  let x = await look(); assert.deepEqual(one(x), { connection: id, late: 0, due: 1, undated: 1 }); assert.deepEqual(risks(x, x.connections).map(r => [r.id, r.n]), [['due', 1]]); assert.equal(undated(x, x.connections), 1); assert.deepEqual(risks(x, x.connections.filter((c: Row) => c.id !== id)), [])
  await t.db.batch([t.db.q("UPDATE ext_line SET deadline=? WHERE ext_order='D1'", t.now - 1)]); x = await look(); assert.equal(one(x).late, 1); assert.equal(one(x).due, 0)
  await t.db.batch([t.db.q("UPDATE hold SET state='done' WHERE order_id IN (SELECT order_id FROM ext_line WHERE ext_order='D1')")]); assert.equal(one(await look()).late, 0, 'a shipped order is no longer a promise at risk')
  assert.deepEqual((await t.view('MY', 'channels', 'channels')).due, [], 'another country sees none of it')
})
