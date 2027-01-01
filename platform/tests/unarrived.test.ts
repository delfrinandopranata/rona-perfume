// Goods on their way to another place belong to nobody's shelf. Who has to receive them sees since when, and who sent them hears when they never arrive.
import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { open } from './rig.ts'
import type { Rig } from './rig.ts'
import type { Row } from '../server/core.ts'
import { DAY } from '../server/core.ts'
import { staff } from '../tools/seed.ts'

let t: Rig
before(async () => { t = await open() }); after(async () => { await t.close() })
for (const m of ['ID', 'MY'] as const) test(`${m}: a transfer that nobody receives`, async () => {
  const w = t.w[m], now = t.now, from = w.warehouse, to = w.store
  w.who.sends = await staff(t.env, w.entity, m.toLowerCase() + '.sends', [['warehouse', from]], now); w.who.takes = await staff(t.env, w.entity, m.toLowerCase() + '.takes', [['warehouse', to]], now); w.who.both = await staff(t.env, w.entity, m.toLowerCase() + '.both', [['warehouse', from], ['warehouse', to]], now)
  const lot = (await t.db.one("SELECT l.id FROM lot l JOIN stock s ON s.entity=l.entity AND s.lot=l.id AND s.bucket='available' AND s.qty>=6 WHERE l.entity=? AND s.location=? AND l.state='released' LIMIT 1", w.entity, from))?.id as string | undefined
  if (!lot) { const k = w.lot.S02; await t.db.batch([t.db.q("INSERT INTO movement(entity,lot,qty,from_loc,from_bucket,to_loc,to_bucket,reason,ref,person,at) VALUES(?,?,6,?,'available',?,'available','test','x','x',?)", w.entity, k, to, from, now)]) }
  const goods = lot ?? w.lot.S02, job = async (who: string, id: string) => { const x = (await t.view(m, who, 'work')).work.find((x: Row) => x.id === id); return x ? [x.n, x.late, x.since] : null }, at = async (days: number, f: () => Promise<void>) => { t.now = now + days * DAY; try { await f() } finally { t.now = now } }
  const one = await t.do(m, 'sends', 'transfer.send', { lot: goods, from, to, qty: 1 }); t.now = now + DAY; await t.do(m, 'sends', 'transfer.load', { from, to, rows: [{ lot: goods, qty: 2 }] }); t.now = now
  assert.deepEqual((await t.view(m, 'sends', 'lots')).transfers.map((r: Row) => r.sent_at).sort(), [now, now + DAY], 'both ways of sending write down when')
  await at(2, async () => { assert.deepEqual(await job('takes', 'transfer'), [2, 0, now]); assert.equal(await job('sends', 'transfer'), null); assert.equal(await job('sends', 'unarrived'), null, 'still on the road') })
  await at(3.5, async () => assert.deepEqual(await job('takes', 'transfer'), [2, 1, now], 'after three days it is late'))
  await at(7.5, async () => { assert.deepEqual(await job('sends', 'unarrived'), [1, 0, now]); assert.equal(await job('takes', 'unarrived'), null, 'it is on their list already'); assert.equal(await job('both', 'unarrived'), null); assert.deepEqual(await job('both', 'transfer'), [2, 2, now]); assert.equal(await job('owner', 'unarrived'), null) })
  await t.do(m, 'sends', 'transfer.cancel', { id: one.id, reason: 'Never left' }); await at(7.5, async () => assert.equal(await job('sends', 'unarrived'), null)); await at(9, async () => assert.deepEqual(await job('sends', 'unarrived'), [1, 0, now + DAY]))
  // One from before this was written down asks for nothing new, and still waits to be received.
  await t.db.batch([t.db.q('UPDATE transfer SET sent_at=NULL WHERE entity=?', w.entity)]); await at(30, async () => { assert.equal(await job('sends', 'unarrived'), null); assert.deepEqual(await job('takes', 'transfer'), [1, 0, null]) })
})
