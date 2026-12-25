// Free-plan pressure. Published limits were checked on 25 December 2026 and must be rechecked before each release.
import { Db, meter, need, oneOf, s } from './core.ts'
import type { Env, Row } from './core.ts'
import { define } from './bus.ts'
export const limits = { requests: 100000, rows_read: 5000000, rows_written: 100000, db_bytes: 500 * 1024 * 1024 }
export type Mode = 'NORMAL' | 'REVIEW' | 'PAUSE_BULK' | 'PRESERVE' | 'BLOCK'
export function modeFor(u: Row): Mode { const r = Math.max(...Object.entries(limits).map(([k, m]) => (u[k] ?? 0) / m)); return r >= 1 ? 'BLOCK' : r >= 0.9 ? 'PRESERVE' : r >= 0.75 ? 'PAUSE_BULK' : r >= 0.6 ? 'REVIEW' : 'NORMAL' }
const order: Mode[] = ['NORMAL', 'REVIEW', 'PAUSE_BULK', 'PRESERVE', 'BLOCK']
let cache = { at: 0, mode: 'NORMAL' as Mode, held: {} as Record<string, Mode> }
export const resetUsage = () => { cache = { at: 0, mode: 'NORMAL', held: {} }; meter.requests = meter.read = meter.written = 0; meter.since = 0 }
/** The stricter of what the Free allowance needs, what holds for every seller ('*', set by a restore) and what this seller chose. */
export async function currentMode(env: Env, now: number, entity = '*'): Promise<Mode> {
  if (now - cache.at >= 30000) await read(env, now)
  return order[Math.max(...[cache.mode, cache.held['*'], cache.held[entity]].map(m => order.indexOf(m ?? 'NORMAL')))]
}
/** Refuses new orders while checkout is paused. */
export async function selling(env: Env, now: number, entity: string) { need(!['PRESERVE', 'BLOCK'].includes(await currentMode(env, now, entity)), 'CHECKOUT_PAUSED', 503) }
async function read(env: Env, now: number) {
  const db = new Db(env.DB), u = await db.one('SELECT * FROM usage_day WHERE day=?', new Date(now).toISOString().slice(0, 10)), held = await db.all("SELECT entity,value FROM setting WHERE key='mode' AND value<>'AUTO'")
  cache = { at: now, mode: modeFor(u ?? {}), held: Object.fromEntries(held.map(x => [x.entity, x.value])) }
}
export async function flush(env: Env, now: number, force = false) {
  meter.requests++; meter.since ||= now
  if (!force && meter.requests < 40 && now - meter.since < 60000) return
  const m = { ...meter }; meter.requests = meter.read = meter.written = 0; meter.since = now
  await env.DB.prepare('INSERT INTO usage_day(day,requests,rows_read,rows_written,db_bytes) VALUES(?1,?2,?3,?4,?5) ON CONFLICT(day) DO UPDATE SET requests=requests+?2,rows_read=rows_read+?3,rows_written=rows_written+?4,db_bytes=max(db_bytes,?5)').bind(new Date(now).toISOString().slice(0, 10), m.requests, m.read, m.written + 1, m.bytes).run()
}
// A manager of one store may stop sales in an emergency. Starting them again takes someone who works for the whole company.
define({ 'ops.mode': { roles: ['owner', 'admin', 'manager'], step: true, input: { mode: oneOf('AUTO', 'PRESERVE', 'BLOCK'), reason: s() }, async run(c, i) { need(i.mode !== 'AUTO' || c.has('owner', 'admin'), 'FORBIDDEN', 403); need(i.mode !== 'AUTO' || c.wide('owner', 'admin'), 'COMPANY_ONLY', 403); c.object = 'mode'; c.add("INSERT INTO setting(entity,key,value) VALUES(?,'mode',?) ON CONFLICT(entity,key) DO UPDATE SET value=excluded.value", c.entity, i.mode); cache.at = 0 } } })
