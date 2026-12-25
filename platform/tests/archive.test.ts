// Old records leave the main database only after their copy was read back, and every answer stays the same.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { archive, nextSeal, plan, removal, step } from '../server/archive.ts'
import { Ctx } from '../server/bus.ts'
import { DAY, meter, sha } from '../server/core.ts'
import type { Row } from '../server/core.ts'
import { packet } from '../server/filing.ts'
import { answers, busyLots, closeMonths, downloads, proven, settle } from '../tools/archive.ts'
import { prepare } from '../tools/load.ts'
import { reconcile, restore, schemaFiles, take, later, carry } from '../tools/recovery.ts'
import { blank, open, refuses, statements } from './rig.ts'
import type { Rig } from './rig.ts'

const kinds = ['movement', 'journal', 'audit', 'journal_line'], sizes = async (t: Rig) => Object.fromEntries(await Promise.all(kinds.map(async k => [k, (await t.db.one(`SELECT count(*) n FROM ${k}`))!.n as number])))
/** A year of made-up trade, closed months, and a clock that stands thirteen months later. */
async function aged(orders = 300) {
  const t = await open(); if (orders) { const h = await prepare(t); await h.grow(orders); await h.move(200) } const r = await t.web('ID', [{ sku: t.w.ID.sku.S01, qty: 1 }]); await t.pay('ID', r.o.id, r.q.total); const sold = await t.sale('ID', t.w.ID.sku.S01)
  t.now += 400 * DAY; await closeMonths(t)
  // Everyone signs in again after a year.
  await t.db.batch([t.db.q('UPDATE session SET expires=?', t.now + 30 * DAY)]); for (const m of ['ID', 'MY'] as const) for (const x of Object.values(t.w[m].who)) x.stepUp = t.now + 30 * DAY
  return { t, sold, web: r }
}
const on = (t: Rig, months = 12) => t.dual('ID', 'owner', 'finance', 'archive.on', { months, reason: 'Room for new orders' })

test('R014 nothing moves until an owner and a second person turn the archive on', async () => {
  const { t } = await aged(60)
  try {
    const was = await sizes(t); assert.equal(await archive(t.env, t.now), 0); await refuses(t.do('ID', 'owner', 'archive.on', { months: 12, reason: 'Room' }), 'ARCHIVE_AWAY')
    const dry = await t.view('ID', 'owner', 'archive', { months: '12' }); assert.equal(dry.connected, false); assert.equal(dry.months, null); assert(dry.plan.rows.every((r: Row) => r.n > 0), JSON.stringify(dry.plan)); assert(dry.plan.bytes > 0)
    await t.shelf(); assert.equal(await archive(t.env, t.now), 0, 'connected is not on'); await refuses(t.do('ID', 'finance', 'archive.on', { months: 12, reason: 'Room' }), 'FORBIDDEN'); await refuses(t.do('ID', 'owner', 'archive.on', { months: 2, reason: 'Room' }), 'INPUT')
    const ask = await t.do('ID', 'owner', 'archive.on', { months: 12, reason: 'Room for orders' }); assert(ask.pending); assert.equal(await archive(t.env, t.now), 0, 'asked is not agreed'); for (const k of ['movement', 'journal']) assert.equal((await sizes(t))[k], was[k])
    await t.do('ID', 'finance', 'approval.decide', { id: ask.pending, accept: true, reason: 'Checked' }); assert(await archive(t.env, t.now) > 0)
    // The day's free allowance and a stop chosen by a person both hold it back.
    await t.db.batch([t.db.q('INSERT INTO usage_day(day,rows_written) VALUES(?,50001) ON CONFLICT(day) DO UPDATE SET rows_written=50001', new Date(t.now).toISOString().slice(0, 10))]); assert.equal(await archive(t.env, t.now), 0); await t.db.batch([t.db.q('UPDATE usage_day SET rows_written=0')])
    await t.do('ID', 'owner', 'ops.mode', { mode: 'BLOCK', reason: 'Stop' }); assert.equal(await archive(t.env, t.now), 0); await t.do('ID', 'owner', 'ops.mode', { mode: 'AUTO', reason: 'Go' }); await t.do('ID', 'owner', 'archive.off', { reason: 'Later' }); assert.equal(await archive(t.env, t.now), 0)
  } finally { await t.close() }
})
test('R014 every answer is the same before and after the move', async () => {
  const { t, sold } = await aged()
  try {
    const far = await t.shelf(), dry = await plan(new Ctx(t.env, t.w.ID.who.owner, t.now), 12), was = await sizes(t); for (let x; (x = await nextSeal(t.db));) await t.db.batch([t.db.q('INSERT INTO audit_seal(upto,digest,at) VALUES(?,?,?)', x.upto, x.digest, t.now)])
    const lots = await busyLots(t), files = await downloads(t), before: Record<string, unknown> = { ...await answers(t, [sold.id], lots), ...files }, costs: number[] = []
    for (let r; (r = meter.read, await step(t.env, t.w.ID.entity, 12, t.now));) costs.push(meter.read - r); const now = await sizes(t)
    // Ninety-six packs a day have to fit beside the day's work, however large the tables are.
    assert(Math.max(...costs) < 6000, 'one pack read ' + Math.max(...costs))
    for (const k of kinds) assert(now[k] < was[k] * (k === 'movement' ? 0.7 : 0.5), `${k} ${was[k]} → ${now[k]}`)
    for (const r of dry.rows) { const n = (await t.db.one("SELECT sum(n) n FROM archive_pack WHERE state='done' AND kind=?", r.kind))!.n; assert.equal(n, r.n, 'the dry run counted ' + r.kind) }
    const after: Record<string, unknown> = { ...await answers(t, [sold.id], lots), ...await downloads(t) }; assert.deepEqual(Object.keys(after), Object.keys(before)); for (const k of Object.keys(before)) assert.deepEqual(after[k], before[k], k)
    assert.deepEqual(await proven(t.db, far), []); await t.balanced(); assert.deepEqual(await reconcile(t.env.DB, (await take(t.env.DB, t.now)).totals).then(x => x.filter(y => !/marketplace/.test(y))), [])
    // A lot seen without its archive says so instead of looking complete.
    delete (t.env as any).ARCHIVE; const lot = await t.view('ID', 'owner', 'trace', { lot: t.w.ID.lot.S01 }); assert.equal(lot.away, true)
  } finally { await t.close() }
})
test('R014 work goes on after the move: nothing is booked twice, a release still needs another person, a return and a recall still work', async () => {
  const { t, sold } = await aged(60), w = t.w.ID
  try {
    await t.shelf(); await settle(t, 'ID', 12); const gone = await t.db.one('SELECT ref,day FROM journal_gone LIMIT 1')
    await refuses(t.db.batch([t.db.q("INSERT INTO journal(id,entity,day,ref,memo,at) VALUES('j_x',?,?,?,'again',1)", w.entity, new Date(t.now).toISOString().slice(0, 10), gone!.ref)]), 'DUPLICATE')
    assert((await t.db.all("SELECT 1 FROM movement WHERE reason='receive'")).length > 0)
    const c = new Ctx(t.env, w.who.finance, t.now), doc = await packet(c, { template: 'coretax_retail', month: gone!.day.slice(0, 7) }, { id: '', state: 'draft' }); assert(JSON.stringify(doc).includes('MONTH_ARCHIVED'))
    await t.db.batch([t.db.q("UPDATE lot SET expiry=? WHERE entity=?", t.now + 900 * DAY, w.entity)])
    const o = await t.view('ID', 'manager', 'order', { id: sold.id }), r = await t.do('ID', 'manager', 'rma.open', { order: sold.id, line: o.lines[0].id, qty: 1, reason: 'Allergy', seal: 'sealed' }).catch(e => e); assert(r.id || r.code === 'RETURN_WINDOW', String(r.code))
    const x = await t.do('ID', 'safety', 'recall.open', { lot: w.lot.S01, reason: 'Contaminated' }), items = await t.db.all('SELECT kind,target FROM recall_item WHERE recall=?', x.id); assert(items.some(i => i.target === sold.id), 'the buyer of an archived sale is on the list')
    await t.balanced()
  } finally { await t.close() }
})
test('R014 a copy that differs, is lost or stops half-way removes nothing', async () => {
  const { t } = await aged(60), id = t.w.ID.entity
  try {
    const far = await t.shelf(), was = await sizes(t), raw = t.env.ARCHIVE!, spoil = (f: (sql: string) => string | null) => { t.env.ARCHIVE = new Proxy(raw, { get: (o, k) => k === 'prepare' ? (sql: string) => { const x = f(sql); if (x === null) throw Error('connection lost'); return o.prepare(x) } : typeof (o as any)[k] === 'function' ? (o as any)[k].bind(o) : (o as any)[k] }) }
    // The far side goes away after the receipt was written. The next run finishes the same pack.
    spoil(() => null); await assert.rejects(step(t.env, id, 12, t.now)); assert.deepEqual(await sizes(t), was); const [half] = await t.db.all("SELECT id,state,n FROM archive_pack"); assert.equal(half.state, 'writing')
    // One quantity changes on the way.
    spoil(sql => sql.replace('SELECT digest,body,', "SELECT digest,substr(body,1,length(body)-40)||'AAAA' body,")); assert.equal(await step(t.env, id, 12, t.now), 'stopped'); assert.deepEqual(await sizes(t), was)
    t.env.ARCHIVE = raw; assert.equal(await step(t.env, id, 12, t.now), 'stopped', 'it waits for a person'); const s = await t.view('ID', 'owner', 'archive'); assert.equal(s.stopped.error, 'NOT_THE_SAME')
    await on(t); assert(typeof await step(t.env, id, 12, t.now) === 'object'); const kept = (await t.db.one("SELECT count(*) n FROM archive_pack WHERE state='done'"))!.n; assert.equal(kept, 1); assert.equal((await far.one('SELECT count(*) n FROM pack'))!.n, 1); assert.deepEqual(await proven(t.db, far), [])
    // A pack damaged later is refused, not shown.
    const pack = (await far.one('SELECT id,kind FROM pack'))!; await far.batch([far.q("UPDATE pack SET body=(SELECT body FROM pack)||'' ,digest='0' WHERE id=?", pack.id)]); assert.match((await proven(t.db, far))[0], /does not match its receipt/)
  } finally { await t.close() }
})
test('R014 rows cannot be removed outside a compared pack, and a changed row stops the removal', async () => {
  const { t } = await aged(60), w = t.w.ID
  try {
    for (const k of kinds) await refuses(t.db.batch([t.db.q(`DELETE FROM ${k}`)]), 'APPEND_ONLY')
    // An open pack covers its own range only.
    await refuses(t.db.batch([t.db.q("INSERT INTO archive_pack(id,entity,kind,lo,hi,n,digest,state,ids,at) VALUES(1,?,'movement','1','1',1,'d','open','[1]',1)", w.entity), t.db.q('DELETE FROM movement WHERE seq=(SELECT max(seq) FROM movement)')]), 'APPEND_ONLY')
    // A return opened between the copy and the removal keeps its movement here.
    const m = (await t.db.one("SELECT seq,ref FROM movement WHERE entity=? AND reason='fulfil' LIMIT 1", w.entity))!; await t.db.batch([t.db.q("INSERT INTO archive_pack(id,entity,kind,lo,hi,n,digest,state,ids,at) VALUES(1,?,'movement',?,?,1,'d','writing',?,1)", w.entity, String(m.seq), String(m.seq), JSON.stringify([m.seq]))])
    const l = (await t.db.one('SELECT id,order_id FROM order_line WHERE fulfilled>0 LIMIT 1'))!, p = { id: 1, entity: w.entity, kind: 'movement', n: 1, digest: 'd', hi: String(m.seq) }; await t.db.batch([t.db.q("INSERT INTO rma(id,entity,order_id,line,qty,reason,seal,state,value,due,at) VALUES(?,?,?,?,1,'x','sealed','requested',1,1,1)", m.ref, w.entity, l.order_id, l.id)])
    await refuses(t.db.batch(removal(t.db, p, t.now)), 'ARCHIVE_CHANGED'); assert.equal((await t.db.all('SELECT * FROM movement_carried')).length, 0)
  } finally { await t.close() }
})
test('R014 an open month and everything after it stay, and both markets keep apart', async () => {
  const { t } = await aged(300), id = t.w.ID.entity
  try {
    const far = await t.shelf(), ym = (await t.db.one("SELECT period FROM running WHERE entity=? AND kind='journal' ORDER BY period LIMIT 1 OFFSET 1", id))!.period; await t.db.batch([t.db.q('DELETE FROM period WHERE entity=? AND ym=?', id, ym)])
    const dry = await plan(new Ctx(t.env, t.w.ID.who.owner, t.now), 12); assert.equal(dry.open_month, ym); assert.equal(dry.before, ym); const my = await t.db.one('SELECT count(*) n FROM movement WHERE entity=?', t.w.MY.entity), young = await t.db.one('SELECT count(*) n FROM journal WHERE entity=? AND day>=?', id, ym + '-01')
    await settle(t, 'ID', 12); assert.deepEqual(await t.db.one('SELECT count(*) n FROM movement WHERE entity=?', t.w.MY.entity), my); assert.deepEqual(await t.db.one('SELECT count(*) n FROM journal WHERE entity=? AND day>=?', id, ym + '-01'), young)
    assert((await far.all('SELECT DISTINCT entity FROM pack')).every(x => x.entity === id)); assert.equal((await t.view('MY', 'owner', 'archive')).moved.packs, 0)
  } finally { await t.close() }
})
test('R014 a recovery copy from before the move is whole again, and an old pack of a lost database is not shown', async () => {
  const { t } = await aged(0), lot = t.w.ID.lot.S01
  try {
    const far = await t.shelf(), copy = await take(t.env.DB, t.now); await settle(t, 'ID', 12); const after = await take(t.env.DB, t.now), more = await later(t.env.DB, copy); assert(!more.append.some(([n]) => /^archive_|carried|gone/.test(n)))
    for (const source of [copy, after]) { const b = await blank(); try { await restore(b.env.DB, source, schemaFiles().flatMap(statements)); assert.deepEqual(await reconcile(b.env.DB, source.totals), []); if (source === copy) { await carry(b.env.DB, more); const x = { ...b.env, ARCHIVE: t.env.ARCHIVE }, { view } = await import('../server/views.ts'), seen = await view(new Ctx(x, t.w.ID.who.owner, t.now), 'trace', { lot }), n = seen.movements.map((m: Row) => m.seq); assert.equal(new Set(n).size, n.length) } } finally { await b.close() } }
    assert((await far.one('SELECT count(*) n FROM pack'))!.n > 0); assert.equal((await sha('a')).length, 64)
  } finally { await t.close() }
})
test('R014 a month stays until its tax file is accepted, and the dry run names it', async () => {
  const { t } = await aged(60)
  try {
    await t.shelf(); const months = (await t.db.all("SELECT period FROM running WHERE entity=? AND kind='journal' ORDER BY period", t.w.ID.entity)).map(x => x.period as string), first = months[0], at = async () => (await t.view('ID', 'owner', 'archive', { months: '3' })).plan, file = (state: string) => t.db.batch([t.db.q("UPDATE doc SET state=? WHERE id=?", state, 'dc_filed_ID_' + first)])
    assert.equal((await at()).open_month, null)
    for (const state of ['draft', 'pending', 'rejected']) { await file(state); const p = await at(); assert.deepEqual([p.open_month, p.why, p.before], [first, 'file', first], state); assert.equal(p.rows.find((r: Row) => r.kind === 'journal').n, 0); assert.equal((await settle(t, 'ID', 3)).n, 0) }
    // A correction that was accepted takes the place of the file that was refused.
    await t.db.batch([t.db.q("INSERT INTO doc(id,entity,kind,subject,state,rev,live_rev,data,expires,editor,reviewer,updated) VALUES('dc_fix',?,'filing','','acknowledged',1,1,?,NULL,'made up',NULL,1)", t.w.ID.entity, JSON.stringify({ template: 'coretax_retail', month: first, corrects: 'dc_filed_ID_' + first }))]); assert.equal((await at()).open_month, null)
    await t.db.batch([t.db.q("UPDATE period SET state='open' WHERE entity=? AND ym=?", t.w.ID.entity, first)]).catch(() => t.db.batch([t.db.q('DELETE FROM period WHERE entity=? AND ym=?', t.w.ID.entity, first)])); assert.deepEqual([(await at()).open_month, (await at()).why], [first, 'close'])
  } finally { await t.close() }
})
