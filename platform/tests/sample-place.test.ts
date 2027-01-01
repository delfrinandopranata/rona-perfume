// A sample belongs to the store that gave it: a store sees its own, whoever looks after several sees which one, and a recall names it.
import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { migrations, open, statements } from './rig.ts'
import type { Rig } from './rig.ts'
import { staff } from '../tools/seed.ts'
import type { Row } from '../server/core.ts'

let t: Rig
before(async () => { t = await open() }); after(async () => { await t.close() })
const place = (id: string) => t.db.one('SELECT location FROM sample_event WHERE ref=?', id).then(x => x!.location)
test('[R091 R083] samples are listed for the store that gave them, and a recall names that store', async () => {
  const w = t.w.ID, far = w.second!, sku = w.sku.V01!; w.who.away = await staff(t.env, w.entity, 'id.away', [['manager', far]], t.now)
  const have = await t.db.one("SELECT s.lot,s.qty FROM stock s JOIN lot l ON l.id=s.lot WHERE l.sku=? AND s.location=? AND s.bucket='available' AND s.qty>4", sku, w.store); assert.ok(have, 'vials in the first store')
  await t.db.batch([t.db.q("INSERT INTO stock(entity,lot,location,bucket,qty) VALUES(?,?,?,'available',3) ON CONFLICT DO UPDATE SET qty=qty+3", w.entity, have.lot, far)])
  await t.do('ID', 'manager', 'sample.give', { location: w.store, sku, ref: 'v-here', subject: 'v-here', campaign: 'Opening' }); await t.do('ID', 'away', 'sample.give', { location: far, sku, ref: 'v-far', subject: 'v-far', campaign: 'Opening' })
  const given = async (who: string) => ((await t.view('ID', who, 'discovery')).given as Row[]).filter(g => g.campaign === 'Opening').map(g => [g.location, g.units]), both = [[w.store, 1], [far, 1]].sort()
  assert.deepEqual(await given('manager'), [[w.store, 1]]); assert.deepEqual(await given('away'), [[far, 1]])
  const wide = Object.keys(w.who).find(k => ['marketing', 'owner', 'studio'].includes(k)); if (wide) assert.deepEqual((await given(wide)).sort(), both)
  const lot = (await t.db.one("SELECT lot FROM sample_event WHERE ref='v-far'"))!.lot, r = await t.do('ID', 'safety', 'recall.open', { lot, reason: 'Wrong oil' }), items = (await t.view('ID', 'safety', 'recall', { id: r.id })).items as Row[]
  assert.equal(items.find(i => i.visit === 'v-far')!.place, far); assert.equal(items.find(i => i.visit === 'v-here')!.place, w.store)
})
test('[R091] samples from before get their store from the stock move, and stay without one when that move is gone', async () => {
  const w = t.w.MY; for (const ref of ['v-old', 'v-gone']) await t.do('MY', 'adviser', 'sample.give', { location: w.store, sku: w.sku.V02!, ref, subject: ref })
  await t.db.batch([t.db.q("UPDATE sample_event SET location=NULL"), t.db.q("UPDATE sample_event SET lot='lot_other' WHERE ref='v-gone'")])
  await t.db.batch(statements(readFileSync(migrations + '0088_sample_place.sql', 'utf8')).filter(s => /UPDATE/.test(s)).map(s => t.db.q(s))); assert.equal(await place('v-old'), w.store); assert.equal(await place('v-gone'), null)
})
test('[R091] the form knows what each store can still give away, without recalled vials and those kept for a marketplace', async () => {
  const w = t.w.MY, sku = w.sku.V03!, left = async () => ((await t.view('MY', 'adviser', 'discovery')).vials as Row[]).find(v => v.id === sku)!.left[w.store] as number, give = (ref: string) => t.do('MY', 'adviser', 'sample.give', { location: w.store, sku, ref, subject: ref }), was = await left(); assert.ok(was > 2, 'vials to give: ' + was)
  await give('v-left'); assert.equal(await left(), was - 1)
  await t.db.batch([t.db.q("INSERT INTO allocation(entity,sku,location,slice,target,confirmed,updated) VALUES(?,?,?,'kept',?,0,?)", w.entity, sku, w.store, was - 2, t.now)]); assert.equal(await left(), 1)
  await give('v-last'); assert.equal(await left(), 0); await assert.rejects(give('v-none'), (e: Row) => e.code === 'ALLOCATED'); await t.db.batch([t.db.q("DELETE FROM allocation WHERE slice='kept'")]); assert.equal(await left(), was - 2)
  for (const l of await t.db.all("SELECT id FROM lot WHERE sku=? AND state='released'", sku)) await t.do('MY', 'safety', 'recall.open', { lot: l.id, reason: 'Wrong oil' })
  assert.equal(await left(), 0); await assert.rejects(give('v-recalled'), (e: Row) => e.code === 'SHORT')
})
