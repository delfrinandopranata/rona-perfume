// Finding a customer by name: only the right people find them, under the name they have now, however it is written.
import { assert, check, hire, refusal } from '../lib/platform.ts'
import type { Rig, Row } from '../lib/platform.ts'
import * as pub from '../../../platform/server/public.ts'

type M = 'ID' | 'MY'
let n = 0
/** A customer as the shop makes one, by ordering. */
async function buyer(r: Rig, m: M, name: string, location = r.w[m].store) {
  const x = await r.web(m, [{ sku: r.w[m].sku.S01, qty: 1 }], {}, { name, contact: `person${++n}@example.com`, contact_kind: 'email' }), id = (await r.db.one('SELECT customer FROM orders WHERE id=?', x.o.id))!.customer as string
  if (location !== r.w[m].store) await r.db.batch([r.db.q('UPDATE orders SET location=? WHERE id=?', location, x.o.id)]); return { id, order: x.o.id as string, secret: x.secret }
}
const add = (r: Rig, m: M, rows: [string, string][]) => r.db.batch(rows.map(([id, name], i) => r.db.q('INSERT INTO customer(id,entity,name,at) VALUES(?,?,?,?)', id, r.w[m].entity, name, r.now + i)))
const find = async (r: Rig, m: M, q: string, who = 'care') => ((await r.view(m, who, 'customers', { q })).items as Row[]).map(x => x.id as string)
const far = async (r: Rig, m: M) => r.w[m].second ?? (await r.do(m, 'owner', 'location.save', { name: 'Second store', kind: 'store', tz: 'Asia/Kuala_Lumpur' })).id as string

for (const m of ['ID', 'MY'] as M[]) {
  check('R093.1 R006.3', `${m}: a store finds only the customers it served, and other roles and sellers find nobody`, async r => {
    const w = r.w[m], there = await far(r, m), here = await buyer(r, m, 'Rahma Kencana'), away = await buyer(r, m, 'Rahma Pertiwi', there), bad: string[] = [], other = m === 'ID' ? 'MY' : 'ID'
    for (const role of ['adviser', 'manager', 'care'] as const) { await hire(r, m, 'far-' + role, [[role, there]]); await hire(r, m, 'near-' + role, [[role, w.store]]) }
    for (const role of ['adviser', 'manager', 'care']) for (const [who, mine, not] of [['near-' + role, here, away], ['far-' + role, away, here]] as [string, Row, Row][]) for (const q of ['rahma', 'rahma kencana', 'rahma pertiwi', 'pertiwi', 'kencana', here.id, away.id, '']) { const got = await find(r, m, q, who); if (got.includes(not.id)) bad.push(`${who} finds a customer of the other store with "${q}"`); if (['rahma', mine.id, ''].includes(q) && !got.includes(mine.id)) bad.push(`${who} misses their own customer with "${q}"`) }
    assert.deepEqual((await find(r, m, 'rahma')).sort(), [here.id, away.id].sort()); for (const q of ['rahma', here.id]) if ((await find(r, other, q)).length) bad.push('the other seller finds ' + q)
    for (const who of ['warehouse', 'finance', 'buyer']) if (await refusal(r.view(m, who, 'customers', { q: 'rahma' })) === 'ACCEPTED') bad.push(who + ' may search'); assert.deepEqual(bad, [])
  })
  check('R096.1 R096.3', `${m}: a renamed customer is found under the new name only, and an erased one under none`, async r => {
    const w = r.w[m], a = await buyer(r, m, 'Lestari Wulan Wulan'), b = await buyer(r, m, 'Lestari Dewi'); w.who.care.stepUp = r.now + 300000
    await pub.profile(r.env, { secret: a.secret, action: 'rename', name: 'Wulan Maharani' }, r.now); assert.deepEqual(await find(r, m, 'lestari'), [b.id]); assert.deepEqual(await find(r, m, 'mahar'), [a.id]); assert.deepEqual(await find(r, m, 'wulan'), [a.id])
    // The same person twice: one profile is joined to the other, and a request to erase covers both.
    for (const x of [a, b]) await r.do(m, 'care', 'customer.verify', { id: x.id, evidence: 'Seen in store' }); await r.dual(m, 'care', 'manager', 'customer.merge', { from: b.id, into: a.id, evidence: 'Same person' })
    await r.do(m, 'care', 'customer.erase', { id: a.id, basis: 'Written request' }); for (const q of ['lestari', 'dewi', 'wulan', 'maharani', a.id, b.id]) assert.deepEqual(await find(r, m, q), [], q); assert(!(await find(r, m, '')).some(x => x === a.id || x === b.id))
    // No part of the name is left anywhere in the search data.
    const tables = (await r.db.all("SELECT name FROM sqlite_master WHERE type='table' AND name LIKE 'name%'")).map(t => t.name as string); assert(tables.length); for (const t of tables) assert.doesNotMatch(JSON.stringify(await r.db.all(`SELECT * FROM ${t}`)), /lestari|dewi|wulan|maharani/i, t)
  })
  check('R093.1', `${m}: a name is found however it is written`, async r => {
    const names: [string, string, string[]][] = [['q1', `Siti "Ita" Nur'aini`, ['"ita"', "nur'aini", `siti "ita" nur'aini`, 'SITI']], ['q2', 'Back\\slash 50% _x', ['back\\slash', '50%', '_x']], ['q3', 'Élodie Müller', ['Élodie', 'Müller', 'élodie', 'ÉLODIE', 'müller']], ['q4', 'Ana\u00a0Beatriz', ['ana', 'beatriz']], ['q5', 'Tan\tMei Ling', ['tan', 'mei ling']], ['q6', '陈美玲', ['陈美', '陈美玲']], ['q7', 'Jose\u0301 Ngu', ['José', 'Jose\u0301', 'ngu']], ['q8', 'x'.repeat(80), ['x'.repeat(80)]], ['q9', `a","b`, [`a","b`]], ['q0', "Robert'); DROP TABLE customer;--", ["robert');", 'drop table']]], bad: string[] = []
    await add(r, m, names.map(([id, name]) => ['cu_' + id, name])); for (const [id, name, asks] of names) for (const q of asks) { const got = await find(r, m, q); if (!got.includes('cu_' + id)) bad.push(`"${name.slice(0, 30)}" is not found with "${q.slice(0, 30)}"`); if (got.length > 1) bad.push(`"${q}" also finds ${got}`) }
    for (const q of ['%', '_', '*', '""', "' OR 1=1", '\\']) { const got = await find(r, m, q); if (got.length > 1) bad.push(`"${q}" finds ${got.length}`) }
    const long = await find(r, m, 'word '.repeat(5000)).catch(e => { bad.push('a very long question: ' + e.message); return [] }); assert.equal(long.length, 0); assert.deepEqual(bad, [])
  })
  check('R093.1', `${m}: a common first name does not hide a customer whose full name is typed`, async r => {
    const w = r.w[m]; for (let a = 0; a < 1500; a += 500) await r.env.DB.batch([r.env.DB.prepare(`WITH RECURSIVE s(n) AS (SELECT ${a} UNION ALL SELECT n+1 FROM s WHERE n+1<${a + 500}) INSERT INTO customer(id,entity,name,at) SELECT 'cu_0'||n,?,'Siti Nomor'||n,n FROM s`).bind(w.entity)])
    await add(r, m, [['cu_zz', 'Siti Ai']]); const mine = await buyer(r, m, 'Siti Yu'); await r.db.batch([r.db.q("UPDATE customer SET id=id WHERE id=?", mine.id)]); await hire(r, m, 'near-adviser', [['adviser', w.store]]); const bad: string[] = []
    if (!(await find(r, m, 'siti ai')).includes('cu_zz')) bad.push('care does not find "Siti Ai" by the full name'); if (!(await find(r, m, 'siti', 'near-adviser')).includes(mine.id)) bad.push('the adviser of a store with one Siti does not find her'); assert.deepEqual(bad, [])
  })
}
