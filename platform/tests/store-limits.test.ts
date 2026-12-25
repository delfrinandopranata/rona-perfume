import test, { after, before } from 'node:test'
import assert from 'node:assert/strict'
import { open, refuses } from './rig.ts'
import { staff } from '../tools/seed.ts'
import type { Role } from '../server/bus.ts'

let t: Awaited<ReturnType<typeof open>>
before(async () => { t = await open() })
after(() => t.close())
const hire = async (who: string, ...grants: [Role, string?][]) => { t.w.ID.who[who] = await staff(t.env, t.w.ID.entity, 'id.' + who, grants, t.now) }

test('R006 a role in one store cannot give access to the whole company', async () => {
  const { store, who } = t.w.ID
  await hire('store-owner', ['owner', store]); await hire('store-admin', ['admin', store])
  for (const w of ['store-owner', 'store-admin']) {
    await refuses(t.do('ID', w, 'staff.invite', { handle: 'x-' + w, name: 'X', grants: ['finance'] }), 'COMPANY_ONLY')
    await refuses(t.do('ID', w, 'staff.suspend', { id: who.cashier.staff, reason: 'x' }), 'COMPANY_ONLY')
  }
  await refuses(t.do('ID', 'store-owner', 'staff.grants', { id: who['store-owner'].staff, grants: ['owner'], reason: 'x' }), 'COMPANY_ONLY')
  await refuses(t.do('ID', 'store-owner', 'entity.state', { state: 'suspended', reason: 'x' }), 'COMPANY_ONLY')
  await t.do('ID', 'owner', 'staff.invite', { handle: 'fresh', name: 'Fresh', grants: ['cashier@' + store] })
})
test('R006 a role in one store cannot change the books of the company, or restart sales', async () => {
  await hire('store-finance', ['finance', t.w.ID.store]); await hire('store-admin-2', ['admin', t.w.ID.store])
  await refuses(t.do('ID', 'store-finance', 'period.close', { ym: '2026-11', stock_checked: true, tax_checked: true, supplier_checked: true, note: 'x' }), 'COMPANY_ONLY')
  await t.do('ID', 'manager', 'ops.mode', { mode: 'BLOCK', reason: 'Drill' })
  await refuses(t.do('ID', 'store-admin-2', 'ops.mode', { mode: 'AUTO', reason: 'x' }), 'COMPANY_ONLY')
  await t.do('ID', 'owner', 'ops.mode', { mode: 'AUTO', reason: 'Drill over' })
})
test('R006 a store manager reads the trail of their own store and not that of another', async () => {
  const { second, sku } = t.w.ID; await hire('far-manager', ['manager', second!])
  const { o } = await t.web('ID', [{ sku: sku.S01, qty: 1 }]); await t.pay('ID', o.id, (await t.db.one('SELECT total FROM orders WHERE id=?', o.id))!.total)
  const about = async (who: string) => (await t.view('ID', who, 'audit')).items.filter((x: any) => x.object === o.id).length
  assert(await about('manager') > 0); assert.equal(await about('far-manager'), 0)
})
