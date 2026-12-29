// What a guest tries in the store: refill times and their approval, liquids, testers and samples from booking to follow-up.
import { afterEach, beforeEach, test } from 'node:test'
import assert from 'node:assert/strict'
import { open, refuses } from './rig.ts'
import type { Rig } from './rig.ts'
import type { Row } from '../server/core.ts'
import * as pub from '../server/public.ts'
import { staff } from '../tools/seed.ts'

let t: Rig; const DAY = 86400000
beforeEach(async () => { t = await open() }); afterEach(() => t.close())
type M = 'ID' | 'MY'
const allow = (m: M) => t.approve(m, 'manager', 'safety', 'refill', t.w[m].sku.S01!, { market: m, manufacturer_ok: true, process: 'Example', safety_ok: true, location: t.w[m].store, evidence: ['Example'], expires: '2027-06-01' })
const slot = async (m: M, more: Row = {}) => (await t.do(m, 'manager', 'slot.save', { location: t.w[m].store, service: 'refill', starts: t.now + 2 * DAY + 420000, langs: '0', operator: t.w[m].who.adviser!.staff, capacity: 3, ...more })).id as string
const web = (s: string, k = 'a') => pub.book(t.env, { slot: s, name: 'Guest', secret: k.repeat(40) }, '1.1.1.1', t.now), offered = async (m: M, s: string) => ((await pub.slots(t.env, m, t.now)).items as Row[]).some(x => x.id === s)
const work = async (m: M, id: string) => ((await t.view(m, 'manager', 'work')).work as Row[]).find(x => x.id === id), seen = async (m: M, s: string) => ((await t.view(m, 'manager', 'visits')).slots as Row[]).find(x => x.id === s)!
/** Liquid for refills, released and in the store. */
async function liquid(m: M, expiry = '2028-06-01', code = 'LIQUID') {
  const w = t.w[m], id = (await t.do(m, 'warehouse', 'lot.receive', { location: w.store, sku: w.sku.R01, code, ownership: 'own', unit_cost: 3, expiry, good: 400, damaged: 0 })).id as string
  await t.approve(m, 'studio', 'safety', 'lotfile', id, { batch: 'X', quality: 'pass', retention_sample: 'Shelf A', packaging_copy: 'Edition 1', documents: ['Synthetic certificate'] }); await t.do(m, 'safety', 'lot.release', { id, reason: 'Complete' }); return id
}
const job = (m: M, lot: string) => t.do(m, 'adviser', 'doc.save', { kind: 'refill_job', subject: 'fill', data: { sku: t.w[m].sku.S01, bottle_brand: 'own', bottle_ml: 30, condition: 'good', owner_confirmed: true, source_lot: lot, bottle_lot: 'B1', measured_ul: 30000, loss_ul: 0, inspection: 'pass' } })

test('R101 a refill time whose approval ended is not offered or booked, and the start page shows it', async () => {
  for (const m of ['ID', 'MY'] as const) {
    await allow(m); const s = await slot(m), other = await slot(m, { starts: t.now + 3 * DAY + 420000 }), talk = await slot(m, { starts: t.now + 4 * DAY + 420000, service: 'consultation' }); assert(await offered(m, s)); await web(s, m[0]!.toLowerCase()); assert.equal(await work(m, 'unfit'), undefined)
    const d = (await t.db.one("SELECT id,rev FROM doc WHERE entity=? AND kind='refill'", t.w[m].entity))!; await t.do(m, 'safety', 'doc.move', { id: d.id, rev: d.rev, to: 'suspended', reason: 'Supplier changed' })
    assert.equal(await offered(m, s), false); assert(await offered(m, talk)); await refuses(web(s, 'x'), 'SLOT'); await refuses(t.do(m, 'manager', 'booking.make', { slot: s, name: 'Guest' }), 'REFILL_NOT_APPROVED')
    const b = (await t.db.one('SELECT id FROM booking WHERE slot=?', s))!.id; await refuses(t.do(m, 'manager', 'booking.move', { id: b, slot: other }), 'REFILL_NOT_APPROVED')
    assert.equal((await seen(m, s)).unfit, 1); assert.equal((await seen(m, talk)).unfit, 0); assert.deepEqual([(await work(m, 'unfit'))!.n, (await work(m, 'unfit'))!.late], [2, 0]); t.now += 1.5 * DAY; assert.equal((await work(m, 'unfit'))!.late, 1, 'a guest comes within a day'); t.now -= 1.5 * DAY
    await allow(m); assert(await offered(m, s)); assert.equal(await work(m, 'unfit'), undefined); await t.do(m, 'manager', 'booking.move', { id: b, slot: other })
  }
})
test('R101 the shop offers no time that nobody would receive', async () => {
  const w = t.w.ID, who = w.who.leaver = await staff(t.env, w.entity, 'id.leaver', [['adviser', w.store]], t.now), s = await slot('ID', { service: 'consultation', operator: who.staff }); assert(await offered('ID', s))
  await t.do('ID', 'owner', 'staff.suspend', { id: who.staff, reason: 'Left' }); assert.equal(await offered('ID', s), false); await refuses(web(s), 'SLOT')
  await t.do('ID', 'manager', 'slot.save', { id: s, location: w.store, service: 'consultation', starts: t.now + 2 * DAY + 420000, langs: '0', operator: w.who.adviser!.staff, capacity: 3 }); assert(await offered('ID', s)); await web(s)
  const b = (await t.db.one('SELECT id FROM booking WHERE slot=?', s))!.id; await t.do('ID', 'manager', 'booking.attend', { id: b }); assert.equal((await pub.unbook(t.env, { secret: 'a'.repeat(40) })).state, 'attended')
})
test('R103 liquid past its date never goes into a bottle, and the list names every lot that may', async () => {
  await allow('ID'); const old = await liquid('ID', new Date(t.now + 40 * DAY).toISOString().slice(0, 10), 'OLD'), good = await liquid('ID'), listed = async () => ((await t.view('ID', 'adviser', 'liquids')).items as Row[]).map(x => x.id), a = await job('ID', old); assert.deepEqual(await listed(), [old, good])
  const finish = (j: Row) => t.do('ID', 'adviser', 'refill.finish', { job: j.id, rev: j.rev, location: t.w.ID.store, pass: true, reason: 'Sealed' }); await t.db.batch([t.db.q('UPDATE lot SET expiry=? WHERE id=?', t.now - 1, old)]); assert.deepEqual(await listed(), [good]); await refuses(finish(a), 'LIFE_DATE')
  await finish(await job('ID', good)); await t.do('ID', 'safety', 'lot.hold', { id: good, reason: 'Check' }); assert.deepEqual(await listed(), [])
})
test('R039 a tester is opened only from a released lot within its date, and stopped lots stand first', async () => {
  const w = t.w.ID, tester = (lot: string) => t.do('ID', 'manager', 'tester.open', { location: w.store, lot, check_days: 30 }); await tester(w.lot.S01!); await tester(w.lot.S02!)
  await t.do('ID', 'safety', 'lot.hold', { id: w.lot.S02, reason: 'Check' }); await refuses(tester(w.lot.S02!), 'LOT_HELD'); assert.equal((await t.view('ID', 'manager', 'discovery')).testers[0].lot, w.lot.S02)
  await t.db.batch([t.db.q('UPDATE lot SET expiry=? WHERE id=?', t.now - 1, w.lot.S01)]); await refuses(tester(w.lot.S01!), 'LIFE_DATE')
})
