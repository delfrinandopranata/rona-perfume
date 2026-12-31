// Whoever judges a reported reaction sees at once whether the lot is still on sale and whether other reports name it.
import test, { afterEach, beforeEach } from 'node:test'
import assert from 'node:assert/strict'
import { open, refuses } from './rig.ts'
import type { Rig } from './rig.ts'
import type { Row } from '../server/core.ts'
import { DAY, dayIn } from '../server/core.ts'

let t: Rig; beforeEach(async () => { t = await open() }); afterEach(async () => { await t.close() })
type M = 'ID' | 'MY'
const report = async (m: M, lot: string) => (await t.do(m, 'safety', 'doc.save', { kind: 'adverse', data: { lot, health: 'Red skin', reviewer: 'Dr', channel: 'phone', due: dayIn(m, t.now + DAY) } })).id as string, see = (m: M, id: string, who = 'safety') => t.view(m, who, 'reaction', { id }) as Promise<Row>
const code = async (m: M, sku = 'S01') => (await t.db.one('SELECT code FROM lot WHERE id=?', t.w[m].lot[sku]!))!.code as string, free = async (m: M, sku = 'S01') => (await t.db.one("SELECT sum(qty) n FROM stock WHERE lot=? AND bucket='available'", t.w[m].lot[sku]!))!.n as number

for (const m of ['ID', 'MY'] as const) test(`R090 ${m}: a report shows how many units of its lot are on sale, until the lot is on hold`, async () => {
  const id = await report(m, ' ' + (await code(m)).toLowerCase() + ' '), x = await see(m, id); assert.equal(x.others, 0); assert.equal(x.lots.length, 1)
  assert.deepEqual([x.lots[0].id, x.lots[0].state, x.lots[0].units, x.lots[0].name], [t.w[m].lot.S01, 'released', await free(m), 'Pagi']); assert.ok(x.lots[0].units > 0)
  await t.do(m, 'safety', 'lot.hold', { id: t.w[m].lot.S01, reason: 'Reported reaction' }); const y = await see(m, id); assert.deepEqual([y.lots[0].state, y.lots[0].units], ['held', 0], 'a lot on hold sells nothing')
  for (const who of ['care', 'manager', 'marketing', 'owner']) await refuses(see(m, id, who), 'FORBIDDEN')
})
test('R090 other reports of the same lot are counted, however the code was typed, and those of another country are not', async () => {
  const c = await code('ID'), a = await report('ID', c); await report('ID', c.toLowerCase()); const done = await report('ID', c + ' '); await report('ID', await code('ID', 'S02')); await report('MY', c); assert.equal((await see('ID', a)).others, 2)
  await t.db.batch([t.db.q("UPDATE doc SET state='closed' WHERE id=?", done)]); const x = await see('ID', a); assert.deepEqual([x.others, x.open], [2, 1], 'a closed report still counts'); await refuses(see('MY', a), 'DOC')
})
test('R090 a report without a lot, or with a code nobody has, says so', async () => {
  const none = await see('ID', await report('ID', 'unknown')); assert.deepEqual([none.known, none.lots, none.others], [false, [], 0]); await report('ID', 'unknown'); assert.equal((await see('ID', await report('ID', '-'))).others, 0, 'reports without a lot have nothing in common')
  const odd = await see('ID', await report('ID', 'NOPE-1')); assert.deepEqual([odd.known, odd.lots], [true, []])
})
test('R090 a set that holds the lot counts with it', async () => {
  const w = t.w.ID, kit = (await t.db.one("SELECT l.id,sum(s.qty) n FROM lot l JOIN stock s ON s.lot=l.id AND s.bucket='available' JOIN sku k ON k.id=l.sku AND k.kind='kit' WHERE l.entity=? GROUP BY l.id", w.entity)) ?? { id: w.lot.S02, n: await free('ID', 'S02') }
  await t.db.batch([t.db.q('INSERT OR IGNORE INTO lot_component(parent,child,units) VALUES(?,?,1)', kit.id, w.lot.V01!)]); const x = await see('ID', await report('ID', await code('ID', 'V01'))); assert.equal(x.lots[0].sets, kit.n)
})
