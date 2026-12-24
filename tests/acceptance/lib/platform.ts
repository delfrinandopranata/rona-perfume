// The one place that knows how the platform is started and driven in a test.
import test from 'node:test'
import type { TestContext } from 'node:test'
import assert from 'node:assert/strict'
import { open } from '../../../platform/tests/rig.ts'
import type { Rig } from '../../../platform/tests/rig.ts'
import worker from '../../../platform/server/index.ts'
import { all } from '../checks.mjs'

export type Row = Record<string, any>
const known = new Set(all.map((c: Row) => c.id))

/** Register the proof of one or more checks. Each run gets its own seeded database, which is always closed. */
export function check(ids: string, what: string, body: (r: Rig, t: TestContext) => Promise<void>) {
  for (const id of ids.split(' ')) assert(known.has(id), 'Unknown check ' + id)
  test(`[${ids}] ${what}`, { timeout: 90000 }, async t => { const r = await open(), send = r.do
    // The rig's own keys restart with every process and can collide with the keys stored by the seed.
    r.do = (m, who, op, input, k = key()) => send(m, who, op, input, k)
    try { await body(r, t) } finally { await r.close() } })
}

/** A check that cannot run yet. It is listed as todo and never counted as passed. */
export const pending = (ids: string, why: string) => test(`[${ids}] pending: ${why}`, { todo: why }, () => { for (const id of ids.split(' ')) assert(known.has(id), 'Unknown check ' + id) })

/** The code of a refusal. Anything that is not a deliberate refusal is a failure of the product. */
export async function refusal(p: Promise<unknown>): Promise<string> {
  try { await p } catch (e: any) { if (typeof e?.code === 'string' && typeof e?.status === 'number') return e.code; throw e }
  return 'ACCEPTED'
}
export async function refused(p: Promise<unknown>, why = 'should be refused') { const c = await refusal(p); assert.notEqual(c, 'ACCEPTED', why); return c }

export const origin = 'https://rona.test'
/** A request through the real Worker entry point. */
export async function http(r: Rig, method: string, path: string, o: { body?: unknown; raw?: string; headers?: Record<string, string>; cookie?: string } = {}) {
  const waits: Promise<unknown>[] = []
  const headers: Record<string, string> = method === 'GET' ? {} : { origin, 'x-rona': '1', 'content-type': 'application/json' }
  if (o.cookie) headers.cookie = o.cookie
  const req = new Request(origin + path, { method, headers: { ...headers, ...o.headers }, body: method === 'GET' ? undefined : o.raw ?? JSON.stringify(o.body ?? {}) })
  const res = await worker.fetch(req as any, r.env, { waitUntil: (p: Promise<unknown>) => { waits.push(p) }, passThroughOnException() {} } as any)
  await Promise.all(waits)
  const text = await res.text()
  return { status: res.status, headers: res.headers, text, json: (() => { try { return JSON.parse(text) } catch { return null } })() as any }
}
export const key = () => 'accept-' + crypto.randomUUID()
/** Every numeric or text value found under a field name, at any depth. */
export function fields(value: any, name: RegExp, path = ''): string[] {
  if (Array.isArray(value)) return value.flatMap((v, i) => fields(v, name, `${path}[${i}]`))
  if (value && typeof value === 'object') return Object.entries(value).flatMap(([k, v]) => [...(name.test(k) && v !== undefined && v !== null ? [`${path}.${k}`] : []), ...fields(v, name, `${path}.${k}`)])
  return []
}
/** Settle calls that were started together. */
export async function race(ps: Promise<any>[]) {
  const out = await Promise.allSettled(ps)
  for (const x of out) if (x.status === 'rejected' && typeof x.reason?.status !== 'number') throw x.reason
  return { won: out.filter(x => x.status === 'fulfilled').map((x: any) => x.value), lost: out.filter(x => x.status === 'rejected').map((x: any) => x.reason.code as string) }
}
export { assert }
export type { Rig }
import { sha } from '../../../platform/server/core.ts'
import { staff } from '../../../platform/tools/seed.ts'
import type { Role } from '../../../platform/server/bus.ts'
/** A browser cookie for an existing staff member, valid now. */
export async function cookieFor(r: Rig, market: 'ID' | 'MY', who: string, stepUp = false) {
  const token = [...crypto.getRandomValues(new Uint8Array(32))].map(x => x.toString(16).padStart(2, '0')).join(''), now = Date.now()
  await r.db.batch([r.db.q('INSERT INTO session(hash,staff,created,expires,seen,step_up) VALUES(?,?,?,?,?,?)', await sha(token), r.w[market].who[who].staff, now, now + 3600000, now, stepUp ? now + 300000 : 0)])
  return '__Host-rona=' + token
}
/** Add a staff member to a seeded seller under a new name. */
export async function hire(r: Rig, market: 'ID' | 'MY', who: string, grants: [Role, string?][], person?: string) {
  r.w[market].who[who] = await staff(r.env, r.w[market].entity, `${market.toLowerCase()}.${who}`, grants, r.now, person)
}
/** Sell an order for pickup and hand it over. */
export async function collected(r: Rig, market: 'ID' | 'MY', lines: Row[], order: Row = {}) {
  const x = await r.web(market, lines, {}, order); await r.pay(market, x.o.id, x.q.total); await r.pick(market, x.o.id)
  const code = (await lookup(r, x.secret)).pickup; assert(code, 'a paid and packed order has a pickup code')
  await r.do(market, 'cashier', 'order.collect', { code }); return { ...x, code }
}
import { lookup as find } from '../../../platform/server/public.ts'
let n = 0
export const lookup = (r: Rig, secret: string) => find(r.env, { secret }, '2.2.2.' + (n++ % 250), r.now)
export const base = 'route,shop,order,line,listing,units,unit_amount,currency'
export const full = base + ',variation,pickup_point,attribution,revision,status,deadline'
import { applyImport } from '../../../platform/server/commands/channels.ts'
/** Load a seller-centre file, then apply every order in it. */
export async function load(r: Rig, market: 'ID' | 'MY', route: string, rows: string[], head = base) {
  const b = await r.do(market, 'channels', 'import.stage', { connection: r.w[market].conn[route], csv: [head, ...rows].join('\n') })
  if (!b.repeat) for (let i = 0; i < 40; i++) { const x = await applyImport(r.env, r.w[market].who.channels, b.id, r.now); if (!(await r.db.one("SELECT 1 FROM import_row WHERE batch=? AND outcome=''", b.id))) break; assert(x) }
  return { ...b, rows: await r.db.all('SELECT n,grp,verdict,outcome FROM import_row WHERE batch=? ORDER BY n', b.id) as Row[] }
}
/** An approved outward road lane. */
export const lane = (r: Rig, market: 'ID' | 'MY' = 'ID', o: Row = {}) => r.approve(market, 'warehouse', 'safety', 'lane', 'lane' + crypto.randomUUID().slice(0, 6), { carrier: 'Fictional', service: 'Road', direction: 'outward', mode: 'road', from: 'A', to: 'B', max_ml: 100, max_units: 5, fee: 10000, classification: 'x', contract: 'x', accepted: true, promise_days: 2, expires: '2027-06-01', ...o })
