// Shared primitives: database access, guards, ids, digests, time and money.
export interface Env { DB: D1Database; /** The second database for old records. Absent until an owner creates it. */ ARCHIVE?: D1Database; ASSETS?: Fetcher; APP_KEY: string; ORIGIN?: string; PROFILE?: string; VERSION?: string }
export type Row = Record<string, any>
export type Stmt = D1PreparedStatement
export type Market = 'ID' | 'MY'

export class Fail extends Error {
  code: string; status: number; detail: Row
  constructor(code: string, status = 409, detail: Row = {}) { super(code); this.code = code; this.status = status; this.detail = detail }
}
export function need(ok: unknown, code: string, status = 409, detail?: Row): asserts ok { if (!ok) throw new Fail(code, status, detail) }

const hex = (b: ArrayBuffer | Uint8Array) => [...new Uint8Array(b as ArrayBuffer)].map(x => x.toString(16).padStart(2, '0')).join('')
const text = new TextEncoder()
export const secret = (bytes = 24) => hex(crypto.getRandomValues(new Uint8Array(bytes)))
export const newId = (prefix: string) => prefix + '_' + secret(9)
export const sha = async (value: string) => hex(await crypto.subtle.digest('SHA-256', text.encode(value)))
export function canonical(value: any): string {
  if (Array.isArray(value)) return '[' + value.map(canonical).join(',') + ']'
  if (value && typeof value === 'object') return '{' + Object.keys(value).sort().filter(k => value[k] !== undefined).map(k => JSON.stringify(k) + ':' + canonical(value[k])).join(',') + '}'
  return JSON.stringify(value) ?? 'null'
}
export const same = (a: string, b: string) => { let d = a.length ^ b.length; for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ (b.charCodeAt(i) || 0); return d === 0 }

async function derive(env: Env, purpose: string) {
  need(typeof env.APP_KEY === 'string' && env.APP_KEY.length >= 32, 'APP_KEY_MISSING', 503)
  const base = await crypto.subtle.importKey('raw', text.encode(env.APP_KEY), 'HKDF', false, ['deriveBits'])
  return crypto.subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt: new Uint8Array(32), info: text.encode(purpose) }, base, 256)
}
export async function mac(env: Env, purpose: string, value: string) {
  const key = await crypto.subtle.importKey('raw', await derive(env, 'mac:' + purpose), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'])
  return hex(await crypto.subtle.sign('HMAC', key, text.encode(value)))
}
/** A contact as it is compared: an email in small letters, a phone number as digits. The same contact always gets the same mark. */
export function plainContact(kind: string, contact: string) {
  const norm = kind === 'email' ? contact.toLowerCase() : contact.replace(/[^\d+]/g, '')
  need(kind === 'email' ? /^\S+@\S+\.\S+$/.test(norm) : norm.length >= 8, 'CONTACT', 400); return norm
}
export async function seal(env: Env, purpose: string, value: string) {
  const key = await crypto.subtle.importKey('raw', await derive(env, 'enc:' + purpose), 'AES-GCM', false, ['encrypt'])
  const iv = crypto.getRandomValues(new Uint8Array(12))
  return 'v1.' + hex(iv) + '.' + hex(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, text.encode(value)))
}
export async function unseal(env: Env, purpose: string, value: string) {
  const [v, iv, data] = value.split('.')
  need(v === 'v1' && iv && data, 'SEAL', 500)
  const raw = (h: string) => new Uint8Array(h.match(/../g)!.map(x => parseInt(x, 16)))
  const key = await crypto.subtle.importKey('raw', await derive(env, 'enc:' + purpose), 'AES-GCM', false, ['decrypt'])
  return new TextDecoder().decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: raw(iv) }, key, raw(data)))
}

// Usage is accumulated per isolate and flushed by the request handler, so metering does not double every write.
export const meter = { requests: 0, read: 0, written: 0, bytes: 0, since: 0, calls: 0, sql: 0 }
const count = (r: D1Result<any>, side = false) => { meter.sql++; meter.read += r.meta?.rows_read ?? 0; meter.written += r.meta?.rows_written ?? 0; if (!side) meter.bytes = r.meta?.size_after ?? meter.bytes; return r }

export class Db {
  raw: D1Database; side: boolean
  /** `side` marks the archive, whose size is not the size of the main database. */
  constructor(raw: D1Database, side = false) { this.raw = raw; this.side = side }
  q(sql: string, ...args: any[]): Stmt { return this.raw.prepare(sql).bind(...args.map(a => a === undefined ? null : a)) }
  async all(sql: string, ...args: any[]): Promise<Row[]> { meter.calls++; return count(await this.q(sql, ...args).all(), this.side).results as Row[] }
  async one(sql: string, ...args: any[]): Promise<Row | null> { return (await this.all(sql, ...args))[0] ?? null }
  async must(code: string, sql: string, ...args: any[]): Promise<Row> { const r = await this.one(sql, ...args); need(r, code, 404); return r }
  /** Abort the surrounding batch with a readable code when the condition is not true. Writes nothing. */
  guard(code: string, condition: string, ...args: any[]): Stmt {
    return this.q(`SELECT CASE WHEN (${condition}) THEN 1 ELSE json_extract('{}',?) END`, ...args, code)
  }
  async batch(stmts: Stmt[]) {
    meter.calls++
    try { return (await this.raw.batch(stmts)).map(r => count(r, this.side)) } catch (e) { throw translate(e) }
  }
}
export function translate(e: unknown): Error {
  if (e instanceof Fail) return e
  const m = String((e as Error)?.message ?? e)
  const guard = /bad JSON path: '([A-Z_0-9]+)'/.exec(m)
  if (guard) return new Fail(guard[1])
  const raised = /\b(APPEND_ONLY|STOCK|WHOLE_UNITS|CURRENCY|MARKET|OVERPAID|REFUND_CEILING|RETURN_CEILING|GIFT_BALANCE|PERIOD_CLOSED)\b/.exec(m)
  if (raised) return new Fail(raised[1])
  if (/UNIQUE constraint/.test(m)) return new Fail(/staff\.handle|connection\.route/.test(m) ? 'TAKEN' : 'DUPLICATE')
  if (/CHECK constraint/.test(m)) return new Fail('INVARIANT')
  if (/FOREIGN KEY/.test(m)) return new Fail('REFERENCE')
  if (/limit|quota|exceeded/i.test(m)) return new Fail('CAPACITY', 503)
  return e instanceof Error ? e : new Error(m)
}

export function localDay(tz: string, at: number) {
  return new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' }).format(at)
}
/** The day in a company's country. A UTC day is still yesterday there until 07:00 or 08:00. */
export const dayIn = (market: string, at: number) => localDay(market === 'ID' ? 'Asia/Jakarta' : 'Asia/Kuala_Lumpur', at)
/** The last moment of a day on the clock of a place. None of the zones changes its clock. */
export const endOf = (tz: string, day: string) => [7, 8, 9].map(h => Date.parse(day) + DAY - 1 - h * 3600000).find(at => localDay(tz, at) === day && localDay(tz, at + 1) !== day)!
/** SQL for the colour ground of a scent row: its family for our own brand, `house` for a partner's. */
export const ground = (scent: string) => `CASE (SELECT kind FROM house WHERE id=${scent}.house) WHEN 'own' THEN ${scent}.family ELSE 'house' END field`
/** The most products a list holds. A product beyond a lower number would look unsold, unpriced or never due for more. */
export const RANGE = 2000
export const DAY = 86400000
/** Round-half-up share of an integer amount. rate is basis points. */
export const bp = (amount: number, rate: number) => { const v = Math.floor((amount * rate + 5000) / 10000); need(Number.isSafeInteger(amount * rate), 'MONEY'); return v }

// Input validation. A schema is a map of field to checker. Unknown fields are refused.
/** What a checker accepts, in a form the browser can draw a field from. */
export interface Shape { t: 'text' | 'id' | 'int' | 'time' | 'bool' | 'one' | 'list' | 'day' | 'obj' | 'any'; min?: number; max?: number; of?: any; optional?: boolean }
export type Check = ((v: any, path: string) => any) & { shape?: Shape }
const as = (shape: Shape, f: Check): Check => { f.shape = shape; return f }
export const shapeOf = (fields: Record<string, Check>): Record<string, Shape> => Object.fromEntries(Object.entries(fields).map(([k, c]) => [k, c.shape ?? { t: 'text' }]))
const bad = (p: string, more: Row = {}): never => { throw new Fail('INPUT', 400, { field: p, ...more }) }
/** Splits a bank line's own words from the hidden tail that tells two lines with the same words apart. Typed text can not hold it. */
export const TAIL = '\u001f'
/** Says how long a text has to be, for one that is there but too short. */
const tooShort = (v: unknown, min: number) => typeof v === 'string' && v.trim() && v.trim().length < min ? { least: min } : {}
export const s = (max = 200, min = 1): Check => as({ t: 'text', min, max }, (v, p) => typeof v === 'string' && v.trim().length >= min && v.length <= max && !/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/.test(v) ? v.trim() : bad(p, tooShort(v, min)))
export const id: Check = as({ t: 'id' }, (v, p) => typeof v === 'string' && /^[A-Za-z0-9][A-Za-z0-9_.:-]{0,79}$/.test(v) ? v : bad(p, typeof v === 'string' && v.trim() && v.length <= 80 ? { signs: true } : {}))
export const int = (min = 0, max = 10000000000): Check => as({ t: 'int', min, max }, (v, p) => Number.isSafeInteger(v) && v >= min && v <= max ? v : bad(p))
/** One of them, or '*' for all. */
export const idOrAll: Check = as({ t: 'id' }, (v, p) => v === '*' ? v : id(v, p))
/** Milliseconds since the epoch. */
export const time: Check = as({ t: 'time' }, (v, p) => Number.isSafeInteger(v) && v >= 0 && v <= 1e14 ? v : bad(p))
export const bool: Check = as({ t: 'bool' }, (v, p) => typeof v === 'boolean' ? v : bad(p))
export const oneOf = (...xs: (string | number)[]): Check => as({ t: 'one', of: xs }, (v, p) => xs.includes(v) ? v : bad(p))
export const opt = (c: Check, fallback?: any): Check => as({ ...(c.shape ?? { t: 'any' }), optional: true }, (v, p) => v === undefined || v === null || v === '' ? fallback : c(v, p))
export const list = (c: Check, max = 100, min = 0): Check => as({ t: 'list', of: c.shape ?? { t: 'text' }, min, max }, (v, p) => Array.isArray(v) && v.length >= min && v.length <= max ? v.map((x, i) => c(x, p + '.' + i)) : bad(p))
/** A day that exists. Date.parse takes 30 February for 2 March, and a year typed as 26 arrives as 0026. */
export const day: Check = as({ t: 'day' }, (v, p) => typeof v === 'string' && /^2[01]\d\d-\d\d-\d\d$/.test(v) && new Date(Date.parse(v) || 0).toISOString().slice(0, 10) === v ? v : bad(p))
export const obj = (shape: Record<string, Check>): Check => as({ t: 'obj', of: shapeOf(shape) }, (v, p = '') => {
  if (!v || typeof v !== 'object' || Array.isArray(v)) bad(p || 'body')
  for (const k of Object.keys(v)) if (!Object.hasOwn(shape, k)) bad(p ? p + '.' + k : k)
  const out: Row = {}
  for (const k of Object.keys(shape)) { const x = shape[k](v[k], p ? p + '.' + k : k); if (x !== undefined) out[k] = x }
  return out
})
/** How many rows of a long list were asked for: `base` at first, and more each time the person asks for more. */
export const many = (p: Record<string, string>, base: number) => { const n = Math.trunc(Number(p.n)); return n > base ? Math.min(n, 1000) : base }
/** One row more than asked for is read, so the list knows and says that it goes on. */
export const cut = <T>(rows: T[], n: number) => ({ items: rows.slice(0, n), ...(rows.length > n ? { more: true } : {}) })
/** Where a file goes on that is loaded in parts. */
export const skipped = (p: Record<string, string>) => Math.max(0, Math.trunc(Number(p.skip)) || 0)

/** Consignment items that no statement covers yet, found supplier by supplier. Asking for them all at once would read every item ever sold. Uses ?1 for the entity. */
export const unsettled = "(WITH RECURSIVE one(v) AS (SELECT min(supplier) FROM consign_item WHERE entity=?1 UNION ALL SELECT (SELECT min(supplier) FROM consign_item WHERE entity=?1 AND supplier>one.v) FROM one WHERE one.v IS NOT NULL) SELECT i.* FROM one CROSS JOIN consign_item i INDEXED BY consign_due ON i.entity=?1 AND i.supplier=one.v AND i.statement IS NULL)"
