// What a shop's connection means for the person running it: one state, one sentence and one next step. No screen code, so it is tested on its own.
type Row = Record<string, any>
export const ladder = ['fixture', 'read', 'shadow', 'limited', 'monitored'], live = ladder.slice(1), HOUR = 3600000
/** Shops are read about every 15 minutes. After two hours without an answer their stock and orders are unconfirmed. */
export const LATE = 2 * HOUR
export type Act = 'compare' | 'signin' | 'renew' | 'test' | 'keys' | 'contract' | 'held' | 'confirm' | 'mode' | 'none'
export interface Health { level: 'bad' | 'warn' | 'setup' | 'off' | 'good'; say: string; act: Act; to?: string; n?: number }
const order = { bad: 0, warn: 1, setup: 2, off: 3, good: 4 }

/** What still stands between a shop and reading its orders, in the order it has to be done. */
export function needs(x: Row, now: number): [Act, boolean][] {
  return x.missing === null ? [] : [['keys', !x.missing.length], ['contract', !!x.contract], ...(x.sign_in ? [['signin', x.renew_by > now && !['expired', 'revoked'].includes(x.grant_state)] as [Act, boolean]] : []), ['test', x.grant_state === 'verified' && x.grant_expires > now]]
}
const first = (x: Row, now: number, to: string): Pick<Health, 'act' | 'to'> => { const open = needs(x, now).find(([, ok]) => !ok); return open ? { act: open[0] } : { act: 'mode', to } }
/** The day on which the shop stops being read: the marketplace's own day, or that of a token that was not renewed. */
export const until = (x: Row): number | null => x.grant_state === 'verified' ? Math.min(x.grant_expires, x.renew_by ?? x.grant_expires) : x.renew_by
/** `byhand` counts the messages for this shop that a person has to look at in the seller centre. */
export function health(x: Row, now: number, byhand = 0): Health {
  if (x.stopped) return { level: 'bad', say: 'stopped', act: 'compare' }
  if (x.mode === 'disabled') return { level: 'off', say: 'off', act: 'mode', to: 'fixture' }
  if (x.mode === 'paused') return { level: 'bad', say: 'paused', ...x.missing === null ? { act: 'mode' as const, to: 'fixture' } : first(x, now, 'read') }
  const runs = live.includes(x.mode)
  if (runs && x.grant_state !== 'verified') return { level: 'bad', say: 'access', act: x.missing?.length ? 'keys' : needs(x, now).some(([k, ok]) => k === 'signin' && !ok) ? 'signin' : 'test' }
  const left = runs ? until(x)! - now : Infinity, ending: Health = x.sign_in ? { level: 'warn', say: 'renew', act: 'renew' } : { level: 'warn', say: 'recheck', act: 'test' }
  if (left < 3 * 24 * HOUR) return ending
  if (x.held) return { level: 'warn', say: 'held', act: 'held', n: x.held }
  if (runs && (!x.last_ok || now - x.last_ok > LATE)) return { level: 'bad', say: 'late', act: 'test' }
  if (byhand) return { level: 'warn', say: 'byhand', act: 'confirm', n: byhand }
  if (runs && x.last_error) return { level: 'warn', say: 'failed', act: 'none' }
  if (left < 14 * 24 * HOUR) return ending
  if (x.mode === 'fixture') return x.missing === null ? { level: 'good', say: 'files', act: 'none' } : { level: 'setup', say: 'files', ...first(x, now, 'read') }
  const next = ladder[ladder.indexOf(x.mode) + 1]
  return next ? { level: ['read', 'shadow'].includes(x.mode) ? 'setup' : 'good', say: x.mode, act: 'mode', to: next } : { level: 'good', say: 'monitored', act: 'none' }
}
export const urgent = (a: Health, b: Health) => order[a.level] - order[b.level]

export interface Risk { id: 'late' | 'due' | 'oversell' | 'held' | 'stock'; n: number }
/** Promises to buyers that may fail today, for the shops on screen. */
export function risks(x: Row, shown: Row[]): Risk[] {
  const ids = new Set(shown.map(c => c.id)), sum = (k: string) => (x.due as Row[]).filter(d => ids.has(d.connection)).reduce((a, d) => a + d[k], 0), all = shown.length === x.connections.length
  const out: Risk[] = [{ id: 'late', n: sum('late') }, { id: 'oversell', n: all ? x.oversell.length : 0 }, { id: 'due', n: sum('due') }, { id: 'held', n: shown.reduce((a, c) => a + c.held, 0) }, { id: 'stock', n: (x.outbox as Row[]).filter(b => ids.has(b.connection) && b.op === 'publishAllocation' && !['queued', 'leased'].includes(b.state)).length }]
  return out.filter(r => r.n > 0)
}
export const undated = (x: Row, shown: Row[]) => (x.due as Row[]).filter(d => shown.some(c => c.id === d.connection)).reduce((a, d) => a + d.undated, 0)
