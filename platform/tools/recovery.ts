// Portable recovery copies: export, seal, restore into an empty isolated database with every send off, carry later refunds and erasures over, then reconcile.
//   node platform/tools/recovery.ts export <wrangler config> <out file>     reads the bound database
//   node platform/tools/recovery.ts check <file>                            restores into a throwaway local database and reconciles
// The key comes from RONA_RECOVERY_KEY (64 hex characters). Keep it outside the Cloudflare account that holds the data.
import { readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto'
import { cli, misuse } from '../../tools/cli.ts'
import type { Tool } from '../../tools/cli.ts'

type Rows = Record<string, any>[]
export interface Copy { format: 1; at: number; auditSeq: number; tables: Record<string, Rows>; totals: Totals }
export interface Totals { journal: Rows; stock: Rows; consent: Rows; customers: number; orders: number }
const all = async (db: D1Database, sql: string, ...a: any[]) => (await db.prepare(sql).bind(...a).all()).results as Rows
/** Sign-in material never leaves with a recovery copy. Staff enrol again after a restore. */
const skip = ['session', 'invite', 'throttle', 'oauth_state', 'idem', 'usage_day', 'quote', 'basket', 'shop_page', 'push_key', 'push_device']
const secretColumns: Record<string, string[]> = { staff: ['totp', 'key_hash', 'recovery_hash'], connection: ['token_enc', 'refresh_enc'] }

export async function totals(db: D1Database): Promise<Totals> {
  return {
    journal: await all(db, 'SELECT j.entity,l.account,sum(l.amount) amount FROM journal_line l JOIN journal j ON j.id=l.journal GROUP BY 1,2 ORDER BY 1,2'),
    stock: await all(db, 'SELECT entity,location,lot,bucket,qty FROM stock WHERE qty<>0 ORDER BY 1,2,3,4'),
    consent: await all(db, "SELECT q.customer,q.purpose,q.channel,q.state FROM consent q WHERE seq=(SELECT max(seq) FROM consent p WHERE p.customer=q.customer AND p.purpose=q.purpose AND p.channel=q.channel) ORDER BY 1,2,3"),
    customers: (await all(db, "SELECT count(*) n FROM customer WHERE state='active'"))[0].n, orders: (await all(db, 'SELECT count(*) n FROM orders'))[0].n
  }
}
const columns = async (db: D1Database, t: string) => (await all(db, 'SELECT name FROM pragma_table_xinfo(?) WHERE hidden=0', t)).map(c => c.name as string)
export async function take(db: D1Database, at: number): Promise<Copy> {
  const tables: Record<string, Rows> = {}, auditSeq = (await all(db, 'SELECT COALESCE(max(seq),0) n FROM audit'))[0].n
  for (const { name } of await all(db, "SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' AND name NOT LIKE '_cf_%' AND name NOT LIKE 'd1_%' ORDER BY name")) {
    if (skip.includes(name)) continue
    const drop = secretColumns[name] ?? []; tables[name] = (await all(db, `SELECT ${(await columns(db, name)).filter(c => !drop.includes(c)).map(c => `"${c}"`).join(',')} FROM "${name}"`))
  }
  // The key and the devices stay behind, so messages to them start switched off and an owner decides again.
  if (tables.setting) tables.setting = tables.setting.filter(r => r.key !== 'push')
  return { format: 1, at, auditSeq, tables, totals: await totals(db) }
}
export function sealCopy(copy: Copy, key: string) { need(/^[0-9a-f]{64}$/.test(key), 'RONA_RECOVERY_KEY must be 64 hex characters'); const iv = randomBytes(12), c = createCipheriv('aes-256-gcm', Buffer.from(key, 'hex'), iv), body = Buffer.concat([c.update(JSON.stringify(copy)), c.final()]); return Buffer.concat([Buffer.from('RONA1'), iv, c.getAuthTag(), body]) }
export function openCopy(file: Buffer, key: string): Copy { need(file.subarray(0, 5).toString() === 'RONA1', 'Not a recovery copy'); const d = createDecipheriv('aes-256-gcm', Buffer.from(key, 'hex'), file.subarray(5, 17)); d.setAuthTag(file.subarray(17, 33)); return JSON.parse(Buffer.concat([d.update(file.subarray(33)), d.final()]).toString()) }
function need(ok: unknown, why: string): asserts ok { if (!ok) throw Error(why) }

/** Load into an empty database. `schema` is the ordered list of migration statements. Triggers come last, because the movements were already applied to the stock rows. */
export async function restore(db: D1Database, copy: Copy, schema: string[]) {
  need(!(await all(db, "SELECT 1 FROM sqlite_master WHERE type='table' AND name='entity'")).length, 'The target already holds data. Restore only into a new database.')
  await db.batch([db.prepare('PRAGMA defer_foreign_keys=ON'), ...schema.filter(s => !/^(CREATE|DROP) TRIGGER/i.test(s)).map(s => db.prepare(s))])
  const stmts: D1PreparedStatement[] = []
  for (const [t, rows] of Object.entries(copy.tables)) {
    const have = await columns(db, t); need(have.length, 'Unknown table ' + t)
    for (const r of rows) { const k = Object.keys(r).filter(c => have.includes(c)); stmts.push(db.prepare(`INSERT INTO "${t}"(${k.map(c => `"${c}"`).join(',')}) VALUES(${k.map(() => '?').join(',')})`).bind(...k.map(c => r[c]))) }
  }
  // Parents and children arrive in name order, so the foreign keys are checked once at the end of the one batch.
  await db.batch([db.prepare('PRAGMA defer_foreign_keys=ON'), ...stmts,
    // Every send stays off, and the shop stays closed, until a person reopens it.
    db.prepare("UPDATE connection SET mode='disabled',grant_state='revoked',last_error='restored copy'"), db.prepare("UPDATE outbox SET state='blocked',lease=NULL,receipt='restored copy' WHERE state<>'confirmed'"),
    db.prepare("INSERT INTO setting(entity,key,value) VALUES('*','mode','BLOCK') ON CONFLICT(entity,key) DO UPDATE SET value='BLOCK'"), db.prepare("UPDATE staff SET state='recovering' WHERE state='active'")])
  await db.batch(schema.filter(s => /^(CREATE|DROP) TRIGGER/i.test(s)).map(s => db.prepare(s)))
}
export interface Later { since: number; append: [string, Rows][]; update: Record<string, Rows> }
/** What left for the archive after the copy is still in the copy, so its receipts stay behind too. */
const left = ['archive_pack', 'archive_mark', 'movement_carried', 'journal_gone']
/** Rebuilt by the triggers (stock, running totals, words of names), decided by a person when the shop reopens (setting), or never carried (skip). */
const own = ['stock', 'running', 'name_word', 'setting', ...left, ...skip]
const keys = async (db: D1Database, t: string) => (await all(db, 'SELECT name FROM pragma_table_xinfo(?) WHERE pk>0 ORDER BY pk', t)).map(c => c.name as string)
const tag = (r: Record<string, any>, k: string[]) => JSON.stringify(k.map(x => r[x]))
/** Everything recorded after the copy: later sales with their payments and refunds, stock moved with them, permissions withdrawn, people erased. */
export async function later(db: D1Database, copy: Copy): Promise<Later> {
  const now = await take(db, copy.at), append: [string, Rows][] = [], update: Record<string, Rows> = {}
  // Creation order puts parents before children, which the ceilings on refunds and returns rely on.
  for (const { name: t } of await all(db, "SELECT name FROM sqlite_master WHERE type='table' ORDER BY rowid")) {
    if (!now.tables[t] || own.includes(t)) continue
    const k = await keys(db, t), was = new Map((copy.tables[t] ?? []).map(r => [tag(r, k), JSON.stringify(r)])), added = now.tables[t].filter(r => !was.has(tag(r, k))), changed = now.tables[t].filter(r => was.has(tag(r, k)) && was.get(tag(r, k)) !== JSON.stringify(r))
    if (added.length) append.push([t, added]); if (changed.length) update[t] = changed
  }
  return { since: copy.at, append, update }
}
/** Nothing that arrives can sign in, send or sell until a person reopens it. */
const quiet: Record<string, Record<string, any>> = { staff: { state: 'recovering' }, connection: { mode: 'disabled', grant_state: 'revoked' }, outbox: { state: 'blocked', lease: null }, /* The bank matches that follow count it up again. */ tender: { banked: 0 } }
/** Safe to run twice. Returns how many rows were carried. */
export async function carry(db: D1Database, l: Later) {
  const stmts: D1PreparedStatement[] = []
  for (const [t, rows] of l.append) {
    const k = await keys(db, t), have = await columns(db, t), seen = new Set((await all(db, `SELECT ${k.map(c => `"${c}"`).join(',')} FROM "${t}"`)).map(r => tag(r, k)))
    for (const raw of rows) { if (seen.has(tag(raw, k))) continue; const r = { ...raw, ...quiet[t] }, c = Object.keys(r).filter(x => have.includes(x)); stmts.push(db.prepare(`INSERT INTO "${t}"(${c.map(x => `"${x}"`).join(',')}) VALUES(${c.map(() => '?').join(',')})`).bind(...c.map(x => (r as any)[x]))) }
  }
  for (const [t, rows] of Object.entries(l.update)) { const k = await keys(db, t), have = await columns(db, t); for (const r of rows) { const c = Object.keys(r).filter(x => !k.includes(x) && have.includes(x) && !(x in (quiet[t] ?? {}))); if (c.length) stmts.push(db.prepare(`UPDATE "${t}" SET ${c.map(x => `"${x}"=?`).join(',')} WHERE ${k.map(x => `"${x}"=?`).join(' AND ')}`).bind(...c.map(x => r[x]), ...k.map(x => r[x]))) } }
  if (stmts.length) await db.batch([db.prepare('PRAGMA defer_foreign_keys=ON'), ...stmts]); return stmts.length
}
/** Differences that have to be empty before anyone reopens the restored copy. */
export async function reconcile(db: D1Database, expect: Totals): Promise<string[]> {
  const now = await totals(db), out: string[] = []; for (const k of ['journal', 'stock', 'consent', 'customers', 'orders'] as const) if (JSON.stringify(now[k]) !== JSON.stringify(expect[k])) out.push(k + ' differs from the source')
  if ((await all(db, 'SELECT journal FROM journal_line GROUP BY journal HAVING sum(amount)<>0')).length) out.push('unbalanced journal')
  if ((await all(db, "SELECT 1 FROM stock s LEFT JOIN (SELECT entity,lot,loc,bucket,sum(q) q FROM (SELECT entity,lot,to_loc loc,to_bucket bucket,qty q FROM movement UNION ALL SELECT entity,lot,from_loc,from_bucket,-qty FROM movement WHERE from_loc IS NOT NULL UNION ALL SELECT entity,lot,location,bucket,qty FROM movement_carried) GROUP BY 1,2,3,4) m ON m.entity=s.entity AND m.lot=s.lot AND m.loc=s.location AND m.bucket=s.bucket WHERE s.qty<>COALESCE(m.q,0)")).length) out.push('stock does not equal its movements')
  if ((await all(db, "SELECT 1 FROM consent q JOIN customer c ON c.id=q.customer WHERE c.state='erased' AND q.state='granted' AND q.seq=(SELECT max(seq) FROM consent p WHERE p.customer=q.customer AND p.purpose=q.purpose AND p.channel=q.channel)")).length) out.push('an erased person is still contactable')
  if ((await all(db, "SELECT 1 FROM connection WHERE mode<>'disabled'")).length) out.push('a marketplace connection is on')
  return out
}
export const schemaFiles = () => { const dir = import.meta.dirname + '/../migrations/'; return readdirSync(dir).sort().map(f => String(readFileSync(dir + f))) }

if (process.argv[1] === import.meta.filename) {
  const tool: Tool = {
    about: 'Portable recovery copies: takes one from a database, or restores one into a throwaway database and reconciles it.',
    examples: ['node platform/tools/recovery.ts check rona.copy'], usage: ['node platform/tools/recovery.ts export <wrangler config> <out file>', 'node platform/tools/recovery.ts check <file>'], words: [2, 3],
    notes: ['The key comes from RONA_RECOVERY_KEY (64 hex characters). Keep it outside the Cloudflare account that holds the data.']
  }
  const [cmd, a, b] = cli(tool).words, key = process.env.RONA_RECOVERY_KEY ?? ''
  if (cmd === 'export' && a && b) {
    const { getPlatformProxy } = await import('wrangler'), p = await getPlatformProxy<{ DB: D1Database }>({ configPath: a }), copy = await take(p.env.DB, Date.now()), file = sealCopy(copy, key); writeFileSync(b, file, { mode: 0o600 }); await p.dispose()
    console.log(JSON.stringify({ file: b, bytes: file.length, sha256: createHash('sha256').update(file).digest('hex'), orders: copy.totals.orders }))
  } else if (cmd === 'check' && a) {
    const { blank, statements } = await import('../tests/rig.ts'), copy = openCopy(readFileSync(a), key), t = await blank(); await restore(t.env.DB, copy, schemaFiles().flatMap(statements)); const diff = await reconcile(t.env.DB, copy.totals); await t.close(); console.log(diff.length ? diff.join('\n') : 'Restored and reconciled'); process.exit(diff.length ? 1 : 0)
  } else misuse(tool, `This is not a complete command: ${[cmd, a, b].filter(Boolean).join(' ')}`)
}
