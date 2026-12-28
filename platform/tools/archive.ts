// Proof and safe-keeping for the second database that holds old records.
//   node platform/tools/archive.ts proof [orders] [movements]            made-up history: moves it, compares every answer, measures the room it makes
//   node platform/tools/archive.ts export <wrangler config> <out file>   an encrypted file with every pack. The key comes from RONA_RECOVERY_KEY (64 hex characters)
//   node platform/tools/archive.ts check <file>                          opens such a file and checks each pack against its digest
import { createHash, randomBytes } from 'node:crypto'
import { readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { DatabaseSync } from 'node:sqlite'
import { gunzipSync, gzipSync } from 'node:zlib'
import { monthReport } from '../server/commands/finance.ts'
import { step } from '../server/archive.ts'
import { Ctx } from '../server/bus.ts'
import { DAY, Db, Fail, meter } from '../server/core.ts'
import type { Row } from '../server/core.ts'
import { view } from '../server/views.ts'
import type { Rig } from '../tests/rig.ts'
import { cli, misuse, whole } from '../../tools/cli.ts'
import type { Tool } from '../../tools/cli.ts'

const sha = (t: string) => createHash('sha256').update(t).digest('hex'), open = (body: string) => gunzipSync(Buffer.from(body, 'base64')).toString()
const rows = (t: { cols: string[]; rows: any[][] }): Row[] => t.rows.map(r => Object.fromEntries(t.cols.map((c, i) => [c, r[i]])))
/** Closes every month that has entries, with the report the books give for it and a tax file that was accepted. */
export async function closeMonths(t: Rig, m: 'ID' | 'MY' = 'ID') {
  const e = t.w[m].entity, ym = new Date(t.now).toISOString().slice(0, 7)
  for (const { period } of await t.db.all("SELECT DISTINCT period FROM running WHERE entity=? AND kind='journal' AND period<?", e, ym)) { const text = JSON.stringify(await monthReport(t.db, e, period)); await t.db.batch([t.db.q("INSERT OR IGNORE INTO period(entity,ym,state,report,digest,at) VALUES(?,?,'closed',?,?,?)", e, period, text, sha(text), t.now),
    t.db.q("INSERT OR IGNORE INTO doc(id,entity,kind,subject,state,rev,live_rev,data,expires,editor,reviewer,updated) VALUES(?,?,'filing','','acknowledged',1,1,?,NULL,'made up',NULL,?)", `dc_filed_${m}_${period}`, e, JSON.stringify({ template: m === 'ID' ? 'coretax_retail' : 'myinvois_month', month: period }), t.now)]) }
}
/** Steps until nothing is left to move. */
export async function settle(t: Rig, m: 'ID' | 'MY', months: number) {
  let n = 0, packs = 0; for (;;) { const r = await step(t.env, t.w[m].entity, months, t.now); if (r === 'stopped') throw Error('The archive stopped: ' + JSON.stringify(await t.db.one("SELECT kind,error FROM archive_pack WHERE state='failed'"))); if (!r) return { n, packs }; if (r !== 'sealed') { n += r.moved; packs += +(r.moved > 0) } }
}
/** The lots with the longest history. Chosen before anything moves. */
export const busyLots = async (t: Rig) => [t.w.ID.lot.S01, t.w.ID.lot.P01, ...(await t.db.all('SELECT lot FROM movement WHERE entity=? GROUP BY lot ORDER BY count(*) DESC,lot LIMIT 4', t.w.ID.entity)).map(x => x.lot as string)]
/** What people see that rests on old records: stock, books, points, gift value, returns, receipts, recall traces, reports and the audit trail. */
export async function answers(t: Rig, orders: string[], lots: string[]) {
  const e = t.w.ID.entity, out: Record<string, unknown> = {}, table = async (n: string, sql: string) => { out[n] = await t.db.all(sql, e) }
  await table('stock', 'SELECT * FROM stock WHERE entity=? ORDER BY 1,2,3,4'); await table('free', 'SELECT * FROM free_stock WHERE entity=? ORDER BY 2,3'); await table('totals', 'SELECT * FROM running WHERE entity=? ORDER BY 1,2,3,4'); await table('points', 'SELECT customer,sum(delta) n FROM points WHERE entity=? GROUP BY 1 ORDER BY 1'); await table('gift value', 'SELECT g.id,sum(x.amount) n FROM gift_value g JOIN gift_value_entry x ON x.gift=g.id WHERE g.entity=? GROUP BY 1 ORDER BY 1')
  await table('open returns', "SELECT * FROM rma WHERE entity=? AND state IN ('requested','received') ORDER BY id"); out.seals = await t.db.all('SELECT * FROM audit_seal ORDER BY upto'); await table('closed months', 'SELECT ym,report,digest FROM period WHERE entity=? ORDER BY ym')
  const local = { ...t.w.ID.who.manager, grants: [{ role: 'manager' as const, location: t.w.ID.store }] }, see = async (who: any, label: string, name: string, p: Record<string, string> = {}) => { const c = new Ctx(t.env, who, t.now); let r; try { r = await view(c, name, p) } catch (x) { if (!(x instanceof Fail)) throw x; r = x.code } out[[name, label, ...Object.values(p)].join(' ')] = r; return r }
  const who = t.w.ID.who, months = (await t.db.all("SELECT DISTINCT period FROM running WHERE entity=? AND kind='journal' ORDER BY 1", e)).map(x => x.period as string)
  for (const [w, n] of [[who.owner, 'owner'], [local, 'one store']] as const) {
    for (const v of ['console', 'work', 'lots', 'returns', 'reorder', 'membership', 'recalls', 'shifts', 'capacity', 'orders', 'customers']) await see(w, n, v)
    for (const ym of [months[0], months.at(-2) ?? months[0]]) for (const v of ['report', 'report.lines']) await see(w, n, v, { from: ym + '-01', to: ym + '-28' })
    for (const lot of lots) { await see(w, n, 'trace', { lot }); await see(w, n, 'lot', { id: lot }) }
    for (const id of orders) { await see(w, n, 'order', { id }); await see(w, n, 'audit', { object: id }) }
    // The whole trail, page by page.
    let before = 0; for (let i = 0; i < 400; i++) { const r = await see(w, n, 'audit', before ? { before: String(before) } : {}); if (r.items.length < 60) break; before = r.items.at(-1).seq; if (i > 6) before = Math.floor(before * 0.8) }
  }
  for (const ym of months) { await see(who.finance, 'finance', 'books', { ym }); for (const account of ['cash', 'revenue', 'inventory', 'deposits']) await see(who.finance, 'finance', 'ledger', { ym, account }) }
  for (const v of ['tenders', 'settlements']) await see(who.finance, 'finance', v); await see(who.warehouse, 'warehouse', 'sheet', { location: t.w.ID.store })
  return out
}
/** The journal and order downloads of every month, page by page as the browser asks for them. They leave an audit row, so take them first and last. */
export async function downloads(t: Rig) {
  const out: Record<string, string> = {}, who = { ...t.w.ID.who.finance, stepUp: t.now + 60000 }
  for (const { period: month } of await t.db.all("SELECT DISTINCT period FROM running WHERE entity=? AND kind='journal'", t.w.ID.entity)) for (const table of ['orders', 'journal']) { const rows: string[] = []; let after = ''; do { const r = await view(new Ctx(t.env, who, t.now), 'export', { table, month, after }); if (r.away) rows.push('away'); rows.push(...r.rows.map((x: Row) => JSON.stringify(x))); after = r.next ?? '' } while (after); out[`download ${table} ${month}`] = rows.sort().join('\n') }
  return out
}
/** Checks the two databases against each other: each pack against its receipt, the ledger, the stock carried over, and every audit seal from the first row on. */
export async function proven(db: Db, far: Db) {
  const bad: string[] = [], receipts = await db.all("SELECT * FROM archive_pack WHERE state='done' ORDER BY id"), trail: Row[] = await db.all('SELECT * FROM audit'), ledger = new Map<string, number>(), carried = new Map<string, number>(), add = (m: Map<string, number>, k: string, n: number) => m.set(k, (m.get(k) ?? 0) + n)
  for (const x of await db.all('SELECT j.entity,l.account,substr(j.day,1,7) ym,sum(l.amount) n FROM journal_line l JOIN journal j ON j.id=l.journal GROUP BY 1,2,3')) add(ledger, [x.entity, x.account, x.ym].join(), x.n)
  for (const r of receipts) {
    const p = await far.one('SELECT * FROM pack WHERE id=?', r.id); let text = ''; try { text = p ? open(p.body) : '' } catch { /* counted below */ }
    if (!p || p.digest !== r.digest || sha(text) !== r.digest) { bad.push(`pack ${r.id} does not match its receipt`); continue }
    const b = JSON.parse(text), own = rows(b[r.kind]); if (own.length !== r.n) bad.push(`pack ${r.id} holds ${own.length} rows, not ${r.n}`)
    if (r.kind === 'audit') trail.push(...own); if (r.kind === 'journal') { const j = new Map(own.map(x => [x.id, x])); for (const l of rows(b.journal_line)) add(ledger, [r.entity, l.account, j.get(l.journal)!.day.slice(0, 7)].join(), l.amount) }
    if (r.kind === 'movement') for (const m of own) { add(carried, [m.entity, m.lot, m.to_loc, m.to_bucket].join(), m.qty); if (m.from_loc) add(carried, [m.entity, m.lot, m.from_loc, m.from_bucket].join(), -m.qty) }
  }
  const same = (a: Map<string, number>, b: Row[], what: string) => { const c = new Map(b.map(x => [x.k, x.n])); for (const k of new Set([...a.keys(), ...c.keys()])) if ((a.get(k) ?? 0) !== (c.get(k) ?? 0)) { bad.push(what + ' differ'); return } }
  same(ledger, await db.all("SELECT entity||','||key||','||period k,amount n FROM running WHERE kind='ledger'"), 'ledger totals'); same(carried, await db.all("SELECT entity||','||lot||','||location||','||bucket k,qty n FROM movement_carried"), 'carried stock')
  trail.sort((a, b) => a.seq - b.seq); let last = '', from = 0
  for (const s of await db.all('SELECT * FROM audit_seal ORDER BY upto')) { let to = from; while (to < trail.length && trail[to].seq <= s.upto) to++; const h = sha(last + JSON.stringify(trail.slice(from, to).map(({ seq, id, at, entity, person, op, object, reason, revision, detail, correlation }) => ({ seq, id, at, entity, person, op, object, reason, revision, detail, correlation })))); if (h !== s.digest) { bad.push('audit seal ' + s.upto + ' does not match'); break } last = s.digest; from = to }
  return bad
}

/** Bytes in use in both local files, without the pages that removals left free. */
function space(dir: string) {
  const out = { main: 0, far: 0, file: 0 }, files = readdirSync(dir + '/d1', { recursive: true }).map(String).filter(f => f.endsWith('.sqlite') && !f.includes('metadata'))
  for (const f of files) { const d = new DatabaseSync(dir + '/d1/' + f, { readOnly: true }), get = (q: string) => Object.values(d.prepare(q).get() ?? {})[0] as number, has = (n: string) => get(`SELECT count(*) FROM sqlite_master WHERE name='${n}'`) > 0, used = () => (get('PRAGMA page_count') - get('PRAGMA freelist_count')) * get('PRAGMA page_size'); if (has('orders')) { out.main = used(); out.file = get('PRAGMA page_count') * get('PRAGMA page_size') } else if (has('find')) out.far = used(); d.close() }
  return out
}
/** Copied history repeats its ids and packs far too well. This gives every id its own random digits and says how much larger packs become. */
async function grain(far: Db) {
  let was = 0, real = 0
  for (const p of await far.all('SELECT body FROM pack WHERE id%50=0')) { const seen = new Map<string, string>(), text = open(p.body).replace(/\b([a-z]{1,3})_[0-9a-f]{18}(_[0-9]+)*/g, (x, k) => { if (!seen.has(x)) seen.set(x, k + '_' + randomBytes(9).toString('hex')); return seen.get(x)! }).replace(/\b1[678]\d{11}\b/g, x => String(+x + Math.floor(Math.random() * DAY))); was += p.body.length; real += gzipSync(text).toString('base64').length }
  return was ? real / was : 1
}
const mb = (n: number) => (n / 1e6).toFixed(1) + ' MB'

if (import.meta.main) {
  const tool: Tool = {
    about: 'Proof and safe-keeping for the second database that holds old records.',
    examples: ['node platform/tools/archive.ts proof 5000 20000', 'node platform/tools/archive.ts check old.copy'],
    usage: ['node platform/tools/archive.ts proof [orders] [movements]', 'node platform/tools/archive.ts export <wrangler config> <out file>', 'node platform/tools/archive.ts check <file>'], words: [1, 3],
    notes: ['proof makes 50000 orders and 200000 movements without numbers, which takes about 16 minutes.', 'export and check take the key from RONA_RECOVERY_KEY (64 hex characters).']
  }
  const [cmd, a, b] = cli(tool).words, key = process.env.RONA_RECOVERY_KEY ?? '', log = (x: string) => console.log(x)
  if (cmd === 'proof') {
    const { prepare } = await import('./load.ts'), rig = await import('../tests/rig.ts'), orders = whole(tool, 'orders', a, 50000), movements = whole(tool, 'movements', b, 200000), t = await rig.open()
    try {
      const h = await prepare(t), sold = await t.sale('ID', t.w.ID.sku.S01)
      await h.grow(orders); const extra = movements - (await t.db.one('SELECT count(*) n FROM movement'))!.n; await h.move(Math.max(0, Math.ceil(extra / h.per.move))); await t.db.batch([t.db.q('DELETE FROM idem')]); t.now += 400 * DAY; await closeMonths(t)
      const { nextSeal } = await import('../server/archive.ts'); for (let x; (x = await nextSeal(t.db));) await t.db.batch([t.db.q('INSERT INTO audit_seal(upto,digest,at) VALUES(?,?,?)', x.upto, x.digest, t.now)])
      const far = await t.shelf(), full = space(t.dir).main, lots = await busyLots(t), files = await downloads(t), before: Record<string, unknown> = { ...await answers(t, [sold.id], lots), ...files }, was = { ...meter }, start = Date.now(), cpu = process.cpuUsage(), r = await settle(t, 'ID', 12), spent = process.cpuUsage(cpu); const work = { read: meter.read - was.read, written: meter.written - was.written }
      const after: Record<string, unknown> = { ...await answers(t, [sold.id], lots), ...await downloads(t) }, differ = Object.keys(before).filter(k => JSON.stringify(before[k]) !== JSON.stringify(after[k])), bad = await proven(t.db, far), n = (await t.db.one('SELECT count(*) n FROM orders'))!.n
      log(`${n} orders. Moved ${r.n} records in ${r.packs} packs, ${Math.round((Date.now() - start) / 1000)} s; per pack ${Math.round(work.read / r.packs)} rows read, ${Math.round(work.written / r.packs)} written, about ${((spent.user + spent.system) / 1000 / r.packs).toFixed(1)} ms of processor time here (this process only)`)
      log(`${Object.keys(before).length} answers compared, ${differ.length} differ ${differ.slice(0, 5).join('; ')}`); log(bad.length ? bad.join('\n') : 'Every pack, ledger total, carried unit and audit seal matches')
      const now = space(t.dir), each = (x: number) => Math.round(x / n), body = (await far.one('SELECT sum(length(body)) n FROM pack'))!.n, real = body * await grain(far)
      log(`main database: ${mb(full)} in use before, ${mb(now.main)} after, so ${each(full)} and ${each(now.main)} bytes for each order without replay keys. The file keeps its size of ${mb(now.file)} and fills the gap again`)
      log(`second database: ${mb(now.far)} here, about ${mb(now.far - body + real)} or ${each(now.far - body + real)} bytes for each order with ids that do not repeat`); log(`${each(work.written)} rows written and ${each(work.read)} read to move one order`)
      process.exitCode = differ.length || bad.length ? 1 : 0
    } finally { await t.close() }
  } else if (cmd === 'export' && a && b) {
    const { getPlatformProxy } = await import('wrangler'), { sealCopy } = await import('./recovery.ts'), p = await getPlatformProxy<{ ARCHIVE: D1Database }>({ configPath: a }), packs: Row[] = []
    for (let last = 0; ;) { const x = (await p.env.ARCHIVE.prepare('SELECT * FROM pack WHERE id>? ORDER BY id LIMIT 50').bind(last).all()).results as Row[]; if (!x.length) break; packs.push(...x); last = x.at(-1)!.id }
    const file = sealCopy({ format: 1, at: Date.now(), auditSeq: 0, tables: { pack: packs }, totals: {} } as any, key); writeFileSync(b, file, { mode: 0o600 }); await p.dispose(); log(JSON.stringify({ file: b, bytes: file.length, packs: packs.length }))
  } else if (cmd === 'check' && a) {
    const { openCopy } = await import('./recovery.ts'), packs = openCopy(readFileSync(a), key).tables.pack, bad = packs.filter(p => { try { return sha(open(p.body)) !== p.digest } catch { return true } }); log(bad.length ? 'Damaged packs: ' + bad.map(p => p.id).join(', ') : `${packs.length} packs match their digests`); process.exit(bad.length ? 1 : 0)
  } else misuse(tool, `This is not a complete command: ${[cmd, a, b].filter(Boolean).join(' ')}`)
}
