import { Miniflare, convertV4MiniflareOptions } from 'miniflare'
import { cpSync, existsSync, mkdtempSync, readFileSync, readdirSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { tmpdir } from 'node:os'
import { seed, key } from '../tools/seed.ts'
import type { World } from '../tools/seed.ts'
import { Db, Fail, sha } from '../server/core.ts'
import type { Env, Row } from '../server/core.ts'
import { Ctx, run } from '../server/bus.ts'
import { view } from '../server/views.ts'
import { resetUsage } from '../server/usage.ts'
import * as pub from '../server/public.ts'
import assert from 'node:assert/strict'

export const T0 = Date.parse('2026-12-10T04:00:00Z')
export const migrations = import.meta.dirname + '/../migrations/'
/** SQL files split on statement ends. Trigger bodies stay whole. */
export function statements(sql: string) { const out: string[] = []; let cur = '', trigger = false; for (const line of sql.split('\n')) { if (/^--/.test(line)) continue; if (/^CREATE TRIGGER/i.test(line)) trigger = true; cur += line + '\n'; if (trigger ? /(^|;\s*)END;\s*$/.test(line) : /;\s*$/.test(line)) { out.push(cur.trim()); cur = ''; trigger = false } } return out }
const config = (resourcePersistencePath: string) => ({ ...convertV4MiniflareOptions({ modules: true, script: 'export default { fetch() { return new Response("ok") } }', d1Databases: ['DB', 'ARCHIVE'], compatibilityDate: '2025-12-01' }), resourcePersistencePath })
const envFor = async (mf: Miniflare) => ({ DB: await mf.getD1Database('DB') as unknown as D1Database, APP_KEY: 'test-only-key-'.padEnd(48, 'x') }) as Env
export async function migrate(env: Env) { for (const f of readdirSync(migrations).sort()) await env.DB.batch(statements(String(readFileSync(migrations + f))).map(s => env.DB.prepare(s))) }
type Market = 'ID' | 'MY'
/** Both markets are seeded once per source revision, then every test starts from its own copy. */
async function template(start: number) {
  const h = createHash('sha256').update(String(start)), root = import.meta.dirname + '/../'
  for (const d of ['server', 'server/commands', 'migrations', 'tools', 'tests']) for (const f of readdirSync(root + d).sort()) if (/^(?!.*\.test\.).*\.(ts|sql)$/.test(f) && (d !== 'tests' || f === 'rig.ts') && (d !== 'tools' || f === 'seed.ts')) h.update(f).update(readFileSync(root + d + '/' + f))
  const at = `${tmpdir()}/rona-seed-${h.digest('hex').slice(0, 16)}`
  if (existsSync(at)) return at
  const dir = mkdtempSync(tmpdir() + '/rona-build-'), mf = new Miniflare(config(dir + '/d1')), env = await envFor(mf)
  await migrate(env)
  const worlds = {} as Record<Market, World>; await Promise.all((['ID', 'MY'] as Market[]).map(async m => { worlds[m] = await seed(env, m, start) }))
  await mf.dispose(); writeFileSync(dir + '/world.json', JSON.stringify(worlds))
  try { renameSync(dir, at) } catch { rmSync(dir, { recursive: true }) }
  return at
}
export async function open(at = T0) {
  const from = await template(at), dir = mkdtempSync(tmpdir() + '/rona-run-'); cpSync(from + '/d1', dir + '/d1', { recursive: true })
  const mf = new Miniflare(config(dir + '/d1')), env = await envFor(mf); resetUsage()
  const db = new Db(env.DB), w = JSON.parse(String(readFileSync(from + '/world.json'))) as Record<Market, World>
  let now = at
  const t = {
    mf, env, db, w, dir, get now() { return now }, set now(v: number) { now = v },
    do: (m: 'ID' | 'MY', who: string, op: string, input: Row, k = key()) => run(env, w[m].who[who], op, input, k, now),
    view: (m: 'ID' | 'MY', who: string, name: string, p: Record<string, string> = {}) => view(new Ctx(env, w[m].who[who], now), name, p),
    /** Connects the empty second database for old records, as a deployment with its own binding would. */
    async shelf() { const far = await mf.getD1Database('ARCHIVE') as unknown as D1Database; await far.batch(statements(String(readFileSync(migrations + '../archive/0001_packs.sql'))).map(s => far.prepare(s))); env.ARCHIVE = far; return new Db(far, true) },
    /** Ask as one person, approve as another. */
    async dual(m: 'ID' | 'MY', who: string, by: string, op: string, input: Row) { const a = await t.do(m, who, op, input); assert(a.pending, 'expected an approval'); return (await t.do(m, by, 'approval.decide', { id: a.pending, accept: true, reason: 'Checked' })).result as Row },
    async approve(m: 'ID' | 'MY', by: string, reviewer: string, kind: string, subject: string, data: Row) { const d = await t.do(m, by, 'doc.save', { kind, subject, data }); await t.do(m, by, 'doc.move', { id: d.id, rev: 1, to: 'review', reason: 'Ready' }); await t.do(m, reviewer, 'doc.move', { id: d.id, rev: 1, to: 'approved', reason: 'Checked' }); return d.id as string },
    close: async () => { await mf.dispose(); rmSync(dir, { recursive: true, force: true }) },
    qty: async (lot: string, bucket: string) => (await db.one('SELECT COALESCE(sum(qty),0) n FROM stock WHERE lot=? AND bucket=?', lot, bucket))!.n as number,
    free: async (sku: string) => (await db.one('SELECT COALESCE(sum(qty),0) n FROM free_stock WHERE sku=?', sku))?.n ?? 0,
    async web(m: 'ID' | 'MY', lines: Row[], extra: Row = {}, order: Row = {}) { const q = await pub.quote(env, { market: m, location: w[m].store, lines, fulfil: 'pickup', ...extra }, '1.1.1.' + (ipn++ % 250), now), sec = (await sha('s' + ipn)).slice(0, 48), o = await pub.submit(env, { quote: q.id, secret: sec, total: q.total, lang: 2, ...order }, '1.1.2.' + (ipn++ % 250), now); return { q, o, secret: sec } },
    async pay(m: 'ID' | 'MY', order: string, amount: number, reference = 'REF-' + ++ipn) { return t.do(m, 'finance', 'tender.record', { order, kind: 'transfer', amount, reference, evidence: 'provider_confirmed' }) },
    async pick(m: 'ID' | 'MY', order: string) { const h = await db.all("SELECT h.id,l.code,x.sku FROM hold h JOIN lot l ON l.id=h.lot JOIN order_line x ON x.id=h.line WHERE h.order_id=? AND h.state='held'", order), items = []; for (const x of h) items.push({ hold: x.id, lot_code: x.code, barcode: (await db.one("SELECT value FROM alias WHERE target=? AND kind='barcode'", x.sku))!.value, seal_ok: true, leak_ok: true }); return t.do(m, 'warehouse', 'pick.confirm', { order, items }) },
    async sale(m: 'ID' | 'MY', sku: string, qty = 1, extra: Row = {}) { const sh = (await t.view(m, 'cashier', 'till')).shift ?? await t.do(m, 'cashier', 'shift.open', { till: w[m].till, float: 0 }); const q = await t.view(m, 'cashier', 'price', { lines: JSON.stringify([{ sku, qty }]) }); return { ...(await t.do(m, 'cashier', 'pos.sale', { shift: sh.id, lines: [{ sku, qty }], expect: q.total, tenders: [{ kind: 'cash', amount: q.total }], ...extra })), shift: sh.id } as Row },
    async balanced() { const bad = await db.all('SELECT journal,sum(amount) total FROM journal_line GROUP BY journal HAVING total<>0'); assert.deepEqual(bad, []); const neg = await db.all('SELECT * FROM stock WHERE qty<0'); assert.deepEqual(neg, []) },
    account: async (m: 'ID' | 'MY', a: string) => (await db.one('SELECT COALESCE(sum(l.amount),0) n FROM journal_line l JOIN journal j ON j.id=l.journal WHERE j.entity=? AND l.account=?', w[m].entity, a))!.n as number
  }
  let ipn = 1
  return t
}
export type Rig = Awaited<ReturnType<typeof open>>
export const refuses = (p: Promise<unknown>, code: string) => assert.rejects(p, (e: any) => { assert(e instanceof Fail, String(e?.stack ?? e)); assert.equal(e.code, code, JSON.stringify(e.detail)); return true })
export const iso = (t: number) => new Date(t).toISOString().slice(0, 10)
/** An empty database with no schema, for restores. */
export async function blank() { const dir = mkdtempSync(tmpdir() + '/rona-blank-'), mf = new Miniflare(config(dir)), env = await envFor(mf); return { env, close: async () => { await mf.dispose(); rmSync(dir, { recursive: true, force: true }) } } }
