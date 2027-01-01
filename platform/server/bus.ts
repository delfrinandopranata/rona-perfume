// Every staff change goes through run(): access, validation, replay, dual control, guarded batch, audit.
import { Db, Fail, canonical, need, newId, obj, sha, translate, localDay } from './core.ts'
import type { Check, Env, Row, Stmt } from './core.ts'

export type Role = 'owner' | 'admin' | 'manager' | 'cashier' | 'adviser' | 'warehouse' | 'buyer' | 'finance' | 'safety' | 'marketing' | 'channels' | 'care' | 'studio'
export const roles: Role[] = ['owner', 'admin', 'manager', 'cashier', 'adviser', 'warehouse', 'buyer', 'finance', 'safety', 'marketing', 'channels', 'care', 'studio']
export interface Actor { staff: string; person: string; name: string; entity: string; market: 'ID' | 'MY'; currency: string; grants: { role: Role; location: string }[]; session: string; stepUp: number; lang: number }

export class Ctx {
  env: Env; db: Db; actor: Actor; now: number; stmts: Stmt[] = []; object = ''; revision?: number; detail: Row = {}; /** Joins the audit rows of one request. */ correlation = newId('rq')
  constructor(env: Env, actor: Actor, now: number) { this.env = env; this.db = new Db(env.DB); this.actor = actor; this.now = now }
  get entity() { return this.actor.entity }
  add(sql: string, ...args: any[]) { this.stmts.push(this.db.q(sql, ...args)); return this }
  guard(code: string, condition: string, ...args: any[]) { this.stmts.push(this.db.guard(code, condition, ...args)); return this }
  has(...want: Role[]) { return this.actor.grants.some(g => want.includes(g.role)) }
  /** Which locations a role covers. null means every location in the entity. */
  places(...want: Role[]) { const g = this.actor.grants.filter(x => want.includes(x.role)); return g.some(x => x.location === '*') ? null : g.map(x => x.location) }
  /** True when one of the roles is held for the whole company, not for named stores. */
  wide(...want: Role[]) { return this.places(...want) === null }
  /** True when one of the roles is held at this location. A role in another store does not count. */
  near(location: string, ...want: Role[]) { const p = this.places(...want); return p === null || p.includes(location) }
  /** True when the roles reach every place that `base` opens, so an extra column never shows a store where the person lacks the role. */
  covers(want: Role[], base: Role[]) { const p = this.places(...want), b = this.places(...base); return p === null || (b !== null && b.every(x => p.includes(x))) }
  at(location: string, ...want: Role[]) { const p = this.places(...want); need(p === null || p.includes(location), 'LOCATION', 403) }
  async location(id: string) { return this.db.must('LOCATION', "SELECT * FROM location WHERE id=? AND entity=? AND state='active'", id, this.entity) }
  /** The business day there. A store that closed still has one, because its old orders can be refunded. */
  async day(location: string, at = this.now) { return localDay((await this.db.must('LOCATION', 'SELECT tz FROM location WHERE id=? AND entity=?', location, this.entity)).tz, at) }
  /** Allocate the next document number inside the batch and read it back with number(). */
  number(kind: string) { return this.add('INSERT INTO counter(entity,kind,n) VALUES(?,?,1) ON CONFLICT(entity,kind) DO UPDATE SET n=n+1', this.entity, kind) }
}
export const numberSql = (prefix: string) => `(SELECT '${prefix}-'||printf('%06d',n) FROM counter WHERE entity=? AND kind='${prefix}')`

export interface Command {
  roles: Role[]; input: Record<string, Check>
  /** Needs a fresh authenticator code. */
  step?: boolean
  /** When it returns roles, a different person holding one of them must approve this exact input. */
  dual?: (c: Ctx, i: Row) => Role[] | null | Promise<Role[] | null>
  /** Changes something every store shares, so a role limited to one store is not enough. With 'asker' the second person may still be from one store. */
  wide?: boolean | 'asker'
  /** Returns the location the caller must be allowed to act in. */
  place?: (i: Row, c: Ctx) => string | undefined | Promise<string | undefined>
  /** Fields with words about a customer. An erasure takes them out of the records, but the trail keeps everything, so it never gets them. */
  quiet?: string[] | ((i: Row) => string[])
  run: (c: Ctx, i: Row) => Promise<Row | void>
}
export const registry: Record<string, Command> = Object.create(null)
export const define = (commands: Record<string, Command>) => { for (const k of Object.keys(commands)) { if (registry[k]) throw Error('Command twice: ' + k); registry[k] = commands[k] } }

const privateKeys = /secret|token|buyer|key|code|contact|phone|email|address|recipient|health|totp|csv|name$/i
/** Contact details typed into a free-text reason stay out of the trail. */
export const scrub = (t: string) => t.replace(/[^\s@<>,;]+@[^\s@<>,;]+\.\w+/g, '[email]').replace(/(?:\+\d{1,3}|\b0[18])[\d ().-]{7,}\d/g, '[phone]')
export function redact(v: any): any {
  if (Array.isArray(v)) return v.length > 20 ? `[${v.length}]` : v.map(redact)
  if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, privateKeys.test(k) ? '[redacted]' : redact(x)]))
  return typeof v === 'string' ? scrub(v.length > 160 ? v.slice(0, 160) + '…' : v) : v
}
/** What the trail and a request for a second person say of the input. */
function logged(op: string, input: Row) {
  const q = registry[op].quiet, keys = typeof q === 'function' ? q(input) : q ?? [], hush = (o: Row) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, keys.includes(k) && v ? '[redacted]' : v]))
  return redact(keys.length ? { ...hush(input), ...(input.data ? { data: hush(input.data) } : {}) } : input)
}
/** The trail's reason column follows the same rule: words that a command keeps quiet stay out of it. */
const reasonIn = (op: string, input: Row) => { const q = registry[op].quiet, keys = typeof q === 'function' ? q(input) : q ?? [], k = input.reason === undefined || input.reason === null ? 'note' : 'reason'; return keys.includes(k) && input[k] ? '[redacted]' : scrub(String(input[k] ?? '')).slice(0, 300) }

export async function run(env: Env, actor: Actor, op: string, raw: any, key: string, now = Date.now(), approval?: Row): Promise<Row> {
  const cmd = registry[op]
  need(cmd, 'UNKNOWN_COMMAND', 404)
  need(typeof key === 'string' && /^[\w-]{12,80}$/.test(key), 'IDEMPOTENCY_KEY', 400)
  need(actor.grants.some(g => cmd.roles.includes(g.role)), 'FORBIDDEN', 403)
  const input = obj(cmd.input)(raw, '')
  const c = new Ctx(env, actor, now)
  if (cmd.wide) need(c.wide(...cmd.roles), 'COMPANY_ONLY', 403)
  if (cmd.place && !approval) { const where = await cmd.place(input, c); if (where) c.at(where, ...cmd.roles) }
  const digest = await sha(op + canonical(input))
  const scope = actor.entity + ':' + actor.person
  const prior = async () => {
    const row = await c.db.one('SELECT digest,result FROM idem WHERE scope=? AND op=? AND k=?', scope, op, key)
    if (row) { need(row.digest !== stopped, 'STOPPED'); need(row.digest === digest, 'REPLAY_CHANGED') }
    return row ? { ...JSON.parse(row.result), replay: true } : null
  }
  const before = await prior()
  if (before) return before
  need(!cmd.step || approval || actor.stepUp > now, 'STEP_UP', 403)
  // The same request can arrive twice at once. Whatever stops the second one, the answer of the first is the right answer.
  const again = async (e: unknown) => { const won = e instanceof Fail ? await prior() : null; if (won) return won; throw e }
  if (cmd.dual && !approval) try {
    const approvers = await cmd.dual(c, input)
    if (approvers) { await fresh(c, op, input); await trial(new Ctx(env, actor, now), cmd, input); return await ask(c, op, input, digest, key, approvers, scope) }
  } catch (e) { return again(e) }
  let result: Row
  try { result = (await cmd.run(c, input)) ?? {} } catch (e) { return again(e) }
  if (!approval) c.stmts.unshift(c.db.guard('SESSION', "EXISTS(SELECT 1 FROM session s JOIN staff t ON t.id=s.staff JOIN entity e ON e.id=t.entity WHERE s.hash=? AND s.revoked=0 AND s.expires>? AND t.state='active' AND e.state='active')", actor.session, now))
  c.add('INSERT INTO idem(scope,op,k,digest,result,at) VALUES(?,?,?,?,?,?)', scope, op, key, digest, JSON.stringify(result), now)
  c.add('INSERT INTO audit(id,at,entity,person,op,correlation,object,reason,revision,detail) VALUES(?,?,?,?,?,?,?,?,?,?)', newId('a'), now, actor.entity, actor.person, op, c.correlation, c.object || String(input.id ?? result.id ?? ''),
    reasonIn(op, input), c.revision ?? null, JSON.stringify({ input: logged(op, input), ...redact(c.detail), ...(approval ? { approval: approval.id, approver: approval.by } : {}) }))
  try { await c.db.batch(c.stmts) } catch (e) { return again(translate(e)) }
  return result
}

/** Marks a key that its sender gave up on. No input has this digest, so a request that still arrives late is refused. */
const stopped = 'stopped'
/** Answers whether a change whose reply got lost was saved. One that was not is closed for good, so 'not saved' stays true. */
export async function settle(env: Env, actor: Actor, op: unknown, key: unknown, now = Date.now()): Promise<Row> {
  need(typeof op === 'string' && registry[op], 'UNKNOWN_COMMAND', 404); need(typeof key === 'string' && /^[\w-]{12,80}$/.test(key), 'IDEMPOTENCY_KEY', 400)
  const db = new Db(env.DB), scope = actor.entity + ':' + actor.person
  await db.batch([db.q('INSERT INTO idem(scope,op,k,digest,result,at) VALUES(?,?,?,?,?,?) ON CONFLICT DO NOTHING', scope, op, key, stopped, '{}', now)])
  const row = (await db.one('SELECT digest,result FROM idem WHERE scope=? AND op=? AND k=?', scope, op, key))!
  return row.digest === stopped ? { saved: false } : { saved: true, result: JSON.parse(row.result) }
}

/** What somebody wrote to explain a change. Other words for it do not make it another change. */
const wordy = ['reason', 'evidence', 'preventive', 'note'], bare = (i: Row) => canonical(Object.fromEntries(Object.entries(i).filter(([k]) => !wordy.includes(k))))
/** The same thing is not asked for again while it waits, or two people could agree to it twice. */
async function fresh(c: Ctx, op: string, input: Row) {
  const same = bare(input), open = await c.db.all("SELECT input FROM approval WHERE entity=? AND state='pending' AND op=? AND object=? AND expires>?", c.entity, op, String(input.id ?? ''), c.now)
  need(!open.some(x => bare(JSON.parse(x.input)) === same), 'ASKED')
}

/** Ends every trial. Nobody reads it, so it has no words. */
const over = 'TRIAL'
/** Runs a change up to its last line and takes all of it back. A change that can't work is refused to the person who asks, before a second one spends time on it. It is checked again when that person agrees. */
async function trial(c: Ctx, cmd: Command, input: Row) {
  await cmd.run(c, input)
  try { await c.db.batch([...c.stmts, c.db.guard(over, '0')]) } catch (e) { if (!(e instanceof Fail && e.code === over)) throw e }
}

async function ask(c: Ctx, op: string, input: Row, digest: string, key: string, approvers: Role[], scope: string) {
  const id = newId('ap'), result = { pending: id, approvers }
  const place = await registry[op].place?.(input, c)
  await c.db.batch([
    c.db.guard('ASKED', "NOT EXISTS(SELECT 1 FROM approval WHERE entity=? AND state='pending' AND digest=? AND expires>?)", c.entity, digest, c.now),
    c.db.q("INSERT INTO approval(id,entity,op,object,digest,input,summary,requester,requester_staff,state,created,expires) VALUES(?,?,?,?,?,?,?,?,?,'pending',?,?)", id, c.entity, op, String(input.id ?? ''), digest, JSON.stringify(input),
      JSON.stringify({ approvers, place, input: logged(op, input) }), c.actor.person, c.actor.staff, c.now, c.now + 3 * 86400000),
    c.db.q('INSERT INTO idem(scope,op,k,digest,result,at) VALUES(?,?,?,?,?,?)', scope, op, key, digest, JSON.stringify(result), c.now),
    c.db.q('INSERT INTO audit(id,at,entity,person,op,correlation,object,reason,detail) VALUES(?,?,?,?,?,?,?,?,?)', newId('a'), c.now, c.entity, c.actor.person, 'approval.request', id, id, op, JSON.stringify({ input: logged(op, input) }))
  ])
  return result
}

const s200: Check = (v, p) => { if (typeof v !== 'string' || !v.trim() || v.length > 300) throw new Fail('INPUT', 400, { field: p }); return v.trim() }
define({
  /** Whoever asked takes the request back. It is kept as refused with no approver, because nobody answered it. */
  'approval.withdraw': {
    roles, input: { id: s200 },
    async run(c, i) {
      const a = await c.db.must('APPROVAL', 'SELECT * FROM approval WHERE id=? AND entity=?', i.id, c.entity)
      need(a.requester === c.actor.person, 'NOT_YOURS', 403); need(a.state === 'pending' && a.expires > c.now, 'APPROVAL_CLOSED'); c.object = c.correlation = a.id
      c.guard('APPROVAL_CLOSED', "EXISTS(SELECT 1 FROM approval WHERE id=? AND state='pending')", a.id).add("UPDATE approval SET state='rejected' WHERE id=?", a.id); return { id: a.id, state: 'withdrawn' }
    }
  },
  'approval.decide': {
    roles: ['owner', 'admin', 'manager', 'finance', 'safety', 'buyer', 'studio', 'channels'], step: true,
    input: { id: s200, accept: (v, p) => { if (typeof v !== 'boolean') throw new Fail('INPUT', 400, { field: p }); return v }, reason: s200 },
    async run(c, i) {
      const a = await c.db.must('APPROVAL', 'SELECT * FROM approval WHERE id=? AND entity=?', i.id, c.entity)
      need(a.state === 'pending' && a.expires > c.now, 'APPROVAL_CLOSED')
      need(a.requester !== c.actor.person, 'SELF_APPROVAL', 403)
      const ask = JSON.parse(a.summary) as { approvers: Role[]; place?: string }; need(c.has(...ask.approvers), 'FORBIDDEN', 403); if (ask.place && ask.place !== '*') c.at(ask.place, ...ask.approvers)
      need(registry[a.op].wide !== true || c.wide(...ask.approvers), 'COMPANY_ONLY', 403)
      c.object = c.correlation = a.id
      c.guard('APPROVAL_CLOSED', "EXISTS(SELECT 1 FROM approval WHERE id=? AND state='pending' AND digest=?)", a.id, a.digest)
      if (!i.accept) { c.add("UPDATE approval SET state='rejected',approver=? WHERE id=?", c.actor.person, a.id); return { id: a.id, state: 'rejected' } }
      // Execute the exact stored input as the requester. Their access is checked again now.
      const who = await loadActor(c.db, a.requester_staff)
      need(who, 'REQUESTER_REVOKED', 403)
      const input = JSON.parse(a.input)
      need(await sha(a.op + canonical(input)) === a.digest, 'APPROVAL_CHANGED')
      const cmd = registry[a.op], inner = new Ctx(c.env, who, c.now)
      need(who.grants.some(g => cmd.roles.includes(g.role)), 'REQUESTER_REVOKED', 403)
      need(!cmd.wide || inner.wide(...cmd.roles), 'REQUESTER_REVOKED', 403)
      const where = await cmd.place?.(input, inner); need(!where || inner.near(where, ...cmd.roles), 'REQUESTER_REVOKED', 403)
      const result = (await cmd.run(inner, input)) ?? {}
      c.stmts.push(...inner.stmts)
      c.add("UPDATE approval SET state='used',approver=?,result=? WHERE id=?", c.actor.person, JSON.stringify(result), a.id)
      c.add('INSERT INTO audit(id,at,entity,person,op,correlation,object,reason,revision,detail) VALUES(?,?,?,?,?,?,?,?,?,?)', newId('a'), c.now, c.entity, a.requester, a.op, a.id, inner.object || String(input.id ?? result.id ?? ''), reasonIn(a.op, input), inner.revision ?? null,
        JSON.stringify({ input: logged(a.op, input), approval: a.id, approver: c.actor.person }))
      return { id: a.id, state: 'used', result }
    }
  }
})

export async function loadActor(db: Db, staff: string, session = '', stepUp = 0): Promise<Actor | null> {
  const t = await db.one("SELECT t.*,e.market,e.currency FROM staff t JOIN entity e ON e.id=t.entity WHERE t.id=? AND t.state='active' AND e.state='active'", staff)
  if (!t) return null
  const grants = await db.all('SELECT role,location FROM staff_grant WHERE staff=?', staff) as Actor['grants']
  return { staff: t.id, person: t.person, name: t.name, entity: t.entity, market: t.market, currency: t.currency, grants, session, stepUp, lang: t.lang }
}
