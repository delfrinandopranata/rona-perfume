// A month leaves the main database only with an accepted tax file, and its downloads hold every line once, before, during and after the move.
import { step } from '../../../platform/server/archive.ts'
import { DAY, newId } from '../../../platform/server/core.ts'
import { closeMonths } from '../../../platform/tools/archive.ts'
import { assert, check, collected, refusal } from '../lib/platform.ts'
import type { Rig, Row } from '../lib/platform.ts'

type M = 'ID' | 'MY'
const year = async (r: Rig) => { r.now += 400 * DAY; await r.db.batch([r.db.q('UPDATE session SET expires=?', r.now + 30 * DAY)]); for (const m of ['ID', 'MY'] as M[]) for (const x of Object.values(r.w[m].who) as Row[]) x.stepUp = r.now + 30 * DAY }
const left = async (r: Rig, m: M, ym: string) => (await r.db.one("SELECT count(*) n FROM journal WHERE entity=? AND substr(day,1,7)=?", r.w[m].entity, ym))!.n as number
const all = async (r: Rig, m: M) => { let n = 0; for (let i = 0; i < 400; i++) { const x = await step(r.env, r.w[m].entity, 3, r.now); if (x === 'stopped') throw Error('stopped'); if (!x) return n; if (x !== 'sealed') n += x.moved } throw Error('no end') }
const text = (x: Row) => JSON.stringify(x)
/** One download, page by page, as a browser asks for it. `between` runs after the first page. */
/** Downloads as the page does: when records moved meanwhile the server says so, and the download begins again. */
async function load(r: Rig, m: M, table: string, month: string, between?: () => Promise<unknown>) {
  let rows: string[] = [], after = '', pages = 0, begun = 1
  do {
    const x = await r.view(m, 'finance', 'export', { table, month, ...(after ? { after } : {}) }).catch((e: any) => { if (e.code !== 'EXPORT_MOVED' || begun++ > 3) throw e; return null })
    if (!x) { rows = []; after = ''; continue }
    assert(!x.away); rows.push(...x.rows.map(text)); after = x.next ?? ''; if (!pages++) await between?.(); assert(pages < 200)
  } while (after || !rows.length && begun > 1 && begun < 4)
  return { rows: rows.sort(), pages, begun }
}
const lines = async (r: Rig, m: M, ym: string) => (await r.db.all("SELECT j.day,j.ref,j.memo,l.account,l.amount,l.currency FROM journal j JOIN journal_line l ON l.journal=j.id WHERE j.entity=? AND substr(j.day,1,7)=?", r.w[m].entity, ym)).map(text).sort()
const orders = async (r: Rig, m: M, ym: string) => (await r.db.all("SELECT number,origin,day,currency,total,tax,state,pay FROM orders WHERE entity=? AND substr(day,1,7)=?", r.w[m].entity, ym)).map(text).sort()
/** Many entries and orders on few days, so that one day fills more than a page. */
async function crowd(r: Rig, m: M, n: number) {
  const e = r.w[m].entity, cur = m === 'ID' ? 'IDR' : 'MYR', o = (await r.db.one('SELECT * FROM orders WHERE entity=? LIMIT 1', e))!, cols = Object.keys(o); const put: any[] = []
  for (let i = 0; i < n; i++) { const id = newId('jr'), day = i % 7 ? '2026-12-11' : ['2026-11-30', '2026-12-01', '2026-12-31', '2027-01-01'][i % 4]; put.push(r.db.q('INSERT INTO journal(id,entity,day,ref,memo,at) VALUES(?,?,?,?,?,?)', id, e, day, 'crowd:' + i, 'Crowd ' + i, r.now), r.db.q('INSERT INTO journal_line(journal,n,account,amount,currency) VALUES(?,1,?,?,?),(?,2,?,?,?)', id, 'cash', i + 1, cur, id, 'write_off', -i - 1, cur)); const v: Row = { ...o, id: newId('or'), number: 'X-' + String(i).padStart(5, '0'), day, lookup_hash: null }; put.push(r.db.q(`INSERT INTO orders(${cols.join()}) VALUES(${cols.map(() => '?').join()})`, ...cols.map(c => v[c]))) }
  for (let i = 0; i < put.length; i += 300) await r.db.batch(put.slice(i, i + 300))
}

for (const m of ['ID', 'MY'] as M[]) {
  check('R110.1 R014.1', `${m}: a month stays until the tax office has accepted its file`, async r => {
    await collected(r, m, [{ sku: r.w[m].sku.S02, qty: 1 }]); await year(r); await closeMonths(r, m); const file = 'dc_filed_' + m + '_2026-12', o = m === 'ID' ? 'MY' : 'ID', was = await left(r, m, '2026-12'); assert(was > 0); await r.shelf(); const own = m === 'ID' ? 'coretax_retail' : 'myinvois_month'
    const put = (state: string, data: Row) => r.db.batch([r.db.q('UPDATE doc SET state=?,data=? WHERE id=?', state, JSON.stringify(data), file)]), bad: string[] = [], good = { template: own, month: '2026-12' }
    const cases: [string, () => Promise<unknown>][] = [...['draft', 'approved', 'pending', 'rejected', 'retired'].map(s => [s, () => put(s, good)] as [string, () => Promise<unknown>]), ['accepted for another month', () => put('acknowledged', { ...good, month: '2026-11' })], ['an accepted internal paper', () => put('acknowledged', { ...good, template: 'internal' })], ['an accepted file of one sale', () => put('acknowledged', { template: m === 'ID' ? 'coretax' : 'myinvois', month: '2026-12' })],
      ['the file of the other seller', () => r.db.batch([r.db.q('UPDATE doc SET entity=?,state=? WHERE id=?', r.w[o].entity, 'acknowledged', file), r.db.q('UPDATE doc SET data=? WHERE id=?', JSON.stringify(good), file)])]]
    for (const [name, set] of cases) { await set(); await all(r, m); if (await left(r, m, '2026-12') !== was) { bad.push(name); break } } assert.deepEqual(bad, [], 'the month left with this in place of an accepted file')
    // Accepted, then under correction: the new file is made from the entries, so they are still needed.
    await r.db.batch([r.db.q('UPDATE doc SET entity=?,state=? WHERE id=?', r.w[m].entity, 'acknowledged', file), r.db.q("INSERT INTO doc(id,entity,kind,subject,state,rev,live_rev,data,expires,editor,reviewer,updated) VALUES('dc_corr',?,'filing','','draft',1,NULL,?,NULL,'x',NULL,1)", r.w[m].entity, JSON.stringify({ ...good, corrects: file }))]); await all(r, m); assert.equal(await left(r, m, '2026-12'), was, 'left while a correction was open')
    await r.db.batch([r.db.q("UPDATE doc SET state='acknowledged' WHERE id='dc_corr'")]); await all(r, m); assert((await left(r, m, '2026-12')) < was, 'an accepted month can leave, or this proves nothing')
  })
  check('R008.4 R014.1', `${m}: the monthly downloads hold every line once, before, half way through and after the move`, async r => {
    await collected(r, m, [{ sku: r.w[m].sku.S02, qty: 1 }]); await crowd(r, m, 1700); await year(r); await closeMonths(r, m); const months = ['2026-11', '2026-12', '2027-01'], want: Row = {}; for (const ym of months) want[ym] = { journal: await lines(r, m, ym), orders: await orders(r, m, ym) }; assert(want['2026-12'].orders.length > 1000 && want['2026-12'].journal.length > 1000)
    const same = async (when: string) => { for (const ym of months) for (const t of ['journal', 'orders']) { const got = (await load(r, m, t, ym)).rows; assert.equal(got.length, want[ym][t].length, `${when} ${t} ${ym}`); assert.equal(new Set(got).size, new Set(want[ym][t]).size); assert.deepEqual(got, want[ym][t], `${when} ${t} ${ym}`) } }
    await same('before'); await r.shelf(); for (let i = 0; i < 24; i++) await step(r.env, r.w[m].entity, 3, r.now); const half = await left(r, m, '2026-12'); await same('half way'); assert(half > 0); await all(r, m); assert((await left(r, m, '2026-12')) < half); await same('after')
    for (const month of ['2026-13', 'x', '2026-12-01']) assert.notEqual(await refusal(r.view(m, 'finance', 'export', { table: 'orders', month })), 'ACCEPTED', month); assert.notEqual(await refusal(r.view(m, 'finance', 'export', { table: 'orders', month: '2026-12', after: 'here:2026-11-01|a' })), 'ACCEPTED')
  })
  check('R008.4 R014.1', `${m}: records that move while someone downloads the month are still in the file once`, async r => {
    await collected(r, m, [{ sku: r.w[m].sku.S02, qty: 1 }]); await crowd(r, m, 300); await year(r); await closeMonths(r, m); const want = await lines(r, m, '2026-12'); await r.shelf()
    let gone = 0; const run = async () => { const was = await left(r, m, '2026-12'); for (let i = 0; i < 12 && gone === 0; i++) { await step(r.env, r.w[m].entity, 3, r.now); gone = was - await left(r, m, '2026-12') } }
    const got = await load(r, m, 'journal', '2026-12', run); assert(gone > 0, 'nothing moved meanwhile'); assert.equal(got.begun, 2, 'the download was told to begin again'); assert.equal(got.rows.length, want.length, `${want.length - got.rows.length} of ${want.length} lines are missing without a word`); assert.deepEqual(got.rows, want)
  })
}
