// What every vendor client needs: secrets per market, exact money, bounded calls, and one sealed grant per shop.
import { Busy, Timeout, routes } from '../adapters.ts'
import type { At, Grant } from '../adapters.ts'
import { Db, Fail, need, seal, secret, unseal } from '../core.ts'
import type { Env, Market, Row } from '../core.ts'

/** Replaced in tests. No test talks to a vendor. */
export const net = { fetch: (url: string, init: RequestInit): Promise<Response> => fetch(url, init) }
/** A market may have its own app, for example LAZADA_APP_KEY_MY. Otherwise the shared name is used. */
export const setting = (env: Env, name: string, market: Market): string => { const e = env as unknown as Record<string, string | undefined>; return e[`${name}_${market}`] || e[name] || '' }
export const absent = (env: Env, market: Market, ...names: string[]) => names.filter(n => !setting(env, n, market))

const bytes = new TextEncoder(), hex = (b: ArrayBuffer) => [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join('')
export async function hmac(key: string, text: string) {
  const k = await crypto.subtle.importKey('raw', bytes.encode(key), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']), out = await crypto.subtle.sign('HMAC', k, bytes.encode(text))
  return hex(out)
}
/** JSON whose integers beyond 2^53 stay exact, as text. Vendor ids are that long. */
export function parse(text: string): any {
  try { return JSON.parse(text, ((_k: string, v: unknown, c?: { source: string }) => typeof v === 'number' && Number.isInteger(v) && !Number.isSafeInteger(v) && c ? c.source : v) as any) } catch { throw new Timeout('unreadable answer') }
}
/** One bounded call. A lost, late or broken answer is a Timeout, since the vendor may have acted on the request. */
export async function call(url: string, init: RequestInit = {}): Promise<{ status: number; body: any }> {
  let r: Response, text: string
  try { r = await net.fetch(url, { redirect: 'manual', signal: AbortSignal.timeout(10000), ...init }); text = await r.text() } catch { throw new Timeout('no answer') }
  if (r.status === 429) throw new Busy('rate limit')
  if (r.status >= 500 || (r.status >= 300 && r.status < 400)) throw new Timeout('vendor ' + r.status)
  return { status: r.status, body: text ? parse(text) : null }
}
/** A document. JSON in its place is the vendor's refusal. */
export async function file(url: string, init: RequestInit): Promise<{ pdf: string } | { body: any }> {
  let r: Response, b: Uint8Array
  try { r = await net.fetch(url, { redirect: 'manual', signal: AbortSignal.timeout(10000), ...init }); b = new Uint8Array(await r.arrayBuffer()) } catch { throw new Timeout('no answer') }
  if (r.status === 429) throw new Busy('rate limit'); if (r.status >= 300) throw new Timeout('vendor ' + r.status)
  if (b[0] === 123) return { body: parse(new TextDecoder().decode(b)) }
  need(b.length <= 3000000, 'LABEL_FORMAT'); let s = ''; for (let i = 0; i < b.length; i += 8192) s += String.fromCharCode(...b.subarray(i, i + 8192)); return pdf(btoa(s))
}
/** Only a real PDF is handed to a printer. */
export const pdf = (b64: unknown) => { need(typeof b64 === 'string' && b64.startsWith('JVBERi') && b64.length <= 4000000 && /^[A-Za-z0-9+/=\s]+$/.test(b64), 'LABEL_FORMAT'); return { pdf: b64.replace(/\s/g, '') } }
export const link = (u: unknown) => { let x: URL; try { x = new URL(String(u)) } catch { throw new Fail('LABEL_FORMAT') } need(x.protocol === 'https:', 'LABEL_FORMAT'); return { url: x.href } }
/** Whole sen or rupiah as the decimal text vendors expect. */
export const decimal = (n: number, market: Market) => market === 'MY' ? `${Math.floor(n / 100)}.${String(n % 100).padStart(2, '0')}` : String(n)
/** The vendor understood and said no. Only its short code is kept, never its message, which can carry customer data. */
export const refused = (code: unknown): never => { throw new Fail('VENDOR_REFUSED', 409, { vendor: String(code ?? 'unknown').replace(/[^\w.-]/g, '').slice(0, 60) }) }

/** "12.50" or 12.5 to whole sen or rupiah. Anything that would need rounding is refused. */
export function minor(v: unknown, currency: string): number {
  const m = /^(-?)(\d+)(?:\.(\d+))?$/.exec(String(v ?? '').trim()), places = currency === 'MYR' ? 2 : 0; need(m, 'MONEY')
  const part = (m[3] ?? '').replace(/0+$/, ''); need(part.length <= places, 'MONEY')
  const n = Number(m[1] + '1') * (Number(m[2]) * 10 ** places + Number(part.padEnd(places, '0') || 0)); need(Number.isSafeInteger(n), 'MONEY'); return n || 0
}
export const money = (market: Market) => market === 'MY' ? 'MYR' : 'IDR'
export const marketOf = (conn: Row): Market => routes[conn.route].market
export const load = (at: At, id: string) => new Db(at.env.DB).must('CONNECTION', 'SELECT * FROM connection WHERE id=?', id)
/** Ids go into addresses and markup, so only plain characters pass. */
export const plain = (v: unknown) => { const x = String(v ?? ''); need(/^[A-Za-z0-9_.:-]{1,80}$/.test(x), 'VENDOR_ID', 409); return x }
export const window = (cursor: string, now: number, span: number, back: number): { from: number; to: number; next: string } => {
  let c: any = {}; try { c = JSON.parse(cursor) } catch { /* first run */ }
  if (Number.isSafeInteger(c.from) && Number.isSafeInteger(c.to) && c.next) return { from: c.from, to: c.to, next: String(c.next) }
  const from = Number.isSafeInteger(c.from) ? c.from : now - back; return { from, to: Math.min(now, from + span), next: '' }
}
/** Each finished window overlaps the next by five minutes, so late updates are read twice instead of missed. */
export const advance = (w: { from: number; to: number }, next: string) => JSON.stringify(next ? { from: w.from, to: w.to, next } : { from: w.to - 300000 })
export const dayStart = (day: string, market: Market) => Date.parse(day + (market === 'MY' ? 'T00:00:00+08:00' : 'T00:00:00+07:00'))
export const dayOf = (at: number, market: Market) => new Date(at + (market === 'MY' ? 8 : 7) * 3600000).toISOString().slice(0, 10)
/** Whatever the named lines leave unexplained stays visible as its own line. It is never counted as revenue. */
export function balance(lines: { order: string; line: string; kind: string; amount: number }[], declared: number, order = 'none') {
  const kept = lines.filter(l => l.amount), gap = declared - kept.reduce((a, l) => a + l.amount, 0); if (gap) kept.push({ order, line: '', kind: 'unclassified', amount: gap }); return kept
}

// Seller grants. The seal is bound to entity, namespace and shop, so a row copied to another shop cannot be opened.
const purpose = (c: Row) => `grant:${c.entity}:${c.namespace}:${c.shop}`, same = 'entity=? AND namespace=? AND shop=?'
export async function keep(at: At, c: Row, g: Grant) {
  const db = new Db(at.env.DB), sealed = await seal(at.env, purpose(c), JSON.stringify({ access: g.access, refresh: g.refresh, cipher: g.cipher ?? '' }))
  return db.q(`INSERT INTO channel_grant(entity,namespace,shop,sealed,vendor_ref,access_until,refresh_until,renewed) VALUES(?,?,?,?,?,?,?,?)
    ON CONFLICT(entity,namespace,shop) DO UPDATE SET sealed=excluded.sealed,vendor_ref=excluded.vendor_ref,access_until=excluded.access_until,refresh_until=excluded.refresh_until,renewed=excluded.renewed,version=version+1,lease=NULL,lease_until=NULL`, c.entity, c.namespace, c.shop, sealed, g.ref, g.accessUntil, g.refreshUntil, at.now)
}
export interface Held { access: string; cipher: string; ref: string; refreshUntil: number }
/** The current access token, renewed ten minutes before it ends. Refresh tokens work once, so one worker renews under a lease. */
export async function held(at: At, c: Row, renew: (g: Held & { refresh: string }) => Promise<Grant>): Promise<Held> {
  const db = new Db(at.env.DB), row = await db.one(`SELECT * FROM channel_grant WHERE ${same}`, c.entity, c.namespace, c.shop); need(row, 'GRANT')
  const open = JSON.parse(await unseal(at.env, purpose(c), row.sealed)), now = { ...open, ref: row.vendor_ref, refreshUntil: row.refresh_until }
  if (row.access_until - 600000 > at.now) return now
  const lost = async () => { await db.batch([db.q(`UPDATE connection SET grant_state='expired',mode=CASE WHEN mode IN ('read','shadow','limited','monitored') THEN 'paused' ELSE mode END,version=version+1,last_error='grant expired' WHERE ${same}`, c.entity, c.namespace, c.shop)]); throw new Fail('GRANT_EXPIRED') }
  if (row.refresh_until <= at.now) return lost()
  const lease = secret(8), mine = await db.one(`UPDATE channel_grant SET lease=?,lease_until=? WHERE ${same} AND version=? AND COALESCE(lease_until,0)<=? RETURNING version`, lease, at.now + 30000, c.entity, c.namespace, c.shop, row.version, at.now)
  if (!mine) { if (row.access_until > at.now) return now; throw new Busy('grant is being renewed') }
  let g: Grant
  try { g = await renew(now) } catch (e) {
    await db.batch([db.q(`UPDATE channel_grant SET lease=NULL,lease_until=NULL WHERE ${same} AND lease=?`, c.entity, c.namespace, c.shop, lease)])
    if (e instanceof Fail && row.access_until <= at.now) return lost(); if (row.access_until > at.now) return now; throw e
  }
  // For some marketplaces the permission ends with its token. The connection test wrote that day down, so a renewed token moves it, or a shop that works would stop on the old day.
  await db.batch([await keep(at, c, g), db.q(`UPDATE connection SET grant_expires=? WHERE ${same} AND grant_state='verified' AND grant_expires=?`, g.refreshUntil, c.entity, c.namespace, c.shop, row.refresh_until)]); return { access: g.access, cipher: g.cipher ?? '', ref: g.ref, refreshUntil: g.refreshUntil }
}
