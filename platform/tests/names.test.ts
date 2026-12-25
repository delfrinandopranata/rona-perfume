// Finding a customer by name must stay cheap and private however many customers there are.
import test, { after, before } from 'node:test'
import assert from 'node:assert/strict'
import { meter } from '../server/core.ts'
import { readFileSync } from 'node:fs'
import { cleanName } from '../server/office.ts'
import { migrations, open, statements } from './rig.ts'
import type { Rig } from './rig.ts'

let t: Rig; before(async () => { t = await open() }); after(() => t.close())
const add = (rows: [string, string][], m: 'ID' | 'MY' = 'ID') => t.db.batch(rows.map(([id, name], i) => t.db.q('INSERT INTO customer(id,entity,name,at) VALUES(?,?,?,?)', id, t.w[m].entity, name, t.now + i)))
const find = async (q: string, who = 'care', m: 'ID' | 'MY' = 'ID') => (await t.view(m, who, 'customers', { q })).items.map((x: any) => x.id).sort()
const words = async (id: string) => (await t.db.all('SELECT word FROM name_word WHERE customer=? ORDER BY word', id)).map(x => x.word)

test('R093 a customer is found by the start of any word of the name, or by the profile code', async () => {
  await add([['cu_a', 'Siti Aminah binti Yusof'], ['cu_b', 'Aminah  Siti'], ['cu_c', `O"Neil \\ 100%_`], ['cu_d', 'siti siti'], ['cu_e', '']]); await add([['cu_my', 'Siti Aminah']], 'MY')
  assert.deepEqual(await find('aminah'), ['cu_a', 'cu_b']); assert.deepEqual(await find('SITI yus'), ['cu_a']); assert.deepEqual(await find(' siti  ami '), ['cu_a', 'cu_b']); assert.deepEqual(await find('siti'), ['cu_a', 'cu_b', 'cu_d']); assert.deepEqual(await find('minah'), [])
  assert.deepEqual(await find('cu_e'), ['cu_e']); assert.deepEqual(await find('o"neil'), ['cu_c']); assert.deepEqual(await find('\\'), ['cu_c']); assert.deepEqual(await find('100%'), ['cu_c']); assert.deepEqual(await find('%'), []); assert.deepEqual(await find('siti', 'care', 'MY'), ['cu_my']); assert.deepEqual(await find('cu_my'), [])
  assert((await find('')).includes('cu_e'), 'without a search the newest are listed')
})
test('R008 a changed or erased name leaves the search in the same step', async () => {
  await t.db.batch([t.db.q("UPDATE customer SET name='Dewi Lestari' WHERE id='cu_b'")]); assert.deepEqual(await words('cu_b'), ['', 'dewi', 'lestari']); assert.deepEqual(await find('aminah'), ['cu_a']); assert.deepEqual(await find('lest'), ['cu_b'])
  await t.do('ID', 'care', 'customer.erase', { id: 'cu_b', basis: 'Written request' }); assert.deepEqual(await words('cu_b'), ['']); assert.deepEqual(await find('dewi'), []); assert.deepEqual(await find('cu_b'), [])
})
test('R093 names stored before the new word split are found by every word, and the server splits like the migration', async () => {
  const sql = readFileSync(migrations + '0031_name_space.sql', 'utf8'); for (const x of ['NEW.name', 'OLD.name', 'c.name']) assert(sql.includes(cleanName(x)), x)
  await add([['cu_tab', 'Wong\tMei\u00a0Fen']]); await t.db.batch([t.db.q("DELETE FROM name_word WHERE customer='cu_tab'"), t.db.q("INSERT INTO name_word(entity,word,customer) VALUES(?,?,'cu_tab')", t.w.ID.entity, 'wong\tmei\u00a0fen')])
  await t.db.batch(statements(sql).filter(s => !/TRIGGER/.test(s)).map(s => t.db.q(s))); assert.deepEqual(await words('cu_tab'), ['', 'fen', 'mei', 'wong']); assert.deepEqual(await find('fen'), ['cu_tab'])
})
test('R006 a store finds only customers it has served', async () => {
  const { o } = await t.web('ID', [{ sku: t.w.ID.sku.S01, qty: 1 }], {}, { name: 'Ratna Sari', contact: 'ratna@example.com', contact_kind: 'email' }), id = (await t.db.one('SELECT customer FROM orders WHERE id=?', o.id))!.customer
  assert.deepEqual(await find('ratna', 'adviser'), [id]); assert.deepEqual(await find('siti', 'adviser'), []); await t.db.batch([t.db.q('UPDATE orders SET location=? WHERE id=?', t.w.ID.second!, o.id)]); assert.deepEqual(await find('ratna', 'adviser'), []); assert.deepEqual(await find(id, 'adviser'), [])
})
test('R014 a search among 20,000 customers reads only those it finds, and says when a name is too common', async () => {
  for (let a = 0; a < 20000; a += 5000) await t.env.DB.batch([t.env.DB.prepare(`WITH RECURSIVE s(n) AS (SELECT ${a} UNION ALL SELECT n+1 FROM s WHERE n+1<${a + 5000}) INSERT INTO customer(id,entity,name,at) SELECT 'cx_'||n,?,'Budi Nomor'||n,n FROM s`).bind(t.w.ID.entity)])
  const cost = async (q: string) => { const was = meter.read, r = await t.view('ID', 'care', 'customers', { q }); return { read: meter.read - was, r } }
  const one = await cost('nomor19999'); assert.equal(one.r.items.length, 1); assert(!one.r.more); assert(one.read < 30, `one: ${one.read}`)
  const none = await cost('zulkifli'); assert.equal(none.r.items.length, 0); assert(none.read < 30, `none: ${none.read}`)
  const both = await cost('budi nomor19999'); assert.equal(both.r.items.length, 1); assert(both.read < 30, `both: ${both.read}`)
  const many = await cost('budi'); assert.equal(many.r.items.length, 80); assert.equal(many.r.more, true); assert(many.read < 8000, `many: ${many.read}`); console.log('rows read', one.read, none.read, both.read, many.read)
})
