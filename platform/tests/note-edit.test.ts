// A team note is corrected or shown for longer, and nobody counts as a reader of words they did not see.
import test, { afterEach, beforeEach } from 'node:test'
import assert from 'node:assert/strict'
import { iso, open, refuses } from './rig.ts'
import type { Rig } from './rig.ts'
import { DAY } from '../server/core.ts'
import type { Row } from '../server/core.ts'

let t: Rig; beforeEach(async () => { t = await open(); await t.db.batch([t.db.q('DELETE FROM note_seen'), t.db.q('DELETE FROM team_note')]) }); afterEach(() => t.close())
type M = 'ID' | 'MY'
const day = (n: number) => iso(t.now + n * DAY + 8 * 3600000), post = async (m: M, i: Row = {}, who = 'owner') => (await t.do(m, who, 'note.post', { location: t.w[m].store, note: 'Count on Fryday', expires: day(1), confirm: true, ...i })).id as string
const edit = (m: M, id: string, i: Row = {}, who = 'owner') => t.do(m, who, 'note.edit', { id, note: 'Count on Fryday', expires: day(1), confirm: true, ...i })
const one = async (m: M, who: string, id: string) => ((await t.view(m, who, 'notes')).items as Row[]).find(n => n.id === id)!, seen = (m: M, who: string, id: string, at?: number) => t.do(m, who, 'note.seen', { id, at })

for (const m of ['ID', 'MY'] as const) test(`${m}: new words are read again, a later day is not`, async () => {
  const id = await post(m); await seen(m, 'cashier', id); const first = await one(m, 'owner', id)
  // Another last day: the same words, so whoever has read them has.
  await edit(m, id, { expires: day(5) }); let x = await one(m, 'owner', id); assert.deepEqual([x.until, x.waiting, x.at], [day(5), first.waiting, first.at]); assert((await one(m, 'cashier', id)).seen)
  t.now += 1000; await edit(m, id, { note: ' Count on Friday ', expires: day(5) }); x = await one(m, 'owner', id); assert.equal(x.text, 'Count on Friday'); assert.equal(x.waiting.length, x.readers); assert.equal((await one(m, 'cashier', id)).seen, null)
  // A form that was open all the while still shows the old words.
  await refuses(seen(m, 'cashier', id, first.at), 'NOTE_NEW'); await seen(m, 'cashier', id, x.at); assert.equal((await one(m, 'cashier', id)).seen, t.now); await seen(m, 'finance', await post(m, { location: undefined }))
})
test('the writer of the new words is its author, and its readers are the others', async () => {
  const id = await post('ID'); await seen('ID', 'manager', id); await edit('ID', id, { note: 'Count on Friday' }, 'manager'); const a = await one('ID', 'owner', id), b = await one('ID', 'manager', id); assert.deepEqual([a.own, b.own, a.seen], [false, true, null])
  await edit('ID', id, { note: 'Count on Friday', confirm: false }, 'owner'); const c = await one('ID', 'manager', id); assert.deepEqual([c.own, c.confirm, c.waiting], [true, false, undefined], 'only the question went')
})
test('a note is changed by those who may remove it, on a day it still shows', async () => {
  const id = await post('ID'), all = await post('ID', { location: undefined }), away = await post('ID', { location: t.w.ID.second }); await refuses(edit('ID', id), 'NOTE_SAME'); await refuses(edit('ID', id, { note: 'x' }, 'cashier'), 'FORBIDDEN'); for (const n of [all, away]) await refuses(edit('ID', n, { note: 'x' }, 'manager'), 'LOCATION'); await refuses(edit('MY', id, { note: 'x' }), 'NOTE_GONE')
  for (const expires of [day(-1), day(61)]) await refuses(edit('ID', id, { expires }), 'NOTE_DAY'); await refuses(edit('ID', id, { note: ' ' }), 'INPUT'); await edit('ID', id, { expires: day(0) }); for (let n = 0; n < 9; n++) await post('ID'); await edit('ID', id, { note: 'The list is full', expires: day(0) })
  t.now += DAY; await t.db.q('UPDATE session SET expires=?', t.now + DAY).run(); await refuses(edit('ID', id, { note: 'Too late' }), 'NOTE_GONE')
})
