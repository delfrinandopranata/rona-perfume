// Nobody buys a gift set. The store needs its vials and its box, so both are on the list of what to buy.
import test, { afterEach, beforeEach } from 'node:test'
import assert from 'node:assert/strict'
import { open } from './rig.ts'
import type { Rig } from './rig.ts'
import type { Row } from '../server/core.ts'

let t: Rig; beforeEach(async () => { t = await open() }); afterEach(async () => { await t.close() })
for (const m of ['ID', 'MY'] as const) test(`R036 ${m}: the box of a set that sells is on the list to buy, like its vials`, async () => {
  const w = t.w[m], scent = (await t.db.one('SELECT scent FROM sku WHERE id=?', w.sku.D01))!.scent, box = (await t.do(m, 'buyer', 'sku.save', { scent, code: 'BOX-' + m, kind: 'packaging', volume_ul: 0, edition: 'standard', tax_class: 'cosmetic' })).id as string
  await t.do(m, 'buyer', 'recipe.save', { kit: w.sku.D01, components: [...['V01', 'V02', 'V03'].map(k => ({ sku: w.sku[k], units: 1 })), { sku: box, units: 2 }] })
  const row = async () => ((await t.view(m, 'buyer', 'reorder')).items as Row[]).find(x => x.sku === box && x.location === w.store); assert.equal(await row(), undefined, 'nothing to buy while no set sells')
  await t.db.batch([t.db.q("UPDATE stock SET qty=0 WHERE bucket='available' AND lot IN (SELECT id FROM lot WHERE sku=?)", w.sku.D01),
    t.db.q("INSERT INTO orders(id,entity,number,channel,origin,location,fulfil,day,currency,total,state,pay,person,at) VALUES('or_box',?,'T-BOX','pos','pos',?,'counter','2026-12-09',?,0,'done','paid','test',?)", w.entity, w.store, m === 'ID' ? 'IDR' : 'MYR', t.now - 1000),
    t.db.q("INSERT INTO order_line(id,entity,order_id,sku,qty,fulfilled,unit,net,snapshot) VALUES('ol_box',?,'or_box',?,28,28,1,0,'{}')", w.entity, w.sku.D01)])
  const r = (await row())!; assert.deepEqual([r.kind, r.demand, r.suggest, r.free], ['packaging', 56, 56, 0])
  // Ordered boxes count, and boxes that lie in the store do too.
  const supplier = w.doc['supplier.ember']; await t.do(m, 'buyer', 'po.save', { supplier, lines: [{ sku: box, ordered: 20, unit_cost: 100 }] }); assert.equal((await row())!.suggest, 36)
  await t.db.batch([t.db.q("INSERT INTO lot(id,entity,sku,code,ownership,unit_cost,expiry,received_at,state) VALUES('lt_box',?,?,'BOXES','own',1,NULL,?,'released')", w.entity, box, t.now), t.db.q("INSERT INTO stock(entity,lot,location,bucket,qty) VALUES(?,'lt_box',?,'available',10)", w.entity, w.store)])
  assert.deepEqual([(await row())!.suggest, (await row())!.free], [26, 10])
})
