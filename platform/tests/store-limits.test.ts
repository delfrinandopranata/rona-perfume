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

test('R006 screens learn which commands a role in one store reaches, and which need the whole company', async () => {
  const { store, second } = t.w.ID; await hire('one-finance', ['finance', store]); await hire('two-roles', ['manager', store], ['warehouse', second!])
  const me = await t.view('ID', 'one-finance', 'me'), both = await t.view('ID', 'two-roles', 'me'), all = await t.view('ID', 'finance', 'me')
  assert(me.company.includes('tender.return') && !me.can.includes('tender.return')); assert.deepEqual(me.at['tender.record'], [store])
  assert(all.can.includes('tender.return')); assert.deepEqual(all.company, []); assert.deepEqual(all.at, {})
  assert.deepEqual(both.at['price.set'], [store]); assert.deepEqual([...both.at['count.submit']].sort(), [store, second!].sort())
  assert.deepEqual(me.can.filter((op: string) => me.company.includes(op)), [])
})
test('R006 a person in one store records no money for another', async () => {
  const { store, second } = t.w.ID; await hire('far-cashier', ['cashier', second!])
  await refuses(t.do('ID', 'far-cashier', 'tender.record', { kind: 'transfer', amount: 5000, reference: 'TRF-FAR-1', evidence: 'provider_confirmed', location: store }), 'LOCATION')
})

test('R055 goods come back to a store that did not sell them, from the full receipt number alone', async () => {
  const { store, second, sku } = t.w.ID; await hire('back-cashier', ['cashier', second!])
  const sale = await t.sale('ID', sku.S01), number = (await t.db.one('SELECT number FROM orders WHERE id=?', sale.id))!.number as string, find = (n: string, who = 'back-cashier') => t.view('ID', who, 'bringback', { number: n })
  await refuses(t.view('ID', 'back-cashier', 'order', { id: sale.id }), 'LOCATION')
  const x = await find(number.toLowerCase()); assert.equal(x.location, store); assert.equal(x.lines.length, 1); assert.equal(x.lines[0].left, 1)
  assert.deepEqual(Object.keys(x).sort(), ['day', 'lines', 'location', 'number', 'order', 'store']); assert.deepEqual(Object.keys(x.lines[0]).sort(), ['field', 'id', 'kind', 'left', 'lots', 'name', 'volume_ul', 'waiting'])
  for (const n of [number.slice(0, -1), number.slice(1), '%', '', number + '0', 'R-999999']) await refuses(find(n), 'NO_RETURN')
  await refuses(t.view('ID', 'marketing', 'bringback', { number }), 'FORBIDDEN'); await refuses(t.view('MY', 'cashier', 'bringback', { number }), 'NO_RETURN')
  const made = await t.do('ID', 'back-cashier', 'rma.open', { order: x.order, line: x.lines[0].id, qty: 1, reason: 'Changed mind', seal: 'sealed' })
  const again = await find(number); assert.equal(again.lines[0].left, 0); assert.deepEqual(again.lines[0].waiting, [{ id: made.id, qty: 1 }])
  await refuses(t.do('ID', 'back-cashier', 'rma.receive', { id: made.id, lot: x.lines[0].lots[0].lot, location: store, seal: 'sealed' }), 'LOCATION')
  await t.do('ID', 'back-cashier', 'rma.receive', { id: made.id, lot: x.lines[0].lots[0].lot, location: second!, seal: 'sealed' })
  await refuses(find(number), 'NO_RETURN'); await t.balanced()
  // A sale that has not been handed over answers the same as an unknown number.
  const { o } = await t.web('ID', [{ sku: sku.S01, qty: 1 }]); await refuses(find((await t.db.one('SELECT number FROM orders WHERE id=?', o.id))!.number), 'NO_RETURN')
  await hire('back-guesser', ['cashier', second!]); for (let i = 0; i < 30; i++) await refuses(find('R-9' + i, 'back-guesser'), 'NO_RETURN'); await refuses(find(number, 'back-guesser'), 'SLOW_DOWN')
})
test('R050 a request for a second approval that arrives twice at once is asked once and answered twice', async () => {
  const { sku, who } = t.w.ID, key = 'twice-at-once-0001', input = { day: '2026-12-10', lines: [{ account: 'cash', amount: 100 }, { account: 'write_off', amount: -100 }], evidence: 'Example', reason: 'Example' }; assert(sku.S01); who.finance.stepUp = t.now + 300000
  const { run } = await import('../server/bus.ts'), both = await Promise.all([1, 2].map(() => run(t.env, who.finance, 'journal.adjust', input, key, t.now)))
  assert(both[0].pending); assert.equal(both[0].pending, both[1].pending); assert.equal((await t.db.one("SELECT count(*) n FROM approval WHERE op='journal.adjust'"))!.n, 1)
})
