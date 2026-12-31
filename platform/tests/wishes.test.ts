// Scents that customers ask for and the company does not sell: counted in the stores, answered by whoever chooses the range.
import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { open, refuses } from './rig.ts'
import { staff } from '../tools/seed.ts'
import { DAY } from '../server/core.ts'
import { sweep } from '../server/jobs.ts'
import { SLIP } from '../server/commands/wishes.ts'
import type { Rig } from './rig.ts'
import type { Row } from '../server/core.ts'

let t: Rig
before(async () => { t = await open() }); after(async () => { await t.close() })
const later = async (ms: number) => { t.now += ms; await t.db.batch([t.db.q('UPDATE session SET expires=?', t.now + 400 * DAY)]) }
for (const m of ['ID', 'MY'] as const) test(`${m}: a wish is counted, answered and forgotten`, async () => {
  const w = t.w[m], was = t.now, act = (op: string, input: Row, who = 'cashier') => t.do(m, who, 'wish.' + op, input), see = async (who = 'cashier') => (await t.view(m, who, 'wishes', {})).items as Row[], count = async () => (await see()).map(r => [r.thing, r.n])
  await act('add', { location: w.store, thing: 'Oud  Royal' }); await act('add', { location: w.store, thing: 'oud royal ' }, 'adviser'); await act('add', { location: w.store, thing: 'Rose 12' }); assert.deepEqual(await count(), [['Oud Royal', 2], ['Rose 12', 1]])
  const [oud, rose] = await see(); await act('again', { location: w.store, id: oud.id }); assert.equal((await see())[0].n, 3)
  // Everybody takes back only their own, and the last one takes the wish with it.
  assert.equal((await see('manager'))[0].back, false); await refuses(act('back', { id: oud.id }, 'manager'), 'WISH_LATE'); await act('back', { id: oud.id }); await act('back', { id: rose.id }); assert.deepEqual(await count(), [['Oud Royal', 2]]); await refuses(act('again', { location: w.store, id: rose.id }), 'WISH_GONE')
  // The stores read the answer. Which store asked is shown only to those who choose the range.
  for (const who of ['cashier', 'manager']) { await refuses(act('answer', { id: oud.id, verdict: 'no' }, who), 'FORBIDDEN'); await refuses(act('drop', { id: oud.id }, who), 'FORBIDDEN') }
  await act('answer', { id: oud.id, verdict: 'plan', said: 'From March' }, 'buyer'); const [read] = await see(), [bought] = await see('buyer'); assert.deepEqual([read.answer, read.said, read.stores], ['plan', 'From March', undefined]); assert.deepEqual((bought.stores as Row[]).map(s => s.n), [2]); await act('answer', { id: oud.id, verdict: 'here' }, 'owner'); assert.equal((await see())[0].said, null)
  assert.equal((await t.view(m, 'buyer', 'wishes', {})).at, undefined); await refuses(act('add', { location: w.store, thing: 'x' }, 'buyer'), 'FORBIDDEN'); await refuses(t.view(m, 'finance', 'wishes', {}), 'FORBIDDEN'); await refuses(act('answer', { id: oud.id, verdict: 'maybe' }, 'buyer'), 'INPUT'); await refuses(act('add', { location: w.store, thing: '  ' }), 'INPUT')
  const o = m === 'ID' ? 'MY' : 'ID'; await refuses(t.do(o, 'buyer', 'wish.answer', { id: oud.id, verdict: 'no' }), 'WISH_GONE'); await refuses(t.do(o, 'cashier', 'wish.again', { location: t.w[o].store, id: oud.id }), 'WISH_GONE'); await refuses(act('again', { location: t.w[o].store, id: oud.id }, 'owner'), 'LOCATION')
  try {
    await later(SLIP + 1000); assert.equal((await see())[0].back, false); await refuses(act('back', { id: oud.id }), 'WISH_LATE'); await later(91 * DAY); assert.deepEqual((({ n, last }) => [n, last])((await see())[0]), [0, null])
  } finally { t.now = was }
  await act('drop', { id: oud.id }, 'buyer'); assert.deepEqual(await see(), []); assert.equal((await t.db.one('SELECT count(*) n FROM wish_ask WHERE entity=?', w.entity))!.n, 0)
})
test('a manager of one store counts there only, and a buyer of one store answers nothing', async () => {
  const w = t.w.ID; w.who.apart = await staff(t.env, w.entity, 'id.apart', [['manager', w.second!]], t.now); w.who.part = await staff(t.env, w.entity, 'id.part', [['buyer', w.second!]], t.now)
  await t.do('ID', 'cashier', 'wish.add', { location: w.store, thing: 'Fig' }); await t.do('ID', 'apart', 'wish.add', { location: w.second, thing: 'FIG' }); const x = await t.view('ID', 'apart', 'wishes', {}), [fig] = x.items as Row[]; assert.deepEqual([fig.n, fig.stores, (x.places as Row[]).map(p => p.id)], [2, undefined, [w.second]])
  await refuses(t.view('ID', 'apart', 'wishes', { at: w.store }), 'LOCATION'); await refuses(t.do('ID', 'apart', 'wish.again', { location: w.store, id: fig.id }), 'LOCATION'); assert.equal((await t.view('ID', 'part', 'wishes', {})).choosing, false); await assert.rejects(t.do('ID', 'part', 'wish.answer', { id: fig.id, verdict: 'no' }))
  const depot = (await t.db.one("SELECT id FROM location WHERE entity=? AND kind='warehouse' LIMIT 1", w.entity))!.id; await refuses(t.do('ID', 'owner', 'wish.add', { location: depot, thing: 'Fig' }), 'WISH_STORE')
})
test('a wish leaves a year after somebody last asked for it', async () => {
  const w = t.w.MY, was = t.now, once = (days: number) => Math.floor((was + days * DAY) / DAY) * DAY + 76 * 900000, left = async () => (await t.db.all('SELECT thing FROM wish WHERE entity=? ORDER BY thing', w.entity)).map(r => r.thing)
  for (const thing of ['Amber', 'Basil']) await t.do('MY', 'cashier', 'wish.add', { location: w.store, thing }); const basil = (await t.db.one("SELECT id FROM wish WHERE entity=? AND same='basil'", w.entity))!.id
  try { await later(200 * DAY); await t.do('MY', 'cashier', 'wish.again', { location: w.store, id: basil }); await sweep(t.env, once(364)); assert.deepEqual(await left(), ['Amber', 'Basil']); await sweep(t.env, once(367)); assert.deepEqual(await left(), ['Basil']); await sweep(t.env, once(567)); assert.deepEqual(await left(), []) } finally { t.now = was }
})
