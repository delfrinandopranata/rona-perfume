// Which scents a store has ready to sell that nobody can smell there.
import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { open, refuses } from './rig.ts'
import { staff } from '../tools/seed.ts'
import type { Rig } from './rig.ts'
import type { Row } from '../server/core.ts'
import { DAY } from '../server/core.ts'
import * as pub from '../server/public.ts'

let t: Rig
before(async () => { t = await open() }); after(async () => { await t.close() })
for (const m of ['ID', 'MY'] as const) test(`${m}: a scent leaves the list with its tester and comes back without it`, async () => {
  const w = t.w[m], see = async (who = 'adviser') => (await t.view(m, who, 'untested')).items as Row[], pagi = (rows: Row[]) => rows.find(x => x.id === `${w.store}:${w.scent.pagi}`)
  const a = await see(), x = pagi(a)!; assert(x.name && x.store && x.units > 0); assert.equal((x.lots as Row[]).reduce((n, l) => n + l.units, 0), x.units); assert(x.lots.some((l: Row) => l.id === w.lot.S01)); assert(!a.some(i => i.id.endsWith(w.scent.trio)), 'a kit has no tester'); assert(a.every(i => !i.id.startsWith(w.warehouse)), 'nobody smells anything in a warehouse')
  const id = (await t.do(m, 'adviser', 'tester.open', { location: w.store, lot: w.lot.S01, check_days: 30 })).id; assert.equal(pagi(await see()), undefined); assert.equal((await see()).length, a.length - 1, 'only this scent')
  await t.do(m, 'adviser', 'tester.close', { id, outcome: 'Empty' }); assert.equal(pagi(await see())!.units, x.units - 1)
  // A tester of a lot on hold has to come off the shelf, so the bottles of the good lot have none again.
  const bad = (await t.do(m, 'warehouse', 'lot.receive', { location: w.store, sku: w.sku.S01, code: 'UT-1', ownership: 'own', unit_cost: 1001, expiry: '2028-06-01', good: 3, damaged: 0 })).id as string; assert.equal(pagi(await see())!.units, x.units - 1, 'not released yet')
  await t.approve(m, 'studio', 'safety', 'lotfile', bad, { batch: 'B', quality: 'pass', retention_sample: 'S', packaging_copy: '1', documents: ['x'] }); await t.do(m, 'safety', 'lot.release', { id: bad, reason: 'Complete' }); assert.equal(pagi(await see())!.units, x.units + 2)
  await t.do(m, 'manager', 'tester.open', { location: w.store, lot: bad, check_days: 30 }); assert.equal(pagi(await see()), undefined); await t.do(m, 'safety', 'lot.hold', { id: bad, reason: 'Complaint' }); const y = pagi(await see())!; assert.equal(y.units, x.units - 1); assert(!y.lots.some((l: Row) => l.id === bad))
  await refuses(t.view(m, 'care', 'untested'), 'FORBIDDEN')
})
test('a store sees only its own shelves', async () => {
  const w = t.w.ID; w.who.away = await staff(t.env, w.entity, 'id.away', [['adviser', w.second!]], t.now); assert(((await t.view('ID', 'away', 'untested')).items as Row[]).every(x => x.location === w.second))
})
for (const m of ['ID', 'MY'] as const) test(`${m}: what a guest is coming to smell stands in front, until they come or a tester is out`, async () => {
  const w = t.w[m], see = () => t.view(m, 'adviser', 'untested') as Promise<Row>, before = (await see()).items as Row[], last = before.filter(x => x.location === w.store).at(-1)!, slugs = await t.db.all('SELECT id,slug,name FROM scent WHERE entity=? AND state=\'published\'', w.entity), of = (id: string) => slugs.find(x => x.id === id)!, slot = async (at: number) => (await t.do(m, 'manager', 'slot.save', { location: w.store, service: 'consultation', starts: at, langs: '0', operator: w.who.adviser!.staff, capacity: 3 })).id as string
  const a = await slot(t.now + 20 * DAY), b = await slot(t.now + 21 * DAY), key = (x: string) => (m + x).repeat(14), scent = last.id.split(':')[1], stocked = new Set(((await t.db.all("SELECT DISTINCT k.scent FROM stock s JOIN lot l ON l.id=s.lot JOIN sku k ON k.id=l.sku WHERE s.location=? AND s.bucket='available' AND s.qty>0 AND k.kind IN ('bottle','partner')", w.store))).map(x => x.scent)), bare = slugs.find(x => !stocked.has(x.id) && x.id !== w.scent.trio)
  const book = (s: string, k: string, smell: string[]) => pub.book(t.env, { slot: s, name: 'Guest Name', secret: key(k), smell }, '8.12.1.1', t.now)
  await book(b, 'one', [of(scent).slug]); await book(a, 'two', [of(scent).slug, ...(bare ? [bare.slug] : [])]); let x = await see(); assert.deepEqual([x.items[0].id, x.items[0].guests, x.items[0].first], [last.id, 2, t.now + 20 * DAY]); assert.equal(x.items.length, before.length); assert(!JSON.stringify(x).includes('Guest Name'))
  if (bare) assert.deepEqual((x.bare as Row[]).map(r => [r.name, r.guests]), [[bare.name, 1]])
  await pub.unbook(t.env, { secret: key('two') }); x = await see(); assert.deepEqual([x.items[0].guests, x.items[0].first, x.bare.length], [1, t.now + 21 * DAY, 0], 'a cancelled visit does not count')
  const id = (await t.do(m, 'adviser', 'tester.open', { location: w.store, lot: last.lots[0].id, check_days: 30 })).id; x = await see(); assert(!x.items.some((r: Row) => r.id === last.id) && !x.items.some((r: Row) => r.guests) && !x.bare.length, 'the tester is out')
  await t.do(m, 'adviser', 'tester.close', { id, outcome: 'Empty' }); const was = t.now; t.now += 22 * DAY; try { assert(!((await see()).items as Row[]).some(r => r.guests), 'the visit is over') } finally { t.now = was }
})
