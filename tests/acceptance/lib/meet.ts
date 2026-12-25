// Two people doing something at the same moment, at the worst moment: the first has read everything and is about to write when the second finishes.
import { run } from '../../../platform/server/bus.ts'
import { key } from './platform.ts'
import type { Rig, Row } from './platform.ts'

type Env = Rig['env']
export type Act = (env: Env, now: number) => Promise<any>
/** A staff action that can be paused. `at` is the clock of the person who does it. */
export const act = (r: Rig, m: 'ID' | 'MY', who: string, op: string, input: Row, k = key(), at?: number): Act => (env, now) => run(env, r.w[m].who[who], op, input, k, at ?? now)
/** The code of a refusal, or the result. Anything that is not a deliberate refusal is thrown. */
export const settle = async (p: Promise<any>) => p.then(x => ({ code: 'done', result: x as Row }), (e: any) => { if (typeof e?.code !== 'string' || typeof e?.status !== 'number') throw e; return { code: e.code as string, result: null as Row | null } })
/** Runs `first` up to its first write that `when` accepts, runs `second` from start to end, then lets `first` go on. */
export async function meet(r: Rig, first: Act, second: Act, when: (sql: string) => boolean = () => true) {
  let other: Awaited<ReturnType<typeof settle>> | undefined; const raw = r.env.DB as any, texts = new WeakMap<object, string>()
  const wrap = (s: any, sql: string): any => new Proxy(s, { get: (o, k) => k === 'bind' ? (...a: unknown[]) => { const b = o.bind(...a); texts.set(b, sql); return b } : typeof o[k] === 'function' ? o[k].bind(o) : o[k] })
  const DB = new Proxy(raw, { get: (o, k) => k === 'prepare' ? (sql: string) => wrap(o.prepare(sql), sql) : k === 'batch' ? async (list: any[]) => { if (!other && when(list.map(x => texts.get(x) ?? '').join('\n'))) other = await settle(second(r.env, r.now)); return o.batch(list) } : typeof o[k] === 'function' ? o[k].bind(o) : o[k] })
  const one = await settle(first({ ...r.env, DB }, r.now)); if (!other) throw Error('the first never came to its write, so the two did not meet: ' + one.code)
  return { first: one, second: other, codes: [one.code, other.code] }
}
/** Like `meet`, but `first` is stopped earlier: after it looked for an earlier answer and before it reads anything else. */
export async function meetEarly(r: Rig, first: Act, second: Act) {
  let other: Awaited<ReturnType<typeof settle>> | undefined, looked = false; const raw = r.env.DB as any
  const wrap = (s: any, sql: string): any => new Proxy(s, { get: (o, k) => k === 'bind' ? (...a: unknown[]) => wrap(o.bind(...a), sql) : k === 'all' ? async () => { if (looked && !other) other = await settle(second(r.env, r.now)); const x = await o.all(); if (/FROM idem/.test(sql)) looked = true; return x } : typeof o[k] === 'function' ? o[k].bind(o) : o[k] })
  // A batch needs the real statements, so each wrapper remembers its own.
  const real = new WeakMap<object, any>(), track = (s: any, sql: string): any => { const w = wrap(s, sql); real.set(w, s); return new Proxy(w, { get: (o, k) => k === 'bind' ? (...a: unknown[]) => { const b = s.bind(...a), x = wrap(b, sql); real.set(x, b); return x } : o[k] }) }
  const DB = new Proxy(raw, { get: (o, k) => k === 'prepare' ? (sql: string) => track(o.prepare(sql), sql) : k === 'batch' ? (list: any[]) => o.batch(list.map(x => real.get(x) ?? x)) : typeof o[k] === 'function' ? o[k].bind(o) : o[k] })
  const one = await settle(first({ ...r.env, DB }, r.now)); if (!other) throw Error('the two did not meet: ' + one.code)
  return { first: one, second: other, codes: [one.code, other.code] }
}
