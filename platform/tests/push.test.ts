// Messages to sleeping staff devices: who can have one, where it may go, what it carries and when a device is forgotten. No test talks to a push host.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { meter, sha } from '../server/core.ts'
import type { Row } from '../server/core.ts'
import * as auth from '../server/auth.ts'
import { handle } from '../server/index.ts'
import { tell } from '../server/push.ts'
import { currentMode } from '../server/usage.ts'
import { pushAddress, pushHosts } from '../server/vendors/push.ts'
import { net } from '../server/vendors/shared.ts'
import { checkPush, checkSource } from '../tools/gate.ts'
import { take } from '../tools/recovery.ts'
import { staff } from '../tools/seed.ts'
import { open } from './rig.ts'

type Rig = Awaited<ReturnType<typeof open>>
const real = net.fetch, site = 'https://rona.test', host = 'https://fcm.googleapis.com', from64 = (x: string) => new Uint8Array(Buffer.from(x, 'base64url'))
let sent: { url: string; init: RequestInit }[] = [], answer: (url: string) => Response | Promise<Response> = () => new Response(null, { status: 201 })
async function rig(f: (t: Rig, at: (n: string) => string) => Promise<void>, on = true) {
  const t = await open(); t.env.ORIGIN = site; sent = []; answer = () => new Response(null, { status: 201 }); net.fetch = async (url, init) => { sent.push({ url, init }); return answer(url) }
  try { if (on) await t.do('ID', 'owner', 'push.allow', { on: true, reason: 'Night orders' }); await f(t, n => `${host}/fcm/send/${n}`) } finally { net.fetch = real; await t.close() }
}
const refuses = (p: Promise<unknown>, code: string) => assert.rejects(p, (e: any) => (assert.equal(e.code, code), true))
const devices = async (t: Rig) => (await t.db.all('SELECT staff FROM push_device ORDER BY staff')).map(d => d.staff as string)
const join = (t: Rig, who: string, address: string) => t.do('ID', who, 'push.join', { address })
const paid = async (t: Rig, extra: Row = {}) => { const w = t.w.ID, x = await t.web('ID', [{ sku: w.sku.S01, qty: 1 }], extra); await t.pay('ID', x.o.id, x.q.total); return x.o.id as string }

test('off until the owner or a manager of the whole company allows it, and stopping it forgets every device', () => rig(async (t, at) => {
  assert.equal((await t.view('ID', 'warehouse', 'me')).push, null); await refuses(join(t, 'warehouse', at('a')), 'PUSH_OFF')
  for (const who of ['warehouse', 'cashier', 'finance']) await refuses(t.do('ID', who, 'push.allow', { on: true, reason: 'Please' }), 'FORBIDDEN')
  const w = t.w.ID; w.who.far = await staff(t.env, w.entity, 'far', [['manager', w.second!]], t.now); await refuses(t.do('ID', 'far', 'push.allow', { on: true, reason: 'My store' }), 'COMPANY_ONLY'); w.who.boss = await staff(t.env, w.entity, 'boss', [['manager']], t.now)
  delete t.env.ORIGIN; await refuses(t.do('ID', 'boss', 'push.allow', { on: true, reason: 'Night' }), 'TRANSPORT_UNAVAILABLE'); t.env.ORIGIN = site
  await t.do('ID', 'boss', 'push.allow', { on: true, reason: 'Night' }); const key = (await t.view('ID', 'warehouse', 'me')).push.key; assert.equal(from64(key).length, 65)
  await refuses(t.do('MY', 'warehouse', 'push.join', { address: at('my') }), 'PUSH_OFF'); await refuses(join(t, 'finance', at('f')), 'FORBIDDEN'); assert.equal((await t.view('ID', 'finance', 'me')).push, null)
  const { id } = await join(t, 'warehouse', at('a')); assert.deepEqual((await t.view('ID', 'warehouse', 'me')).push.devices, [id])
  await t.do('ID', 'owner', 'push.allow', { on: false, reason: 'Enough' }); assert.deepEqual(await devices(t), [])
  await t.do('ID', 'owner', 'push.allow', { on: true, reason: 'Again' }); assert.equal((await t.view('ID', 'warehouse', 'me')).push.key, key, 'one key, so devices stay valid')
}, false))
test('a paid web order wakes the devices that can pack it, with a signed message that carries nothing', () => rig(async (t, at) => {
  const w = t.w.ID; w.who.far = await staff(t.env, w.entity, 'far', [['warehouse', w.second!]], t.now)
  await join(t, 'warehouse', at('near')); await join(t, 'far', at('far')); const x = await t.web('ID', [{ sku: w.sku.S01, qty: 1 }])
  assert.equal(await tell(t.env, t.now, x.o.id), 0, 'nothing to pack before it is paid'); await t.pay('ID', x.o.id, x.q.total)
  assert.equal(await tell(t.env, t.now, x.o.id), 1); assert.deepEqual(sent.map(s => s.url), [at('near')]); const { init } = sent[0], h = init.headers as Record<string, string>
  assert.equal(init.body, undefined); assert.equal(init.method, 'POST'); assert.equal(init.redirect, 'manual'); assert(!JSON.stringify(sent).includes(x.o.id)); assert.deepEqual(Object.keys(h).sort(), ['authorization', 'topic', 'ttl', 'urgency'])
  const [, token, k] = /^vapid t=(\S+), k=(\S+)$/.exec(h.authorization)!, [a, b, s] = token.split('.'), claims = JSON.parse(Buffer.from(b, 'base64url').toString())
  assert.deepEqual(JSON.parse(Buffer.from(a, 'base64url').toString()), { typ: 'JWT', alg: 'ES256' }); assert.equal(claims.aud, host); assert.equal(claims.sub, site); assert(claims.exp * 1000 > t.now && claims.exp * 1000 < t.now + 86400000)
  const key = await crypto.subtle.importKey('raw', from64(k), { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify']); assert(await crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, key, from64(s), new TextEncoder().encode(`${a}.${b}`)))
  t.now += 3600000; await tell(t.env, t.now, await paid(t)); assert.equal((sent[1].init.headers as Record<string, string>).authorization, h.authorization, 'one pass serves for hours'); const n = sent.length
  await tell(t.env, t.now); assert.equal(sent.length, n, 'told once')
}))
test('a marketplace order is told in the next sweep, once, and a failed message is tried again until the device is given up', () => rig(async (t, at) => {
  await join(t, 'warehouse', at('a')); await tell(t.env, t.now); assert.equal(sent.length, 0, 'orders that were there already are not news')
  const import1 = async () => { t.now += 60000; const id = await paid(t); await t.db.batch([t.db.q("UPDATE orders SET pay='external',fulfil='marketplace' WHERE id=?", id)]) }
  await import1(); answer = () => new Response(null, { status: 503 }); assert.equal(await tell(t.env, t.now), 0); answer = () => { throw new Error('no line') }; assert.equal(await tell(t.env, t.now), 0); answer = () => new Response(null, { status: 201 })
  assert.equal(await tell(t.env, t.now), 1); assert.equal(await tell(t.env, t.now), 0); assert.equal((await t.db.one('SELECT fails FROM push_device'))!.fails, 0)
  await import1(); assert.deepEqual((await Promise.all([tell(t.env, t.now), tell(t.env, t.now)])).sort(), [0, 1], 'two sweeps at once tell it once')
  await import1(); answer = () => new Response(null, { status: 403 }); for (let i = 0; i < 10; i++) await tell(t.env, t.now); assert.deepEqual(await devices(t), [])
  await join(t, 'warehouse', at('b')); await import1(); answer = () => new Response(null, { status: 410 }); await tell(t.env, t.now); assert.deepEqual(await devices(t), [], 'the push host said it is gone')
}))
test('only the browsers\' own push hosts are ever called, checked when an address arrives and again before a message', () => rig(async (t, at) => {
  for (const bad of ['http://fcm.googleapis.com/x', 'https://fcm.googleapis.com:8443/x', Object.assign(new URL(host), { username: 'me' }).href, 'https://fcm.googleapis.com.evil.test/x', 'https://evil.test/fcm.googleapis.com', 'https://push.apple.com.evil.test/', 'https://evilpush.apple.com/x', 'https://push.apple.com/x', 'https://127.0.0.1/x', 'nonsense']) { assert.equal(pushAddress(bad), null, bad); await refuses(join(t, 'warehouse', bad), 'PUSH_HOST') }
  for (const ok of ['https://web.push.apple.com/Q', 'https://wns2-par02p.notify.windows.com/w/?token=x', 'https://updates.push.services.mozilla.com/wpush/v2/x']) assert(pushAddress(ok), ok)
  await join(t, 'warehouse', at('a')); const { seal } = await import('../server/core.ts'); await t.db.batch([t.db.q('UPDATE push_device SET address_enc=?', await seal(t.env, 'push', 'https://evil.test/x'))])
  await tell(t.env, t.now, await paid(t)); assert.equal(sent.length, 0); assert.deepEqual(await devices(t), [])
  assert.deepEqual(checkPush(pushHosts), []); assert.equal(checkPush([...pushHosts, 'evil.test']).length, 1); assert(checkSource('server/push.ts', "'https://fcm.googleapis.com'").length)
}))
test('a device is forgotten at sign-out, recovery, suspension and the loss of the role, and never outlives its session', () => rig(async (t, at) => {
  const w = t.w.ID, me = w.who.warehouse, again = async () => { await t.db.batch([t.db.q('UPDATE session SET revoked=0,expires=? WHERE hash=?', t.now + 3600000, me.session)]); await join(t, 'warehouse', at('a')); assert.equal((await devices(t)).length, 1) }
  const quiet = async (why: string) => { await tell(t.env, t.now, await paid(t)); assert.equal(sent.length, 0, why); assert.deepEqual(await devices(t), [], why) }
  await again(); await auth.logout(t.env, me); assert.deepEqual(await devices(t), []); await quiet('signed out')
  await again(); await t.db.batch([t.db.q('UPDATE session SET revoked=1 WHERE staff=?', me.staff)]); await quiet('recovered, which ends every session')
  await again(); await t.db.batch([t.db.q('UPDATE session SET expires=? WHERE hash=?', t.now, me.session)]); await quiet('the session ran out')
  await again(); await t.db.batch([t.db.q("UPDATE staff SET state='suspended' WHERE id=?", me.staff)]); await quiet('suspended'); await t.db.batch([t.db.q("UPDATE staff SET state='active' WHERE id=?", me.staff)])
  // A tablet that rests is not signed out: this is what the message is for.
  await again(); await t.db.batch([t.db.q('UPDATE session SET seen=0 WHERE hash=?', me.session)]); await tell(t.env, t.now, await paid(t)); assert.equal(sent.length, 1); sent = []
  await t.db.batch([t.db.q('DELETE FROM staff_grant WHERE staff=?', me.staff), t.db.q("INSERT INTO staff_grant(staff,role) VALUES(?,'finance')", me.staff)]); await quiet('lost the role')
}))
test('another person on the same device takes it over, one person keeps five devices, and only the owner of a device removes it', () => rig(async (t, at) => {
  const { warehouse, cashier } = t.w.ID.who; await join(t, 'warehouse', at('a')); await join(t, 'cashier', at('a')); assert.deepEqual(await devices(t), [cashier.staff])
  await t.do('ID', 'warehouse', 'push.leave', { address: at('a') }); assert.deepEqual(await devices(t), [cashier.staff]); await t.do('ID', 'cashier', 'push.leave', { address: at('a') }); assert.deepEqual(await devices(t), [])
  for (let i = 0; i < 8; i++) { t.now += 1000; await join(t, 'warehouse', at('n' + i)) } assert.deepEqual(await devices(t), Array(5).fill(warehouse.staff)); const last = await sha(at('n7')); assert(await t.db.one('SELECT 1 FROM push_device WHERE id=?', last)); assert(!await t.db.one('SELECT 1 FROM push_device WHERE id=?', await sha(at('n0'))))
}))
test('neither the address nor the private key reaches an answer, the log, the audit trail or a recovery copy', () => rig(async (t, at) => {
  await join(t, 'warehouse', at('very-secret')); const said: string[] = [], log = console.error; console.error = (...a) => { said.push(a.join(' ')) }
  try { answer = () => { throw new Error('refused ' + at('very-secret')) }; await tell(t.env, t.now, await paid(t)) } finally { console.error = log }
  const stored = JSON.stringify([said, await t.db.all('SELECT * FROM audit'), await t.db.all('SELECT * FROM idem'), await t.db.all('SELECT * FROM push_device'), await t.db.all('SELECT * FROM push_key'), await t.view('ID', 'warehouse', 'me')])
  assert(!stored.includes('very-secret')); assert(!/"d":|\\"d\\":/.test(stored)); const copy = JSON.stringify(await take(t.env.DB, t.now)); assert(!copy.includes('push_device') && !copy.includes('push_key') && !copy.includes('"key":"push"'), 'the restored company starts with messages off')
}))
test('over HTTP: the payment tells the store after the answer, buyers have no way in, and it costs one read while nobody asked', () => rig(async (t, at) => {
  const { secret } = await import('../server/core.ts'), token = secret(32), w = t.w.ID; await t.db.batch([t.db.q('INSERT INTO session(hash,staff,created,expires,seen,step_up) VALUES(?,?,?,?,?,?)', await sha(token), w.who.finance.staff, t.now, t.now + 3600000, t.now, 0)])
  const post = async (path: string, body: Row, cookie = '') => { const wait: Promise<unknown>[] = [], r = await handle(new Request(site + '/api/v1/' + path, { method: 'POST', body: JSON.stringify(body), headers: { 'content-type': 'application/json', origin: site, 'x-rona': '1', 'idempotency-key': 'key-for-push-1', cookie } }), t.env, t.now, p => wait.push(p)); await Promise.all(wait); return r }
  await refuses(post('staff/do/push.join', { address: at('buyer') }), 'SIGN_IN'); await currentMode(t.env, t.now); const was = meter.read; assert.equal(await tell(t.env, t.now), 0); assert(meter.read - was <= 1)
  await join(t, 'warehouse', at('a')); const x = await t.web('ID', [{ sku: w.sku.S01, qty: 1 }]), pay = { order: x.o.id, kind: 'transfer', amount: x.q.total, reference: 'HTTP-1', evidence: 'provider_confirmed' }, cookie = '__Host-rona=' + token
  assert.equal((await post('staff/do/tender.record', pay, cookie)).status, 200); assert.equal(sent.length, 1); await post('staff/do/tender.record', pay, cookie); assert.equal(sent.length, 1, 'a repeated request is not a second order')
}))
