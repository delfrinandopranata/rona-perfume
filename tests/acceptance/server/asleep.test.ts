// Messages to sleeping staff devices, tried from the outside: real commands, odd addresses, two people at once, a restored copy and the free plan's room.
import * as auth from '../../../platform/server/auth.ts'
import * as pub from '../../../platform/server/public.ts'
import { DAY } from '../../../platform/server/core.ts'
import { sweep } from '../../../platform/server/jobs.ts'
import { tell } from '../../../platform/server/push.ts'
import { currentMode } from '../../../platform/server/usage.ts'
import { views } from '../../../platform/server/views.ts'
import { net } from '../../../platform/server/vendors/shared.ts'
import { assert, check, hire, http, refusal } from '../lib/platform.ts'
import type { Rig, Row } from '../lib/platform.ts'
import { act, meet } from '../lib/meet.ts'

type M = 'ID' | 'MY'
const site = 'https://rona.test', fcm = 'https://fcm.googleapis.com/fcm/send/'
interface Hosts { calls: { url: string; init: RequestInit }[]; answer: (url: string) => Response | Promise<Response> }
/** Push hosts that only this test sees. */
async function hosts(r: Rig, f: (h: Hosts) => Promise<void>) { const real = net.fetch, h: Hosts = { calls: [], answer: () => new Response(null, { status: 201 }) }; (r.env as Row).ORIGIN = site; net.fetch = async (url: string, init: RequestInit) => { h.calls.push({ url, init }); return h.answer(url) }; try { await f(h) } finally { net.fetch = real } }
const allow = (r: Rig, m: M, on = true, who = 'owner') => r.do(m, who, 'push.allow', { on, reason: 'Night orders' }), join = (r: Rig, m: M, who: string, name = who) => r.do(m, who, 'push.join', { address: fcm + m + name })
const paid = async (r: Rig, m: M) => { const x = await r.web(m, [{ sku: r.w[m].sku.S01, qty: 1 }]); await r.pay(m, x.o.id, x.q.total); return x.o.id as string }, kept = async (r: Rig) => (await r.db.one('SELECT count(*) n FROM push_device'))!.n as number

for (const m of ['ID', 'MY'] as M[]) {
  const other = m === 'ID' ? 'MY' : 'ID'
  check('R006.3', `${m}: messages are off at first, only the owner or a company manager allows them, and only people who prepare orders may ask`, async r => hosts(r, async () => {
    const w = r.w[m], bad: string[] = [], may = ['warehouse', 'cashier', 'manager', 'adviser']; assert.equal(await r.db.one("SELECT 1 FROM setting WHERE key='push'"), null); for (const who of Object.keys(w.who)) if (await refusal(join(r, m, who)) === 'ACCEPTED') bad.push(who + ' joined while it is off')
    for (const who of Object.keys(w.who)) if (!w.who[who].grants.some((g: Row) => g.location === '*' && ['owner', 'manager'].includes(g.role)) && await refusal(allow(r, m, true, who)) === 'ACCEPTED') bad.push(who + ' allowed it'); w.who.owner.stepUp = 0; if (await refusal(allow(r, m)) === 'ACCEPTED') bad.push('without a fresh sign-in code'); w.who.owner.stepUp = r.now + DAY
    if (await refusal(r.do(m, 'owner', 'setting.save', { key: 'push', value: 1, reason: 'x' })) === 'ACCEPTED') bad.push('by way of another setting'); await allow(r, m); for (const who of Object.keys(w.who)) { const c = await refusal(join(r, m, who)), prepares = w.who[who].grants.some((g: Row) => may.includes(g.role)); if (c === 'ACCEPTED' !== prepares) bad.push(`${who}: ${c}`) }
    if (await refusal(join(r, other, 'warehouse')) === 'ACCEPTED') bad.push('the other company'); assert.deepEqual(bad, [])
    // A buyer has no session here, and no public address takes a device.
    for (const path of ['/api/v1/staff/do/push.join', '/api/v1/shop/push.join', '/api/v1/shop/push', '/api/v1/push.join']) { const a = await http(r, 'POST', path, { body: { address: fcm + 'buyer' }, cookie: '__Host-rona=0123456789abcdef; __Host-shop=0123456789abcdef' }); assert(a.status >= 400, path) } assert(!JSON.stringify(await pub.catalogue(r.env, m, r.now)).includes('push'))
  }))
  check('R005.1 R006.2', `${m}: sign-out, recovery, suspension, another role and a closed company end the messages, through the real commands`, async r => hosts(r, async h => {
    await allow(r, m); const w = r.w[m], bad: string[] = [], end = async (what: string, f: (who: string) => Promise<unknown>) => { const who = what.replace(/\W/g, ''); await hire(r, m, who, [['warehouse']]); const me = w.who[who]; await r.db.batch([r.db.q('INSERT INTO session(hash,staff,created,expires,seen,step_up) VALUES(?,?,?,?,?,0) ON CONFLICT DO NOTHING', me.session, me.staff, r.now, r.now + DAY, r.now)]); await join(r, m, who); const url = fcm + m + who; h.answer = u => new Response(null, { status: 201 }); await tell(r.env, r.now, await paid(r, m)); if (!h.calls.some(c => c.url === url)) bad.push(what + ': it never worked'); h.calls.length = 0
      // A message that failed before must not go out later either.
      h.answer = () => new Response(null, { status: 503 }); await tell(r.env, r.now, await paid(r, m)); h.calls.length = 0; h.answer = () => new Response(null, { status: 201 }); await f(who); await tell(r.env, r.now); await tell(r.env, r.now, await paid(r, m)); if (h.calls.some(c => c.url === url)) bad.push(what + ': still told'); if (await r.db.one('SELECT 1 FROM push_device WHERE staff=?', me.staff)) bad.push(what + ': still kept'); h.calls.length = 0 }
    await end('sign-out', who => auth.logout(r.env, w.who[who])); await end('suspended', who => r.do(m, 'owner', 'staff.suspend', { id: w.who[who].staff, reason: 'Left' })); await end('new role', who => r.do(m, 'owner', 'staff.grants', { id: w.who[who].staff, grants: ['finance'], reason: 'Moved' }))
    await end('recovery', async who => { const s = (await r.db.one('SELECT handle FROM staff WHERE id=?', w.who[who].staff))!, { sha } = await import('../../../platform/server/core.ts'); await r.db.batch([r.db.q('UPDATE staff SET recovery_hash=? WHERE id=?', await sha('lost-phone'), w.who[who].staff)]); await auth.recover(r.env, { handle: s.handle, recovery: 'lost-phone' }, '9.9.9.9', r.now) }); await end('stopped', () => allow(r, m, false).then(() => allow(r, m))); assert.deepEqual(bad, [])
    await hire(r, m, 'last', [['warehouse']]); await r.db.batch([r.db.q('INSERT INTO session(hash,staff,created,expires,seen,step_up) VALUES(?,?,?,?,?,0) ON CONFLICT DO NOTHING', w.who.last.session, w.who.last.staff, r.now, r.now + DAY, r.now)]); await join(r, m, 'last'); await r.do(m, 'owner', 'entity.state', { state: 'suspended', reason: 'Closed' }); await tell(r.env, r.now); assert.equal(await kept(r), 0); assert.equal(h.calls.length, 0)
  }))
  check('R008.2', `${m}: the private key and the addresses are in no answer, no view, no log and no stored text`, async r => hosts(r, async h => {
    const said: string[] = [], was = [console.log, console.error, console.warn]; console.log = console.error = console.warn = (...a) => { said.push(a.map(x => x instanceof Error ? x.stack : typeof x === 'string' ? x : JSON.stringify(x)).join(' ')) }
    try {
      said.push(JSON.stringify(await allow(r, m))); said.push(JSON.stringify(await join(r, m, 'warehouse', 'hidden-address'))); h.answer = u => { throw new Error('no line to ' + u) }; await tell(r.env, r.now, await paid(r, m)); for (const x of ['http://evil.test/hidden-address', fcm.replace('https', 'http') + 'hidden-address']) await r.do(m, 'warehouse', 'push.join', { address: x }).catch(e => said.push(JSON.stringify(e.detail) + e.message + e.stack))
      for (const v of Object.keys(views)) for (const who of ['owner', 'warehouse', 'finance', 'admin']) await r.view(m, who, v, { id: 'x' }).then((x: Row) => { said.push(JSON.stringify(x) ?? '') }, () => 0)
      for (const { name } of await r.db.all("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' AND name NOT LIKE '\\_cf%' ESCAPE '\\'")) said.push(JSON.stringify(await r.db.all(`SELECT * FROM "${name}"`)))
    } finally { [console.log, console.error, console.warn] = was as any }
    const k = (await r.db.one('SELECT private_enc FROM push_key'))!.private_enc, { unseal } = await import('../../../platform/server/core.ts'), d = JSON.parse(await unseal(r.env, 'push', k)).d as string, all = said.join('\n'); assert(d.length > 40); assert(!all.includes(d), 'the key is readable'); assert(!all.includes('hidden-address'), 'an address is readable')
    const views1 = await Promise.all(['owner', 'admin', 'finance'].map(who => r.view(m, who, 'organisation').then(JSON.stringify, () => ''))); assert(!views1.join().includes(k))
  }))
  check('R006.3', `${m}: two owners at the same moment make one key, and stopping while somebody joins leaves nobody`, async r => hosts(r, async () => {
    const o = await meet(r, act(r, m, 'owner', 'push.allow', { on: true, reason: 'x' }), act(r, other, 'owner', 'push.allow', { on: true, reason: 'x' })); assert.deepEqual(o.codes, ['done', 'done']); assert.equal((await r.db.all('SELECT 1 FROM push_key')).length, 1); assert.equal((await r.view(m, 'warehouse', 'me')).push.key, (await r.view(other, 'warehouse', 'me')).push.key)
    const input = { address: fcm + 'late' }; await meet(r, act(r, m, 'warehouse', 'push.join', input), act(r, m, 'owner', 'push.allow', { on: false, reason: 'x' })); assert.equal(await kept(r), 0); await allow(r, m); await meet(r, act(r, m, 'owner', 'push.allow', { on: false, reason: 'x' }), act(r, m, 'warehouse', 'push.join', input)); assert.equal(await kept(r), 0)
  }))
}
check('R073.1', 'an address that only looks like a push host is refused, and what is called is exactly a push host', async r => hosts(r, async h => {
  await allow(r, 'ID'); const ok = (u: string) => { const x = new URL(u); return x.protocol === 'https:' && !x.port && !x.username && !x.password && (['fcm.googleapis.com', 'updates.push.services.mozilla.com'].includes(x.hostname) || x.hostname.endsWith('.push.apple.com') || x.hostname.endsWith('.notify.windows.com')) }
  const odd = ['https://fcm.googleapis.com./x', 'https://fcm.googleapis.com\\@evil.test/x', 'https://evil.test\\@fcm.googleapis.com/x', 'https://fcm.googleapis.com@evil.test/', 'https://evil.test#@fcm.googleapis.com/', 'https://evil.test?.push.apple.com', 'https://evil.test/.push.apple.com', 'https://x.push.apple.com.', 'https://.push.apple.com/x', 'https://a..push.apple.com/', 'https://fcm.googleapis.com%2eevil.test/', 'https://fcm%2egoogleapis.com/ok', 'https://ｆcm.googleapis.com/ok', 'https://fcm。googleapis。com/ok', 'HTTPS://FCM.GOOGLEAPIS.COM/ok', 'https://\tfcm.googleapis.com/ok', '//fcm.googleapis.com/x', 'https:fcm.googleapis.com/ok', 'https://evil-notify.windows.com/', 'https://notify.windows.com/', 'https://[::1]/', 'https://169.254.169.254/latest', 'https://2130706433/', 'file:///etc/passwd', 'data:text/plain,x', 'javascript:1', 'wss://fcm.googleapis.com/x', 'https://fcm.googleapis.com:443/ok', 'https://fcm.googleapis.com:80/x', 'https://' + 'a'.repeat(1200) + '.push.apple.com/']
  // One after the other, or the limit of five devices would hide some.
  for (const address of odd) { await r.db.batch([r.db.q('DELETE FROM push_device')]); h.calls.length = 0; if (await refusal(r.do('ID', 'warehouse', 'push.join', { address })) === 'ACCEPTED') { await tell(r.env, r.now, await paid(r, 'ID')); assert.equal(h.calls.length, 1, address) } for (const c of h.calls) assert(ok(c.url), `${address} led to ${c.url}`) }
  // A push host that points elsewhere is not followed.
  await r.db.batch([r.db.q('DELETE FROM push_device')]); await join(r, 'ID', 'warehouse'); h.calls.length = 0; h.answer = () => new Response(null, { status: 307, headers: { location: 'https://evil.test/' } }); await tell(r.env, r.now, await paid(r, 'ID')); assert.equal(h.calls.length, 1); assert.equal(h.calls[0].init.redirect, 'manual'); assert.equal(h.calls[0].init.body, undefined)
  const claims = JSON.parse(Buffer.from((h.calls[0].init.headers as Row).authorization.split('.')[1], 'base64url').toString()); assert.deepEqual(Object.keys(claims).sort(), ['aud', 'exp', 'sub']); assert.equal(claims.sub, site); assert(!JSON.stringify(h.calls).includes('@'))
}))
check('R120.1 R005.1', 'after a restored copy messages are off, or a person can turn them on again', async r => hosts(r, async () => {
  await allow(r, 'ID'); await join(r, 'ID', 'warehouse'); const { take } = await import('../../../platform/tools/recovery.ts'), copy = await take(r.env.DB, r.now)
  // The parts of the copy that this touches, as they arrive in a new database.
  await r.db.batch([r.db.q('DELETE FROM push_device'), r.db.q('DELETE FROM push_key')]); const said = copy.tables.setting.some((s: Row) => s.key === 'push' && s.value === '1'); assert(!copy.tables.push_key)
  if (said) assert((await r.view('ID', 'warehouse', 'me')).push, 'the rules page says "Allowed", but no person is offered the button, because the key did not come along')
}))
check('R119.1', 'one run stays inside the 50 calls of the free plan, and 45 devices are all told', async r => hosts(r, async h => {
  await allow(r, 'ID'); for (let i = 0; i < 9; i++) { await hire(r, 'ID', 'n' + i, [['warehouse']]); const me = r.w.ID.who['n' + i]; await r.db.batch([r.db.q('INSERT INTO session(hash,staff,created,expires,seen,step_up) VALUES(?,?,?,?,?,0) ON CONFLICT DO NOTHING', me.session, me.staff, r.now, r.now + DAY, r.now)]); for (let j = 0; j < 5; j++) await join(r, 'ID', 'n' + i, `n${i}-${j}`) }
  await currentMode(r.env, r.now); let q = 0; const raw = r.env.DB as any, env = { ...r.env, DB: new Proxy(raw, { get: (o, k) => k === 'prepare' ? (s: string) => { q++; return o.prepare(s) } : typeof o[k] === 'function' ? o[k].bind(o) : o[k] }) } as Rig['env']
  await tell(env, r.now, await paid(r, 'ID')); assert(h.calls.length <= 20); const one = q; q = 0; await sweep(env, r.now); const base = q; q = 0; await tell(env, r.now); console.log(`queries: ${one} after a payment, ${base} in a quiet sweep, ${q} for the messages of a sweep`); await tell(r.env, r.now); assert.equal(new Set(h.calls.map(c => c.url)).size, 45); assert.equal(h.calls.length, 45, 'nobody is told twice')
}))
