// Notes from an owner or manager to the people of a store, or to everyone.
import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { iso, open, refuses } from './rig.ts'
import { staff } from '../tools/seed.ts'
import type { Rig } from './rig.ts'
import type { Row } from '../server/core.ts'
import { DAY } from '../server/core.ts'

let t: Rig
before(async () => { t = await open() }); after(async () => { await t.close() })
const read = async (m: 'ID' | 'MY', who: string) => ((await t.view(m, who, 'notes')).items as Row[]).map(n => n.text)
for (const m of ['ID', 'MY'] as const) test(`${m}: a note reaches its readers until its last day`, async () => {
  const w = t.w[m], was = t.now, today = iso(was + 8 * 3600000), day = (n: number) => iso(was + n * DAY + 8 * 3600000), post = (who: string, i: Row) => t.do(m, who, 'note.post', { note: 'Count the gift bags', expires: day(1), ...i })
  assert.deepEqual(await read(m, 'cashier'), [])
  const all = await post('owner', { note: '  Stock count on Friday\nat eight ' }), here = await post('owner', { location: w.store, expires: today })
  assert.deepEqual((await read(m, 'cashier')).sort(), ['Count the gift bags', 'Stock count on Friday\nat eight']); assert.deepEqual(await read(m === 'ID' ? 'MY' : 'ID', 'cashier'), [], 'the other company reads nothing')
  assert((await t.view(m, 'cashier', 'notes')).items.every((n: Row) => n.mine === false)); assert.deepEqual((await t.view(m, 'cashier', 'notes')).places, [])
  for (const expires of [day(-1), day(61)]) await refuses(post('owner', { expires }), 'NOTE_DAY'); await refuses(post('owner', { note: ' ' }), 'INPUT'); await refuses(post('owner', { note: 'x'.repeat(301) }), 'INPUT'); await refuses(post('cashier', {}), 'FORBIDDEN'); await refuses(post('owner', { location: t.w[m === 'ID' ? 'MY' : 'ID'].store }), 'LOCATION')
  try {
    t.now = was + DAY; assert.deepEqual(await read(m, 'cashier'), ['Stock count on Friday\nat eight'], 'its last day is over'); t.now = was
    await t.do(m, 'owner', 'note.drop', { id: all.id }); assert.deepEqual(await read(m, 'cashier'), ['Count the gift bags']); await refuses(t.do(m, 'owner', 'note.drop', { id: all.id }), 'NOTE_GONE'); await refuses(t.do(m, 'cashier', 'note.drop', { id: here.id }), 'FORBIDDEN')
    for (let n = 0; n < 9; n++) await post('owner', { location: w.store, note: 'Note ' + n }); await refuses(post('owner', { location: w.store }), 'NOTE_MANY'); await post('owner', { note: 'For everyone' })
    // A month after their last day the words are gone for good, with the next note.
    await t.db.batch([t.db.q('UPDATE session SET expires=?', was + 90 * DAY)]); t.now = was + 40 * DAY
    await post('owner', { note: 'New year', expires: day(41) }); assert.equal((await t.db.one('SELECT count(*) n FROM team_note WHERE entity=?', w.entity))!.n, 1)
  } finally { t.now = was; await t.db.batch([t.db.q('DELETE FROM team_note')]) }
})
test('a manager of one store writes and removes notes there only', async () => {
  const w = t.w.ID, away = w.second!, note = { note: 'Bring the display back', expires: iso(t.now + DAY) }; for (const [who, role, at] of [['boss', 'manager', away], ['clerk', 'cashier', away], ['near', 'cashier', w.store]] as const) w.who[who] = await staff(t.env, w.entity, 'id.' + who, [[role, at]], t.now)
  const mine = await t.do('ID', 'boss', 'note.post', { ...note, location: away }), all = await t.do('ID', 'owner', 'note.post', { ...note, note: 'All of us' }), other = await t.do('ID', 'owner', 'note.post', { ...note, note: 'Not yours', location: w.store })
  assert.deepEqual((await read('ID', 'clerk')).sort(), ['All of us', 'Bring the display back']); assert(!(await read('ID', 'near')).includes('Bring the display back'))
  const x = await t.view('ID', 'boss', 'notes'); assert.equal(x.everyone, false); assert.deepEqual(x.places.map((l: Row) => l.id), [away]); assert.deepEqual((x.items as Row[]).filter(n => n.mine).map(n => n.id), [mine.id])
  await refuses(t.do('ID', 'boss', 'note.post', note), 'LOCATION'); await refuses(t.do('ID', 'boss', 'note.post', { ...note, location: w.store }), 'LOCATION'); for (const id of [all.id, other.id]) await refuses(t.do('ID', 'boss', 'note.drop', { id }), 'LOCATION')
  await t.do('ID', 'boss', 'note.drop', { id: mine.id }); assert.deepEqual((await read('ID', 'clerk')).includes('Bring the display back'), false)
})
