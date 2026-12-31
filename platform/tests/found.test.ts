// Things that customers left in a store.
import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { open, refuses } from './rig.ts'
import { staff } from '../tools/seed.ts'
import { DAY } from '../server/core.ts'
import type { Rig } from './rig.ts'
import type { Row } from '../server/core.ts'

let t: Rig
before(async () => { t = await open() }); after(async () => { await t.close() })
for (const m of ['ID', 'MY'] as const) test(`${m}: a found item is kept until somebody closes it`, async () => {
  const w = t.w[m], was = t.now, other = t.w[m === 'ID' ? 'MY' : 'ID'], see = async (who = 'cashier', at = w.store) => (await t.view(m, who, 'found', { at })).items as Row[], add = (thing: string, who = 'cashier', location = w.store) => t.do(m, who, 'found.add', { location, thing, kept: ' Back office ' }), end = (id: string, ended = 'returned', who = 'cashier') => t.do(m, who, 'found.end', { id, ended })
  const later = async (n: number) => { t.now = was + n * DAY; await t.db.batch([t.db.q('UPDATE session SET expires=?', t.now + 90 * DAY)]) }
  assert.deepEqual(await see(), []); const a = await add('Black umbrella')
  try {
    await later(1); const b = await add('Wool scarf', 'adviser'); assert.deepEqual((await see('manager')).map(r => [r.thing, r.kept, r.ended]), [['Wool scarf', 'Back office', null], ['Black umbrella', 'Back office', null]])
    await end(a.id); await refuses(end(a.id, 'cleared'), 'FOUND_GONE'); const x = (await see()).find(r => r.id === a.id)!; assert.equal(x.ended, 'returned'); assert.equal(x.ended_at, t.now); assert(x.ended_by)
    // Whatever is still in the store stays on the list, however old. What has left goes after 90 days.
    await later(92); assert.deepEqual((await see()).map(r => r.id), [b.id]); await add('Glove'); assert.equal((await t.db.one('SELECT count(*) n FROM found_item WHERE entity=?', w.entity))!.n, 2)
    await refuses(end(b.id, 'lost'), 'INPUT'); await refuses(add(' '), 'INPUT'); await refuses(add('x'.repeat(161)), 'INPUT'); await refuses(add('x', 'finance'), 'FORBIDDEN'); await refuses(see('finance'), 'FORBIDDEN'); await refuses(add('x', 'owner', other.store), 'LOCATION'); await refuses(see('owner', other.store), 'LOCATION')
    await refuses(t.do(m === 'ID' ? 'MY' : 'ID', 'owner', 'found.end', { id: b.id, ended: 'returned' }), 'FOUND_GONE')
  } finally { t.now = was }
})
test('what is still in the store stays on the list, also after hundreds of closed items', async () => {
  const w = t.w.MY, a = await t.do('MY', 'cashier', 'found.add', { location: w.store, thing: 'Old umbrella', kept: 'Back office' }), by = (await t.db.one('SELECT staff FROM found_item WHERE id=?', a.id))!.staff
  await t.db.batch([t.db.q("WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i+1 FROM n WHERE i<450) INSERT INTO found_item(id,entity,location,thing,kept,staff,at,ended,ended_by,ended_at) SELECT 'many'||i,?1,?2,'Thing','Till',?3,?4,'returned',?3,?4 FROM n", w.entity, w.store, by, t.now + 1000)])
  t.now += 2000; const items = (await t.view('MY', 'cashier', 'found', { at: w.store })).items as Row[]; assert.equal(items.length, 400); assert(items.some(r => r.id === a.id))
})
test('each person sees and closes the items of their own stores only', async () => {
  const w = t.w.ID; w.who.away = await staff(t.env, w.entity, 'id.away', [['cashier', w.second!]], t.now); const a = await t.do('ID', 'cashier', 'found.add', { location: w.store, thing: 'Key ring', kept: 'Till' })
  const x = await t.view('ID', 'away', 'found', {}); assert.deepEqual((x.places as Row[]).map(l => l.id), [w.second]); assert.deepEqual(x.items, []); await refuses(t.view('ID', 'away', 'found', { at: w.store }), 'LOCATION'); await refuses(t.do('ID', 'away', 'found.end', { id: a.id, ended: 'returned' }), 'LOCATION'); await refuses(t.do('ID', 'away', 'found.add', { location: w.store, thing: 'x', kept: 'x' }), 'LOCATION')
})
