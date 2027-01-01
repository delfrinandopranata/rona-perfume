// Staff sign-in: a generated high-entropy access key plus an authenticator code.
// Generated keys carry 160 bits, so one SHA-256 is enough and stays inside the 10 ms Free CPU limit. Human-chosen passwords are never accepted.
import { Db, Fail, id, int, list, mac, need, newId, oneOf, opt, s, seal, secret, sha, unseal, DAY } from './core.ts'
import type { Env, Row } from './core.ts'
import { define, loadActor, roles } from './bus.ts'
import type { Actor, Ctx } from './bus.ts'
import { leave } from './commands/roster.ts'

const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'
export function base32(bytes: Uint8Array) { let bits = 0, v = 0, out = ''; for (const b of bytes) { v = (v << 8) | b; bits += 8; while (bits >= 5) { out += alphabet[(v >>> (bits - 5)) & 31]; bits -= 5 } v &= 255 } if (bits) out += alphabet[(v << (5 - bits)) & 31]; return out }
function unbase32(t: string) { let bits = 0, v = 0; const out: number[] = []; for (const ch of t) { v = (v << 5) | alphabet.indexOf(ch); bits += 5; if (bits >= 8) { out.push((v >>> (bits - 8)) & 255); bits -= 8 } v &= 255 } return new Uint8Array(out) }
export async function totp(secret32: string, step: number) {
  const key = await crypto.subtle.importKey('raw', unbase32(secret32), { name: 'HMAC', hash: 'SHA-1' }, false, ['sign'])
  const msg = new DataView(new ArrayBuffer(8)); msg.setUint32(0, Math.floor(step / 2 ** 32)); msg.setUint32(4, step >>> 0)
  const h = new Uint8Array(await crypto.subtle.sign('HMAC', key, msg.buffer)), o = h[19] & 15
  return String((((h[o] & 127) << 24) | (h[o + 1] << 16) | (h[o + 2] << 8) | h[o + 3]) % 1000000).padStart(6, '0')
}
async function matchStep(secret32: string, code: string, after: number, now: number) {
  const step = Math.floor(now / 30000)
  for (const t of [step, step - 1, step + 1]) if (t > after && await totp(secret32, t) === code) return t
  return 0
}
export async function throttle(db: Db, k: string, limit: number, windowMs: number, now: number) {
  const bucket = Math.floor(now / windowMs)
  const r = await db.one('INSERT INTO throttle(k,bucket,n) VALUES(?,?,1) ON CONFLICT(k) DO UPDATE SET n=CASE WHEN bucket=excluded.bucket THEN n+1 ELSE 1 END,bucket=excluded.bucket RETURNING n', k, bucket)
  need(r!.n <= limit, 'SLOW_DOWN', 429)
}
const SESSION = 10 * 3600000, IDLE = 45 * 60000

/** Sign-in fields come straight from the network: anything but text counts as empty. */
const text = (v: unknown) => typeof v === 'string' ? v : ''
export async function enrol(env: Env, body: Row, now: number) {
  const db = new Db(env.DB), hash = await sha(text(body.invite))
  const inv = await db.one('SELECT i.*,t.handle FROM invite i JOIN staff t ON t.id=i.staff WHERE i.hash=? AND i.used=0 AND i.expires>?', hash, now)
  need(inv, 'INVITE', 403)
  if (!body.code) {
    // First step: show a new authenticator secret. It becomes effective only after a matching code.
    const s32 = base32(crypto.getRandomValues(new Uint8Array(20)))
    await db.batch([db.q("UPDATE staff SET totp=?,totp_last=0 WHERE id=? AND state IN ('invited','recovering')", await seal(env, 'totp', s32), inv.staff)])
    return { handle: inv.handle, secret: s32, uri: `otpauth://totp/RONA:${encodeURIComponent(inv.handle)}?secret=${s32}&issuer=RONA` }
  }
  const t = await db.must('INVITE', 'SELECT * FROM staff WHERE id=?', inv.staff)
  need(t.totp, 'INVITE', 403)
  const step = await matchStep(await unseal(env, 'totp', t.totp), text(body.code), t.totp_last, now)
  need(step, 'CODE', 403)
  const key = secret(20), recovery = secret(20)
  await db.batch([
    db.guard('INVITE', 'EXISTS(SELECT 1 FROM invite WHERE hash=? AND used=0)', hash),
    db.q('UPDATE invite SET used=1 WHERE staff=?', inv.staff),
    db.q("UPDATE staff SET state='active',key_hash=?,recovery_hash=?,totp_last=?,factor_at=? WHERE id=?", await sha(key), await sha(recovery), step, now, inv.staff),
    db.q('INSERT INTO audit(id,at,entity,person,op,object) VALUES(?,?,?,?,?,?)', newId('a'), now, t.entity, t.person, 'staff.enrolled', t.id)
  ])
  return { handle: t.handle, key, recovery }
}
export async function login(env: Env, body: Row, ip: string, now: number) {
  const db = new Db(env.DB), handle = text(body.handle).toLowerCase().slice(0, 60)
  await throttle(db, 'login:' + await mac(env, 'ip', ip), 30, 15 * 60000, now)
  const t = await db.one('SELECT * FROM staff WHERE handle=?', handle)
  const keyOk = same2(await sha(text(body.key)), t?.key_hash ?? '0'.repeat(64))
  // Wrong keys count against the name, and wrong codes against the account. A stranger who knows a name cannot lock its owner out.
  await throttle(db, keyOk ? 'code:' + t!.id : 'login:' + handle, 8, 15 * 60000, now)
  const step = t?.totp && t.state === 'active' ? await matchStep(await unseal(env, 'totp', t.totp), text(body.code), t.totp_last, now) : 0
  if (!keyOk || !step) throw new Fail('SIGN_IN', 403)
  const token = secret(32), hash = await sha(token)
  await db.batch([
    db.guard('SIGN_IN', "EXISTS(SELECT 1 FROM staff WHERE id=? AND state='active' AND totp_last<?)", t!.id, step),
    db.q('UPDATE staff SET totp_last=? WHERE id=?', step, t!.id),
    db.q('INSERT INTO session(hash,staff,created,expires,seen) VALUES(?,?,?,?,?)', hash, t!.id, now, now + SESSION, now),
    db.q('INSERT INTO audit(id,at,entity,person,op,object) VALUES(?,?,?,?,?,?)', newId('a'), now, t!.entity, t!.person, 'session.start', t!.id)
  ])
  return token
}
const same2 = (a: string, b: string) => { let d = 0; for (let i = 0; i < 64; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i); return d === 0 }
/** A recovery code works once. It ends every session and leaves the account unusable until a new factor is enrolled. */
export async function recover(env: Env, body: Row, ip: string, now: number) {
  const db = new Db(env.DB)
  await throttle(db, 'recover:' + await mac(env, 'ip', ip), 5, 3600000, now)
  const h = await sha(text(body.recovery)), t = await db.one("SELECT * FROM staff WHERE handle=? AND recovery_hash=? AND state='active'", text(body.handle).toLowerCase(), h)
  need(t, 'RECOVERY', 403)
  const invite = secret(24)
  await db.batch([
    db.guard('RECOVERY', 'EXISTS(SELECT 1 FROM staff WHERE id=? AND recovery_hash=?)', t.id, h),
    db.q("UPDATE staff SET state='recovering',key_hash=NULL,totp=NULL,recovery_hash=NULL WHERE id=?", t.id),
    db.q('UPDATE session SET revoked=1 WHERE staff=?', t.id),
    db.q('INSERT INTO invite(hash,staff,expires) VALUES(?,?,?)', await sha(invite), t.id, now + 3600000),
    db.q('INSERT INTO audit(id,at,entity,person,op,object) VALUES(?,?,?,?,?,?)', newId('a'), now, t.entity, t.person, 'staff.recovered', t.id)
  ])
  return { invite }
}
export async function session(env: Env, token: string | null, now: number): Promise<Actor | null> {
  if (!token) return null
  const db = new Db(env.DB), hash = await sha(token)
  const x = await db.one('SELECT * FROM session WHERE hash=? AND revoked=0 AND expires>? AND seen>?', hash, now, now - IDLE)
  if (!x) return null
  if (now - x.seen > 5 * 60000) await db.batch([db.q('UPDATE session SET seen=? WHERE hash=?', now, hash)])
  return loadActor(db, x.staff, hash, x.step_up)
}
export async function logout(env: Env, actor: Actor) { const db = new Db(env.DB); await db.batch([db.q('UPDATE session SET revoked=1 WHERE hash=?', actor.session), db.q('DELETE FROM push_device WHERE session=?', actor.session)]) }
export async function stepUp(env: Env, actor: Actor, code: string, now: number) {
  const db = new Db(env.DB); await throttle(db, 'step:' + actor.staff, 8, 15 * 60000, now)
  const t = await db.must('STAFF', 'SELECT * FROM staff WHERE id=?', actor.staff)
  const step = await matchStep(await unseal(env, 'totp', t.totp), text(code), t.totp_last, now)
  need(step, 'CODE', 403)
  await db.batch([db.guard('CODE', 'EXISTS(SELECT 1 FROM staff WHERE id=? AND totp_last<?)', actor.staff, step), db.q('UPDATE staff SET totp_last=? WHERE id=?', step, actor.staff), db.q('UPDATE session SET step_up=? WHERE hash=?', now + 5 * 60000, actor.session)])
  return { until: now + 5 * 60000 }
}

/** Stands after the change in the same batch, so two owners who remove each other at once can't both succeed. */
const anOwner = (c: Ctx) => c.guard('LAST_OWNER', "EXISTS(SELECT 1 FROM staff t JOIN staff_grant g ON g.staff=t.id WHERE t.entity=? AND t.state='active' AND g.role='owner' AND g.location='*')", c.entity)
const grantShape = list((v, p) => { const [r, l = '*'] = String(v).split('@'); if (!roles.includes(r as any)) throw new Fail('INPUT', 400, { field: p }); return { role: r, location: l } }, 20, 1)
define({
  'staff.invite': {
    roles: ['owner', 'admin'], wide: true, step: true, input: { person: opt(id), handle: s(40, 3), name: s(80), grants: grantShape },
    async run(c, i) {
      need(c.has('owner') || !i.grants.some((g: Row) => g.role === 'owner' || g.role === 'admin'), 'FORBIDDEN', 403)
      for (const g of i.grants) if (g.location !== '*') await c.location(g.location)
      const sid = newId('st'), invite = secret(24)
      // A known person keeps one identity across logins, so dual control compares people and not accounts.
      if (i.person) await c.db.must('PERSON', 'SELECT 1 FROM staff WHERE person=? AND entity=?', i.person, c.entity)
      c.add("INSERT INTO staff(id,person,entity,handle,name,state) VALUES(?,?,?,?,?,'invited')", sid, i.person ?? newId('pe'), c.entity, i.handle.toLowerCase(), i.name)
      for (const g of i.grants) c.add('INSERT INTO staff_grant(staff,role,location) VALUES(?,?,?)', sid, g.role, g.location)
      c.add('INSERT INTO invite(hash,staff,expires) VALUES(?,?,?)', await sha(invite), sid, c.now + 2 * DAY)
      c.object = sid
      // The raw link is derived again on replay from the same request only by issuing a new invite. It is never stored.
      once.set(sid, invite)
      return { id: sid }
    }
  },
  // An invitation runs out after two days and a recovery link after an hour. The account and its access stay, so only the link is made again.
  'staff.link': {
    roles: ['owner', 'admin'], wide: true, step: true, input: { id },
    async run(c, i) {
      const t = await c.db.must('STAFF', 'SELECT * FROM staff WHERE id=? AND entity=?', i.id, c.entity); need(t.person !== c.actor.person, 'SELF_LINK', 403)
      need(c.has('owner') || !await c.db.one("SELECT 1 FROM staff_grant WHERE staff=? AND role IN ('owner','admin')", i.id), 'FORBIDDEN', 403); need(['invited', 'recovering'].includes(t.state), 'NO_LINK')
      const invite = secret(24), link = newId('ln')
      c.guard('NO_LINK', 'EXISTS(SELECT 1 FROM staff WHERE id=? AND state=?)', t.id, t.state)
      c.add('UPDATE invite SET used=1 WHERE staff=? AND used=0', t.id).add('INSERT INTO invite(hash,staff,expires) VALUES(?,?,?)', await sha(invite), t.id, c.now + (t.state === 'invited' ? 2 * DAY : 3600000))
      once.set(link, invite); return { id: t.id, link }
    }
  },
  'staff.suspend': {
    roles: ['owner', 'admin'], wide: true, step: true, input: { id, reason: s() },
    async run(c, i) {
      const t = await c.db.must('STAFF', 'SELECT * FROM staff WHERE id=? AND entity=?', i.id, c.entity)
      need(t.person !== c.actor.person, 'SELF', 403); const owns = await c.db.one("SELECT 1 FROM staff_grant WHERE staff=? AND role='owner'", i.id); need(c.has('owner') || !owns, 'FORBIDDEN', 403)
      c.add("UPDATE staff SET state='suspended',key_hash=NULL WHERE id=?", i.id).add('UPDATE session SET revoked=1 WHERE staff=?', i.id).add('UPDATE invite SET used=1 WHERE staff=?', i.id); leave(c, i.id)
      if (owns) anOwner(c)
      return { id: i.id }
    }
  },
  'staff.grants': {
    roles: ['owner'], wide: true, step: true, input: { id, grants: grantShape, reason: s() },
    async run(c, i) {
      await c.db.must('STAFF', 'SELECT 1 FROM staff WHERE id=? AND entity=?', i.id, c.entity)
      // A role at a store that closed can stay, for its old orders, but nobody gets a new one there.
      const had = new Set((await c.db.all('SELECT role,location FROM staff_grant WHERE staff=?', i.id)).map(g => g.role + '@' + g.location)); for (const g of i.grants) if (g.location !== '*' && !had.has(g.role + '@' + g.location)) await c.location(g.location)
      c.add('DELETE FROM staff_grant WHERE staff=?', i.id)
      for (const g of i.grants) c.add('INSERT INTO staff_grant(staff,role,location) VALUES(?,?,?)', i.id, g.role, g.location)
      leave(c, i.id); anOwner(c); return { id: i.id }
    }
  },
  'entity.state': {
    roles: ['owner'], wide: true, step: true, input: { state: oneOf('suspended'), reason: s() },
    async run(c, i) { c.add('UPDATE entity SET state=? WHERE id=?', i.state, c.entity).add('UPDATE session SET revoked=1 WHERE staff IN (SELECT id FROM staff WHERE entity=?)', c.entity); c.object = c.entity }
  },
  'merchant.save': {
    roles: ['owner', 'finance'], wide: true, step: true, dual: () => ['owner', 'finance'], input: { kind: oneOf('cash', 'transfer', 'qris', 'duitnow'), label: s(80), reference: s(80), reason: s(), from: opt(int()) },
    async run(c, i) {
      const t = await c.db.must('STAFF', 'SELECT factor_at FROM staff WHERE id=?', c.actor.staff)
      need(t.factor_at, 'FACTOR', 403)
      const mid = newId('mc'); c.add("UPDATE merchant SET state='paused' WHERE entity=? AND kind=?", c.entity, i.kind)
      c.add("INSERT INTO merchant(id,entity,kind,label,reference,state) VALUES(?,?,?,?,?,'active')", mid, c.entity, i.kind, i.label, i.reference); return { id: mid }
    }
  }
})
/** Invitation secrets live only until the response is written. */
export const once = new Map<string, string>()
