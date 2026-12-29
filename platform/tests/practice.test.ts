// Practice shifts, operating routines and release gates: whose they are, and what they have to prove.
import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { open, refuses } from './rig.ts'
import type { Rig } from './rig.ts'
import type { Row } from '../server/core.ts'
import { DAY } from '../server/core.ts'
import { staff } from '../tools/seed.ts'

let t: Rig
type M = 'ID' | 'MY'
const both: M[] = ['ID', 'MY'], away = (m: M) => t.w[m].second ?? t.w[m].warehouse
before(async () => { t = await open() })
after(async () => { await t.close() })
const iso = (n: number) => new Date(t.now + n * DAY + 8 * 3600000).toISOString().slice(0, 10)
const hire = async (m: M, handle: string, grants: [string, string?][]) => (t.w[m].who[handle] = await staff(t.env, t.w[m].entity, handle + m, grants as any, t.now)) as Row
const shift = (id: string, role = 'cashier', done = true) => ({ staff: id, lang: 0, role, tasks: ['pickup', 'handover'], completed: done ? ['pickup', 'handover'] : ['pickup'], escalated: 'Till is short' })
const practise = async (m: M, who: string, role = 'cashier', done = true) => { const d = await t.do(m, who, 'doc.save', { kind: 'training', data: shift(t.w[m].who[who].staff, role, done) }); if (done) await t.do(m, who, 'doc.move', { id: d.id, rev: 1, to: 'closed', reason: 'Done' }); return d.id as string }
const listed = async (m: M, who: string) => ((await t.view(m, who, 'docs', { kind: 'training' })).items as Row[]).map(r => r.id)

test('R118 nobody records or changes a practice shift for a colleague', async () => {
  for (const m of both) {
    const other = t.w[m].who.warehouse.staff, id = await practise(m, 'warehouse', 'warehouse', false)
    await refuses(t.do(m, 'cashier', 'doc.save', { kind: 'training', data: shift(other) }), 'OWN_PRACTICE')
    await refuses(t.do(m, 'cashier', 'doc.save', { kind: 'training', id, rev: 1, data: shift(other, 'warehouse') }), 'OWN_PRACTICE')
    await refuses(t.do(m, 'cashier', 'doc.save', { kind: 'training', id, rev: 1, data: shift(t.w[m].who.cashier.staff) }), 'OWN_PRACTICE')
    await refuses(t.do(m, 'cashier', 'doc.move', { id, rev: 1, to: 'working', reason: 'x' }), 'OWN_PRACTICE')
    await refuses(t.do(m, 'manager', 'doc.save', { kind: 'training', data: shift(other) }), 'OWN_PRACTICE')
  }
})
test('R118 a cashier reads their own practice, and a manager that of their own stores', async () => {
  for (const m of both) {
    await hire(m, 'north', [['cashier', away(m)]]); await hire(m, 'keeper', [['manager', away(m)]]); await hire(m, 'south', [['cashier', t.w[m].store]])
    const mine = await practise(m, 'cashier'), far = await practise(m, 'north'), near = await practise(m, 'south')
    assert.deepEqual(await listed(m, 'cashier'), [mine]); await refuses(t.view(m, 'cashier', 'doc', { id: far }), 'FORBIDDEN'); assert.equal((await t.view(m, 'cashier', 'doc', { id: mine })).id, mine)
    const kept = await listed(m, 'keeper'); assert(kept.includes(far)); assert(!kept.includes(near), 'the cashier of the first store')
    const all = await listed(m, 'owner'); assert(all.includes(mine) && all.includes(far))
    assert.equal(((await t.view(m, 'cashier', 'records')).items as Row[]).find(r => r.kind === 'training')!.n, 1)
  }
})
test('R118 a manager sees who has not practised for a role they hold', async () => {
  for (const m of both) {
    await hire(m, 'fresh', [['cashier', away(m)], ['adviser', away(m)]]); await practise(m, 'fresh', 'adviser'); await practise(m, 'fresh', 'cashier', false)
    const of = async (who: string) => ((await t.view(m, who, 'practice')).items as Row[]), rows = (await of('owner')).filter(r => r.staff === t.w[m].who.fresh.staff)
    assert.deepEqual(Object.fromEntries(rows.map(r => [r.role, [!!r.done, !!r.tried]])), { adviser: [true, true], cashier: [false, true] })
    assert((await of('keeper')).some(r => r.staff === t.w[m].who.fresh.staff)); const all = await of('owner'), open = all.findIndex(r => r.done); assert(all.slice(open).every(r => r.done), 'who still has to practise comes first')
    await refuses(t.view(m, 'cashier', 'practice'), 'FORBIDDEN')
  }
})
test('R118 two long notes of one practice shift are both kept', async () => {
  const data = { ...shift(t.w.ID.who.cashier.staff), escalated: 'a'.repeat(200) + ' / ' + 'b'.repeat(200) }; assert((await t.do('ID', 'cashier', 'doc.save', { kind: 'training', data })).id)
})
test('R120 a routine is not done on a day that has not come', async () => {
  for (const m of both) {
    const data = { name: 'Compare channels', cadence: 'daily', owner: 'x', escalation: 'y' }
    await refuses(t.do(m, 'manager', 'doc.save', { kind: 'routine', data: { ...data, last_done: iso(1) } }), 'NOT_YET'); assert((await t.do(m, 'manager', 'doc.save', { kind: 'routine', data: { ...data, last_done: iso(0) } })).id)
  }
})
test('R119 a release gate is for this country and passes only with evidence', async () => {
  for (const m of both) {
    const gate = { scope: 'storefront', market: m, revision: 'abc', smoke: 'pass', reconciliation: 'pass', restore: 'pass', access: 'pass', evidence: [] as string[] }, save = (data: object) => t.do(m, 'manager', 'doc.save', { kind: 'gate', data })
    await refuses(save({ ...gate, market: m === 'ID' ? 'MY' : 'ID' }), 'MARKET')
    const d = await save(gate); await t.do(m, 'manager', 'doc.move', { id: d.id, rev: 1, to: 'review', reason: 'x' }); await refuses(t.do(m, 'owner', 'doc.move', { id: d.id, rev: 1, to: 'approved', reason: 'x' }), 'EVIDENCE')
  }
})
