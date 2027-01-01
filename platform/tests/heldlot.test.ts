// A lot on hold is off sale until safety decides. Nothing told them, and the page of the lot did not say who stopped it or why.
import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { open } from './rig.ts'
import type { Rig } from './rig.ts'
import type { Row } from '../server/core.ts'
import { DAY } from '../server/core.ts'

let t: Rig
before(async () => { t = await open() }); after(async () => { await t.close() })
for (const m of ['ID', 'MY'] as const) test(`${m}: a lot on hold waits on the list of safety, with who stopped it and why`, async () => {
  const w = t.w[m], now = t.now, id = w.lot.S01, job = async (who = 'safety') => { const x = (await t.view(m, who, 'work')).work.find((x: Row) => x.id === 'heldlot'); return x ? [x.n, x.late, x.href, x.since] : null }
  const at = async (days: number, f: () => Promise<void>) => { t.now = now + days * DAY; try { await f() } finally { t.now = now } }
  assert.equal(await job(), null)
  await t.do(m, 'manager', 'lot.hold', { id, reason: 'Cap leaks, ask budi@example.com' })
  assert.deepEqual(await job(), [1, 0, '/staff/lots?state=held', now]); for (const who of ['manager', 'warehouse', 'finance', 'buyer']) assert.equal(await job(who), null, who)
  await at(6, async () => assert.equal((await job())![1], 0)); await at(7, async () => assert.equal((await job())![1], 1, 'late after a week'))
  const name = (await t.db.one('SELECT name FROM staff WHERE id=?', w.who.manager.staff))!.name, x = await t.view(m, 'safety', 'lot', { id }); assert.deepEqual([x.held_at, x.held_name, x.held_why], [now, name, 'Cap leaks, ask [email]'])
  // Released goods wait for nobody.
  await t.do(m, 'safety', 'lot.release', { id, reason: 'Cap is fine' }); assert.equal(await job(), null)
  // Stopped again for another reason, by another person: the old words are gone.
  await t.do(m, 'safety', 'lot.hold', { id, reason: 'Smells different' }); assert.equal((await t.view(m, 'safety', 'lot', { id })).held_why, 'Smells different')
  await t.do(m, 'safety', 'lot.reject', { id, reason: 'Turned' }); assert.equal(await job(), null)
})
test('a lot stopped through its paper waits too, and one with nothing left does not', async () => {
  const m = 'ID', w = t.w[m], id = w.lot.S02, job = async () => (await t.view(m, 'safety', 'work')).work.find((x: Row) => x.id === 'heldlot')?.n ?? 0
  const file = (await t.db.one("SELECT id,rev FROM doc WHERE entity=? AND subject=? AND state='approved' AND kind IN ('lotfile','authenticity')", w.entity, id))!
  await t.do(m, 'safety', 'doc.move', { id: file.id, rev: file.rev, to: 'suspended', reason: 'Paper is for another batch' })
  const l = (await t.db.one('SELECT state,held_at,held_why FROM lot WHERE id=?', id))!; assert.deepEqual([l.state, l.held_at, l.held_why], ['held', t.now, 'Paper is for another batch']); assert.equal(await job(), 1)
  for (const s of await t.db.all("SELECT location,bucket,qty FROM stock WHERE entity=? AND lot=? AND qty>0 AND bucket NOT IN ('sold','consumed')", w.entity, id)) await t.do(m, 'warehouse', 'stock.move', { lot: id, location: s.location, from: s.bucket, to: 'disposed', qty: s.qty, reason: 'Destroyed' })
  assert.equal(await job(), 0, 'nothing is left to decide about')
})
test('a set made with a stopped lot waits with the same reason', async () => {
  const m = 'MY', w = t.w[m], n = async () => (await t.view(m, 'safety', 'work')).work.find((x: Row) => x.id === 'heldlot')?.n ?? 0
  await t.do(m, 'warehouse', 'lot.hold', { id: w.lot.V02, reason: 'Vial cracks' }); assert.equal(await n(), 2)
  const set = (await t.view(m, 'safety', 'lot', { id: w.lot.D01 })); assert.deepEqual([set.state, set.held_why], ['held', 'Vial cracks'])
  await t.do(m, 'safety', 'lot.release', { id: w.lot.V02, reason: 'Fine' }); assert.equal(await n(), 1, 'the set is a decision of its own')
})
