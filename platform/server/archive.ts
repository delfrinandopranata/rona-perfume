// Old stock movements, bookkeeping entries and audit rows leave for a second free database, one pack at a time.
// A pack is written, read back and compared with the rows still here. Only then does one batch remove them. A missed or broken run leaves everything in place.
import { Db, Fail, int, need, s, sha } from './core.ts'
import type { Env, Row, Stmt } from './core.ts'
import { define } from './bus.ts'
import type { Ctx } from './bus.ts'
import { limits } from './usage.ts'
import { filesOf } from './commands/shared.ts'

export type Kind = 'movement' | 'journal' | 'audit'
export const kindsMoved: Kind[] = ['movement', 'journal', 'audit']
/** Rows looked at in one step, small enough for the processor time of a free request. An entry brings about four lines, so fewer go at a time. */
const STEP = { movement: 120, journal: 50, audit: 100 }
/** Main database space one row takes with its lines and indexes, measured with platform/tools/load.ts. For the dry run only. */
const BYTES = { movement: 328, journal: 511, audit: 411 }
/** What stays however old it is, because a later step still asks for it. */
const stays = {
  // Who received a lot (that person may not release it), what of it never came (its order is compared with the bill), refills (a recall contacts those customers), and everything about a return.
  movement: "x.reason IN ('receive','refill') OR x.ref LIKE 'miscount:%' OR EXISTS(SELECT 1 FROM rma r WHERE r.id=x.ref)",
  // Payout restatements and trade sales are read by name, corrections by the month they correct, sampling by date.
  journal: "x.original_ym IS NOT NULL OR x.ref LIKE 'statement:%' OR x.ref LIKE 'explain:%' OR x.ref LIKE 'trade:%' OR x.ref LIKE 'tradeback:%' OR EXISTS(SELECT 1 FROM journal_line l WHERE l.journal=x.id AND l.account='sampling')",
  audit: 'EXISTS(SELECT 1 FROM onboarding_row o WHERE o.batch=x.object)'
}
const month = (at: number, back: number) => { const d = new Date(at); return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() - back, 1)).toISOString().slice(0, 7) }
/** The first moment of a month in the eastern-most zone, so no store's month is cut early. */
const starts = (ym: string) => Date.parse(ym + '-01T00:00:00+09:00')
const zip = async (t: string) => { const b = new Uint8Array(await new Response(new Blob([t]).stream().pipeThrough(new CompressionStream('gzip'))).arrayBuffer()); let o = ''; for (let i = 0; i < b.length; i += 8192) o += String.fromCharCode(...b.subarray(i, i + 8192)); return btoa(o) }
const unzip = (t: string) => new Response(new Blob([Uint8Array.from(atob(t), x => x.charCodeAt(0))]).stream().pipeThrough(new DecompressionStream('gzip'))).text()
/** A short number for a name (FNV-1a). It only narrows the search. */
export const hash = (t: string) => { let h = 0x811c9dc5; for (let i = 0; i < t.length; i++) h = Math.imul(h ^ t.charCodeAt(i), 0x01000193); return h >>> 0 }

interface Table { cols: string[]; rows: any[][] }
type Body = Record<string, Table>
const table = (rows: Row[]): Table => { const cols = Object.keys(rows[0] ?? {}); return { cols, rows: rows.map(r => cols.map(c => r[c])) } }
const rowsOf = (t: Table | undefined): Row[] => (t?.rows ?? []).map(r => Object.fromEntries(t!.cols.map((c, i) => [c, r[i]])))
/** Every column of the chosen rows, also columns added later. */
async function load(db: Db, kind: Kind, ids: string): Promise<Body> {
  if (kind !== 'journal') return { [kind]: table(await db.all(`SELECT * FROM ${kind} WHERE seq IN (SELECT value FROM json_each(?)) ORDER BY seq`, ids)) }
  return { journal: table(await db.all('SELECT * FROM journal WHERE id IN (SELECT value FROM json_each(?)) ORDER BY day,id', ids)), journal_line: table(await db.all('SELECT * FROM journal_line WHERE journal IN (SELECT value FROM json_each(?)) ORDER BY journal,n', ids)) }
}
/** The names a pack can be found by. */
function names(kind: Kind, b: Body): string[] {
  const rows = rowsOf(b[kind])
  if (kind === 'movement') return rows.map(r => r.lot)
  if (kind === 'audit') return ['', ...rows.flatMap(r => [r.object, r.correlation].filter(Boolean))]
  const ym = new Map(rows.map(r => [r.id, r.day.slice(0, 7)])); return [...ym.values(), ...rowsOf(b.journal_line).map(l => ym.get(l.journal) + ' ' + l.account)]
}
/** Months before this one may leave: old enough, closed, and with a tax file the office accepted. The file is made from the entries, so they stay until then. `open` names the month that stops it. */
export async function until(db: Db, entity: string, months: number, now: number) {
  const old = month(now + 7 * 3600000, months), [past, files] = await Promise.all([db.all("SELECT r.period ym,EXISTS(SELECT 1 FROM period p WHERE p.entity=r.entity AND p.ym=r.period AND p.state='closed') closed FROM running r WHERE r.entity=? AND r.kind='journal' AND r.period<? ORDER BY r.period", entity, old), filesOf(db, entity)])
  const stop = past.find(m => !m.closed || files.get(m.ym)?.state !== 'acknowledged')
  return { old, open: (stop?.ym ?? null) as string | null, why: stop ? stop.closed ? 'file' as const : 'close' as const : null, ym: (stop?.ym ?? old) as string }
}
export const markOf = async (db: Db, entity: string, kind: Kind) => (await db.one('SELECT upto FROM archive_mark WHERE entity=? AND kind=?', entity, kind))?.upto as string | undefined
/** Seals the next stretch of the audit trail. Each seal covers the one before it. */
export async function nextSeal(db: Db) {
  const last = await db.one('SELECT * FROM audit_seal ORDER BY upto DESC LIMIT 1'), rows = await db.all('SELECT seq,id,at,entity,person,op,object,reason,revision,detail,correlation FROM audit WHERE seq>? ORDER BY seq LIMIT 500', last?.upto ?? 0)
  return rows.length ? { upto: rows.at(-1)!.seq as number, digest: await sha((last?.digest ?? '') + JSON.stringify(rows)) } : null
}
/** The next rows in order. It stops at the first one that is too young, not closed or not sealed. */
async function next(db: Db, entity: string, kind: Kind, ym: string, now: number): Promise<{ ids: (string | number)[]; mark: string } | 'sealed' | null> {
  const from = await markOf(db, entity, kind)
  if (kind === 'journal') {
    const [d, i] = (from ?? '|').split('|'), rows = await db.all(`SELECT x.id,x.day,(${stays.journal}) stays FROM journal x INDEXED BY journal_day WHERE x.entity=?1 AND x.day>=?2 AND x.day<?4 AND (x.day>?2 OR x.id>?3) ORDER BY x.day,x.id LIMIT ${STEP.journal}`, entity, d, i, ym + '-01')
    return rows.length ? { ids: rows.filter(r => !r.stays).map(r => r.id), mark: rows.at(-1)!.day + '|' + rows.at(-1)!.id } : null
  }
  const end = starts(ym), sealed = kind === 'audit' ? (await db.one('SELECT max(upto) n FROM audit_seal'))!.n ?? 0 : Infinity
  // Both sellers share one numbering, so rows of the other one count as looked at. One that is too young stops the step either way.
  const rows = await db.all(`SELECT x.seq,x.at,x.entity,CASE WHEN x.entity=?1 THEN (${stays[kind]}) END stays FROM ${kind} x WHERE x.seq>?2 ORDER BY x.seq LIMIT ${STEP[kind]}`, entity, +(from ?? 0)), young = rows.findIndex(r => r.at >= end), old = young < 0 ? rows : rows.slice(0, young)
  if (kind === 'audit' && old.length && old[0].seq > sealed) { const x = await nextSeal(db); if (x) await db.batch([db.q('INSERT INTO audit_seal(upto,digest,at) VALUES(?,?,?)', x.upto, x.digest, now)]); return 'sealed' }
  const ready = old.filter(r => r.seq <= sealed)
  return ready.length ? { ids: ready.filter(r => r.stays === 0).map(r => r.seq), mark: String(ready.at(-1)!.seq) } : null
}
const keep = (db: Db, entity: string, kind: Kind, mark: string, n: number, now: number) => db.q('INSERT INTO archive_mark(entity,kind,upto,n,at) VALUES(?,?,?,?,?) ON CONFLICT(entity,kind) DO UPDATE SET upto=excluded.upto,n=n+excluded.n,at=excluded.at', entity, kind, mark, n, now)
/** The one place that removes rows. Everything in it happens together or not at all. */
export function removal(db: Db, p: Row, now: number): Stmt[] {
  const ids = '(SELECT value FROM json_each((SELECT ids FROM archive_pack WHERE id=?1)))', gone = { movement: ['movement', 'seq'], journal: ['journal', 'id'], audit: ['audit', 'seq'] }[p.kind as Kind]
  return [db.guard('ARCHIVE_CHANGED', "EXISTS(SELECT 1 FROM archive_pack WHERE id=? AND state='writing' AND digest=?)", p.id, p.digest),
    db.guard('ARCHIVE_CHANGED', `(SELECT count(*) FROM archive_pack k CROSS JOIN json_each(k.ids) v CROSS JOIN ${gone[0]} x ON x.${gone[1]}=v.value WHERE k.id=? AND x.entity=? AND NOT (${stays[p.kind as Kind]}))=?`, p.id, p.entity, p.n),
    db.q("UPDATE archive_pack SET state='open' WHERE id=?", p.id),
    ...(p.kind === 'movement' ? [db.q(`INSERT INTO movement_carried(entity,lot,location,bucket,qty) SELECT entity,lot,loc,bucket,sum(q) FROM (SELECT entity,lot,to_loc loc,to_bucket bucket,qty q FROM movement WHERE seq IN ${ids} UNION ALL SELECT entity,lot,from_loc,from_bucket,-qty FROM movement WHERE seq IN ${ids} AND from_loc IS NOT NULL) WHERE 1=1 GROUP BY 1,2,3,4 ON CONFLICT(entity,lot,location,bucket) DO UPDATE SET qty=qty+excluded.qty`, p.id)] : []),
    ...(p.kind === 'journal' ? [db.q(`INSERT INTO journal_gone(entity,ref,day,pack) SELECT entity,ref,day,?1 FROM journal WHERE id IN ${ids}`, p.id), db.q(`DELETE FROM journal_line WHERE journal IN ${ids}`, p.id)] : []),
    db.q(`DELETE FROM ${gone[0]} WHERE ${gone[1]} IN ${ids}`, p.id),
    keep(db, p.entity, p.kind, p.hi, p.n, now), db.q("UPDATE archive_pack SET state='done',ids=NULL,at=? WHERE id=?", now, p.id)]
}
/** Moves at most one pack of one seller. Says what it did, or null when nothing is ready. */
export async function step(env: Env, entity: string, months: number, now: number): Promise<{ kind: Kind; moved: number } | 'sealed' | 'stopped' | null> {
  if (!env.ARCHIVE) return null
  const db = new Db(env.DB), far = new Db(env.ARCHIVE, true); let p = await db.one("SELECT * FROM archive_pack WHERE entity=? AND state<>'done'", entity), text = '', body: Body = {}
  if (p?.state === 'failed') return 'stopped'
  if (!p) {
    const { ym } = await until(db, entity, months, now), turn = new Map((await db.all('SELECT kind,at FROM archive_mark WHERE entity=?', entity)).map(m => [m.kind, m.at]))
    for (const kind of [...kindsMoved].sort((a, b) => (turn.get(a) ?? 0) - (turn.get(b) ?? 0))) {
      const x = await next(db, entity, kind, ym, now); if (x === 'sealed') return x; if (!x) continue
      if (!x.ids.length) { await db.batch([keep(db, entity, kind, x.mark, 0, now)]); return { kind, moved: 0 } }
      const ids = JSON.stringify(x.ids); body = await load(db, kind, ids); text = JSON.stringify(body)
      // The receipt comes first, so a run that dies half-way is picked up where it stopped.
      const lo = kind === 'journal' ? `${body.journal.rows[0][body.journal.cols.indexOf('day')]}|${body.journal.rows[0][body.journal.cols.indexOf('id')]}` : String(x.ids[0])
      p = { entity, kind, lo, hi: x.mark, n: x.ids.length, digest: await sha(text), ids }
      await db.batch([db.q("INSERT INTO archive_pack(entity,kind,lo,hi,n,digest,state,ids,at) VALUES(?,?,?,?,?,?,'writing',?,?)", entity, kind, lo, x.mark, p.n, p.digest, ids, now)])
      p.id = (await db.one("SELECT id FROM archive_pack WHERE entity=? AND state='writing'", entity))!.id; break
    }
    if (!p) return null
  } else { body = await load(db, p.kind, p.ids); text = JSON.stringify(body) }
  const fail = async (error: string) => { await db.batch([db.q("UPDATE archive_pack SET state='failed',error=? WHERE id=?", error, p!.id)]); return 'stopped' as const }
  if (await sha(text) !== p.digest) return fail('CHANGED')
  const at = rowsOf(body[p.kind]), day = (r: Row) => r.day ?? new Date(r.at).toISOString().slice(0, 10), zipped = await zip(text), keys = [...new Set(names(p.kind, body).map(k => hash(entity + '\n' + k)))]
  // A pack with this number can only be a leftover: the main database still holds its rows.
  await far.batch([far.q('DELETE FROM find WHERE pack=?', p.id), far.q('DELETE FROM pack WHERE id=?', p.id),
    far.q('INSERT INTO pack(id,entity,kind,lo,hi,first,last,n,digest,body,at) VALUES(?,?,?,?,?,?,?,?,?,?,?)', p.id, entity, p.kind, at[0].seq ?? null, at.at(-1)!.seq ?? null, day(at[0]), day(at.at(-1)!), p.n, p.digest, zipped, now),
    far.q('INSERT INTO find(kind,h,pack) SELECT ?1,value,?2 FROM json_each(?3)', p.kind, p.id, JSON.stringify(keys))])
  const back = await far.one('SELECT digest,body,(SELECT count(*) FROM find WHERE pack=p.id) keys FROM pack p WHERE id=?', p.id), read = back ? await unzip(back.body).catch(() => '') : ''
  if (read !== text || back!.digest !== p.digest || await sha(read) !== p.digest || back!.keys !== keys.length) return fail('NOT_THE_SAME')
  await db.batch([db.q('UPDATE archive_pack SET bytes=? WHERE id=?', zipped.length, p.id), ...removal(db, p, now)])
  return { kind: p.kind, moved: p.n }
}
/** One pack in each run, from the seller that waited longest, while less than half of the day's free allowance is used. */
export async function archive(env: Env, now: number) {
  if (!env.ARCHIVE) return 0
  const db = new Db(env.DB), on = await db.all("SELECT entity,value FROM setting s WHERE key='archive' AND NOT EXISTS(SELECT 1 FROM setting m WHERE m.key='mode' AND m.value<>'AUTO' AND m.entity IN ('*',s.entity)) ORDER BY COALESCE((SELECT max(at) FROM archive_mark a WHERE a.entity=s.entity),0),entity"); if (!on.length) return 0
  const u = await db.one('SELECT * FROM usage_day WHERE day=?', new Date(now).toISOString().slice(0, 10)); if ((['requests', 'rows_read', 'rows_written'] as const).some(k => (u?.[k] ?? 0) > limits[k] / 2)) return 0
  for (const x of on) { const r = await step(env, x.entity, +x.value, now); if (r && r !== 'stopped') return r === 'sealed' ? 0 : r.moved }
  return 0
}

/** Reads archived rows by name, only from packs that the main database wrote off. `enough` ends the search early. */
async function* packs(c: Ctx, kind: Kind, key: string, o: { newest?: boolean; below?: number; after?: number; seen?: (id: number) => void } = {}): AsyncGenerator<Body> {
  need(c.env.ARCHIVE, 'ARCHIVE_AWAY', 503); const far = new Db(c.env.ARCHIVE, true); let last = o.newest ? Number.MAX_SAFE_INTEGER : o.after ?? 0
  for (;;) {
    const rows = await far.all(`SELECT p.id,p.digest,p.body FROM find f CROSS JOIN pack p ON p.id=f.pack WHERE f.kind=? AND f.h=? AND f.pack${o.newest ? '<' : '>'}? AND p.entity=? AND (? IS NULL OR p.lo<?) ORDER BY f.pack ${o.newest ? 'DESC' : ''} LIMIT 4`, kind, hash(c.entity + '\n' + key), last, c.entity, o.below ?? null, o.below ?? null)
    const real = new Map((rows.length ? await c.db.all("SELECT id,digest FROM archive_pack WHERE state='done' AND entity=? AND id IN (SELECT value FROM json_each(?))", c.entity, JSON.stringify(rows.map(r => r.id))) : []).map(r => [r.id, r.digest]))
    for (const r of rows) { if (real.get(r.id) !== r.digest) continue; const text = await unzip(r.body); if (await sha(text) !== r.digest) throw new Fail('ARCHIVE_DAMAGED', 500); o.seen?.(r.id); yield JSON.parse(text) }
    if (rows.length < 4) return; last = rows.at(-1)!.id
  }
}
/** SQL that turns archived rows (one JSON parameter) back into a table with the same columns. */
export const asTable = (kind: Kind, param = '?') => `(SELECT ${{ movement: ['seq', 'entity', 'lot', 'qty', 'from_loc', 'from_bucket', 'to_loc', 'to_bucket', 'reason', 'ref', 'person', 'at'], audit: ['seq', 'at', 'entity', 'person', 'op', 'object', 'reason', 'revision', 'detail', 'correlation'], journal: [] }[kind].map(k => `json_extract(value,'$.${k}') ${k}`).join(',')} FROM json_each(${param}))`
/**
 * The newest rows of a lot, or of the audit trail, from both databases. `here` holds what the main database found, newest first.
 * `shape` runs the page's own query over the archived rows, so names and store limits work the same.
 */
export async function withPast(c: Ctx, kind: 'movement' | 'audit', key: string, here: Row[], want: number, keep: (r: Row) => boolean, shape: (json: string) => Promise<Row[]>, below?: number): Promise<{ rows: Row[]; away?: true }> {
  const mark = +(await markOf(c.db, c.entity, kind) ?? 0); if (!mark || (here.length >= want && here.at(-1)!.seq > mark)) return { rows: here }
  if (!c.env.ARCHIVE) return { rows: here, away: true }
  const old: Row[] = []; for await (const b of packs(c, kind, key, { newest: true, below })) { const r = rowsOf(b[kind]).filter(keep); if (r.length) old.push(...await shape(JSON.stringify(r))); if (old.length >= want) break }
  return { rows: [...here, ...old].sort((a, b) => b.seq - a.seq).slice(0, want) }
}
/** Entries of an archived month with their lines. `edge` is the day after which (or before which) nothing more can come. */
export async function pastEntries(c: Ctx, ym: string, account: string | null, want: number, newest: boolean): Promise<{ rows: Row[]; away?: true }> {
  const mark = await markOf(c.db, c.entity, 'journal'); if (!mark || mark.slice(0, 7) < ym) return { rows: [] }
  if (!c.env.ARCHIVE) return { rows: [], away: true }
  const out: Row[] = []
  for await (const b of packs(c, 'journal', account ? ym + ' ' + account : ym, { newest })) {
    const lines = new Map<string, Row[]>(); for (const l of rowsOf(b.journal_line)) lines.set(l.journal, [...lines.get(l.journal) ?? [], l])
    const rows = rowsOf(b.journal), found = rows.map(r => ({ ...r, lines: lines.get(r.id) ?? [] }) as Row).filter(r => r.day.startsWith(ym) && (!account || r.lines.some((l: Row) => l.account === account))); out.push(...found)
    // The day at the edge may go on in the next pack, so only whole days count.
    const edge = newest ? rows[0].day : rows.at(-1)!.day; if (out.filter(r => newest ? r.day > edge : r.day < edge).length >= want) break
  }
  return { rows: out }
}
/** A few packs of a month's entries, one line per row, for a download that asks again with `next` until it is empty. */
export async function pastLines(c: Ctx, ym: string, after: number): Promise<{ rows: Row[]; next: number | null; away?: true }> {
  const mark = await markOf(c.db, c.entity, 'journal'); if (!mark || mark.slice(0, 7) < ym) return { rows: [], next: null }
  if (!c.env.ARCHIVE) return { rows: [], next: null, away: true }
  const rows: Row[] = []; let n = 0, id = after
  for await (const b of packs(c, 'journal', ym, { after, seen: x => { id = x } })) { const j = new Map(rowsOf(b.journal).filter(r => r.day.startsWith(ym)).map(r => [r.id, r])); for (const l of rowsOf(b.journal_line)) { const r = j.get(l.journal); if (r) rows.push({ day: r.day, ref: r.ref, memo: r.memo, account: l.account, amount: l.amount, currency: l.currency }) } if (++n === 4) return { rows, next: id } }
  return { rows, next: null }
}
/** Whether bookkeeping entries of a month have left. */
export const monthGone = async (c: Ctx, ym: string) => ((await markOf(c.db, c.entity, 'journal')) ?? '').slice(0, 7) >= ym

/** The dry run. It counts what would leave and says why the rest stays. It changes nothing. */
export async function plan(c: Ctx, months: number) {
  const { old, open, why, ym } = await until(c.db, c.entity, months, c.now), end = starts(ym), [mark, jmark, amark] = await Promise.all(kindsMoved.map(k => markOf(c.db, c.entity, k))), [jd, ji] = (jmark ?? '|').split('|')
  const [m, j, a, unsealed] = await Promise.all([
    c.db.one(`SELECT COALESCE(sum(NOT (${stays.movement})),0) n,COALESCE(sum(${stays.movement}),0) stays FROM movement x WHERE x.seq>? AND x.entity=? AND x.at<?`, +(mark ?? 0), c.entity, end),
    c.db.one(`SELECT COALESCE(sum(NOT (${stays.journal})),0) n,COALESCE(sum(${stays.journal}),0) stays FROM journal x WHERE x.entity=?1 AND x.day>=?2 AND x.day<?4 AND (x.day>?2 OR x.id>?3)`, c.entity, jd, ji, ym + '-01'),
    c.db.one(`SELECT COALESCE(sum(NOT (${stays.audit})),0) n,COALESCE(sum(${stays.audit}),0) stays FROM audit x WHERE x.seq>? AND x.entity=? AND x.at<?`, +(amark ?? 0), c.entity, end),
    c.db.one('SELECT count(*) n FROM audit WHERE entity=? AND at<? AND seq>COALESCE((SELECT max(upto) FROM audit_seal),0)', c.entity, end)])
  const rows = ([['movement', m], ['journal', j], ['audit', a]] as [Kind, Row][]).map(([kind, r]) => ({ kind, n: r.n, stays: r.stays, bytes: r.n * BYTES[kind] }))
  return { months, wanted: old, before: ym, open_month: open, why, rows, bytes: rows.reduce((t, r) => t + r.bytes, 0), unsealed: unsealed!.n }
}
export async function status(c: Ctx) {
  const [set, marks, busy, sums] = await Promise.all([c.db.one("SELECT value FROM setting WHERE entity=? AND key='archive'", c.entity), c.db.all('SELECT kind,upto,n,at FROM archive_mark WHERE entity=? ORDER BY kind', c.entity), c.db.one("SELECT id,kind,state,error,at FROM archive_pack WHERE entity=? AND state<>'done'", c.entity), c.db.one("SELECT count(*) packs,COALESCE(sum(n),0) n,COALESCE(sum(bytes),0) bytes,max(at) at FROM archive_pack WHERE entity=? AND state='done'", c.entity)])
  return { connected: !!c.env.ARCHIVE, months: set ? +set.value : null, marks: marks.map(m => ({ kind: m.kind, n: m.n, at: m.at })), stopped: busy?.state === 'failed' ? busy : null, moved: sums }
}
define({
  'archive.on': {
    roles: ['owner'], wide: true, step: true, input: { months: int(3, 120), reason: s(300) },
    // Moving is one-way, so a second person agrees.
    dual: async c => { need(c.env.ARCHIVE, 'ARCHIVE_AWAY', 503); return ['finance', 'owner', 'admin'] },
    async run(c, i) {
      need(c.env.ARCHIVE, 'ARCHIVE_AWAY', 503); c.object = 'archive'; c.add("INSERT INTO setting(entity,key,value) VALUES(?,'archive',?) ON CONFLICT(entity,key) DO UPDATE SET value=excluded.value", c.entity, String(i.months))
      // After a stop the rows are all still here. Turning it on again starts that pack afresh.
      c.add("DELETE FROM archive_pack WHERE entity=? AND state='failed'", c.entity); return { months: i.months }
    }
  },
  'archive.off': { roles: ['owner', 'admin'], wide: true, input: { reason: s(300) }, async run(c) { c.object = 'archive'; c.add("DELETE FROM setting WHERE entity=? AND key='archive'", c.entity) } }
})
