// M01, M02 and M04: entities, access, dual control, audit, quota, rollout.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { after, before, test } from 'node:test'
import { base32, totp } from '../server/auth.ts'
import { day, meter } from '../server/core.ts'
import worker, { handle } from '../server/index.ts'
import { modeFor, resetUsage } from '../server/usage.ts'
import * as pub from '../server/public.ts'
import { staff } from '../tools/seed.ts'
import { open, refuses } from './rig.ts'
import type { Rig } from './rig.ts'

let t: Rig; before(async () => { t = await open() }); after(() => t.close())
const origin = 'https://rona.test'
/** A real request through the Worker entry point. */
async function http(path: string, body?: unknown, o: { cookie?: string; headers?: Record<string, string>; method?: string } = {}) {
  const r = await worker.fetch(new Request(origin + path, { method: o.method ?? (body === undefined ? 'GET' : 'POST'), headers: { ...(body === undefined ? {} : { 'content-type': 'application/json', origin, 'x-rona': '1' }), ...(o.cookie ? { cookie: o.cookie } : {}), ...o.headers }, body: body === undefined ? undefined : typeof body === 'string' ? body : JSON.stringify(body) }) as any, t.env, { waitUntil(p: Promise<unknown>) { p.catch(() => {}) }, passThroughOnException() {} } as any)
  return { status: r.status, headers: r.headers, body: await r.json() as any }
}
const code = (s32: string, shift = 0) => totp(s32, Math.floor(Date.now() / 30000) + shift)

test('R001 a late Bali sale belongs to the local store day, and stock never crosses the border', async () => {
  const w = t.w.ID, till = (await t.do('ID', 'owner', 'till.save', { location: w.second, name: 'Till Bali' })).id, was = t.now
  t.now = Date.parse('2026-12-10T16:30:00Z') // 00:30 in Makassar, 23:30 in Jakarta
  const bali = await t.do('ID', 'cashier2', 'shift.open', { till, float: 0 }), jkt = await t.do('ID', 'cashier', 'shift.open', { till: w.till, float: 0 })
  assert.equal((await t.db.one('SELECT day FROM shift WHERE id=?', bali.id))!.day, '2026-12-11'); assert.equal((await t.db.one('SELECT day FROM shift WHERE id=?', jkt.id))!.day, '2026-12-10')
  await t.do('ID', 'cashier', 'shift.close', { shift: jkt.id, counted: 0 }); t.now = was
  await refuses(t.do('MY', 'owner', 'location.source', { store: t.w.MY.store, warehouse: w.warehouse }), 'LOCATION')
  await refuses(t.do('MY', 'warehouse', 'transfer.send', { lot: w.lot.S01, from: w.store, to: t.w.MY.store, qty: 1 }), 'LOT')
  for (const tz of ['Asia/Jayapura', 'Asia/Makassar', 'Asia/Jakarta']) await t.do('ID', 'owner', 'location.save', { name: tz, kind: 'store', tz })
  await refuses(t.do('ID', 'owner', 'location.save', { name: 'x', kind: 'store', tz: 'Asia/Kuala_Lumpur' }), 'TIMEZONE')
})
test('R002 holding a partner house in Malaysia leaves Indonesia alone and blocks direct checkout', async () => {
  const has = async (m: string, c: string) => (await pub.catalogue(t.env, m, t.now)).items.some(i => i.code === c)
  assert(await has('MY', 'P01')); await t.do('MY', 'safety', 'switch.set', { scope: 'house', target: t.w.MY.house.ember, channel: 'web', state: 'held', reason: 'Rights letter under review', review_day: '2026-12-20' })
  assert(!(await has('MY', 'P01'))); assert(await has('ID', 'P01')); assert(await has('ID', 'S01'))
  await refuses(pub.quote(t.env, { market: 'MY', location: t.w.MY.store, lines: [{ sku: t.w.MY.sku.P01, qty: 1 }], fulfil: 'pickup' }, '9.9.9.9', t.now), 'NOT_AVAILABLE')
  assert((await t.do('MY', 'safety', 'switch.set', { scope: 'house', target: t.w.MY.house.ember, channel: 'web', state: 'open', reason: 'Cleared' })).pending, 'reopening needs a second person')
  const hold = (await t.view('MY', 'manager', 'console')).holds; assert.equal(hold.length, 1)
})
test('R003 identifiers stay text and a reused supplier code is reviewed, not merged', async () => {
  const w = t.w.ID, bar = (await t.db.one("SELECT value FROM alias WHERE target=? AND kind='barcode'", w.sku.S01))!.value; assert.match(bar, /^00/)
  assert.equal((await t.view('ID', 'cashier', 'scan', { code: bar })).code, 'S01')
  await t.do('ID', 'warehouse', 'alias.add', { kind: 'supplier', value: '000777', target: w.lot.S01 }); const again = await t.do('ID', 'warehouse', 'alias.add', { kind: 'supplier', value: '000777', target: w.lot.S02 })
  assert.equal(again.state, 'review'); assert.equal((await t.db.all("SELECT 1 FROM alias WHERE value='000777'")).length, 2)
})
test('R004 an unread channel reports unknown coverage and a cashier sees one outlet', async () => {
  assert((await t.view('ID', 'owner', 'console')).channels.every((c: any) => c.coverage === 'unknown'))
  const { o } = await t.web('ID', [{ sku: t.w.ID.sku.S01, qty: 1 }])
  assert((await t.view('ID', 'cashier', 'orders')).items.some((x: any) => x.id === o.id)); assert(!(await t.view('ID', 'cashier2', 'orders')).items.some((x: any) => x.id === o.id))
  await refuses(t.view('ID', 'cashier2', 'order', { id: o.id }), 'LOCATION'); await refuses(t.view('MY', 'owner', 'order', { id: o.id }), 'ORDER')
  assert.equal((await t.view('ID', 'cashier', 'console')).deposits, null)
})
test('R005 enrolment, sign-in, replayed codes, recovery and a fresh factor before payment details', async () => {
  const token = 'a'.repeat(64), now = Date.now(), { sha } = await import('../server/core.ts'); void base32
  await t.db.batch([t.db.q('INSERT INTO session(hash,staff,created,expires,seen,step_up) VALUES(?,?,?,?,?,?)', await sha(token), t.w.ID.who.owner.staff, now, now + 3600000, now, now + 3600000)])
  const cookie = '__Host-rona=' + token, inv = await http('/api/v1/staff/do/staff.invite', { handle: 'nia', name: 'Nia', grants: ['finance'] }, { cookie, headers: { 'idempotency-key': 'invite-nia-0001' } })
  assert.equal(inv.status, 200); assert.match(inv.body.invite, /^[a-f0-9]{48}$/)
  assert(!JSON.stringify(await t.db.all('SELECT * FROM audit')).includes(inv.body.invite)); assert(!JSON.stringify(await t.db.all('SELECT * FROM idem')).includes(inv.body.invite))
  const f = (await http('/api/v1/enrol', { invite: inv.body.invite })).body, k = (await http('/api/v1/enrol', { invite: inv.body.invite, code: await code(f.secret, -1) })).body; assert(k.key && k.recovery)
  assert.equal((await http('/api/v1/enrol', { invite: inv.body.invite })).body.code, 'INVITE')
  const now1 = await code(f.secret), a = await http('/api/v1/login', { handle: 'NIA', key: k.key, code: now1 }), set = a.headers.get('set-cookie')!
  assert.equal(a.status, 200); assert.match(set, /^__Host-rona=[a-f0-9]{64}; Path=\/; Secure; HttpOnly; SameSite=Strict/)
  assert.equal((await http('/api/v1/login', { handle: 'nia', key: k.key, code: now1 })).body.code, 'SIGN_IN', 'a code works once'); assert.equal((await http('/api/v1/login', { handle: 'nobody', key: k.key, code: now1 })).body.code, 'SIGN_IN')
  const mine = set.split(';')[0]; assert.equal((await http('/api/v1/staff/me', undefined, { cookie: mine })).body.name, 'Nia')
  // A page that names another person gets nothing and does nothing. One that names this person works.
  const nia = (await t.db.one("SELECT id FROM staff WHERE handle='nia'"))!.id, as = (who: string) => ({ cookie: mine, headers: { 'x-rona-staff': who } })
  assert.equal((await http('/api/v1/staff/work', undefined, as(nia))).status, 200); for (const [path, body] of [['work'], ['do/doc.save', {}], ['step-up', {}], ['logout', {}]] as [string, object?][]) assert.deepEqual([path, (await http('/api/v1/staff/' + path, body, as('st_other'))).body.code], [path, 'SIGN_IN'])
  assert.equal((await http('/api/v1/staff/me', undefined, { cookie: mine })).status, 200)
  const pay = { kind: 'transfer', label: 'Bank', reference: 'NEW-ACCOUNT', reason: 'Moved bank' }, send = (key: string) => http('/api/v1/staff/do/merchant.save', pay, { cookie: mine, headers: { 'idempotency-key': key } })
  assert.equal((await send('pay-change-0001')).body.code, 'STEP_UP')
  const r = await http('/api/v1/recover', { handle: 'nia', recovery: k.recovery }); assert(r.body.invite); assert.equal((await http('/api/v1/staff/me', undefined, { cookie: mine })).status, 401); assert.equal((await http('/api/v1/recover', { handle: 'nia', recovery: k.recovery })).body.code, 'RECOVERY')
  assert.equal((await http('/api/v1/login', { handle: 'nia', key: k.key, code: await code(f.secret, 1) })).body.code, 'SIGN_IN', 'the old factor is gone')
  const g = (await http('/api/v1/enrol', { invite: r.body.invite })).body; assert.notEqual(g.secret, f.secret)
  const k2 = (await http('/api/v1/enrol', { invite: r.body.invite, code: await code(g.secret, -1) })).body, b = await http('/api/v1/login', { handle: 'nia', key: k2.key, code: await code(g.secret) }), fresh = b.headers.get('set-cookie')!.split(';')[0]
  assert.equal((await http('/api/v1/staff/step-up', { code: await code(g.secret, 1) }, { cookie: fresh })).status, 200)
  assert((await http('/api/v1/staff/do/merchant.save', pay, { cookie: fresh, headers: { 'idempotency-key': 'pay-change-0002' } })).body.pending)
  const id = (await t.db.one("SELECT id FROM staff WHERE handle='nia'"))!.id; await t.do('ID', 'owner', 'staff.suspend', { id, reason: 'Left' }); assert.equal((await http('/api/v1/staff/me', undefined, { cookie: fresh })).status, 401)
})
test('R005 guessing is slowed down', async () => {
  let last = ''; for (let i = 0; i < 9; i++) last = (await http('/api/v1/login', { handle: 'guess', key: 'x', code: '000000' }, { headers: { 'cf-connecting-ip': '7.7.7.' + i } })).body.code; assert.equal(last, 'SLOW_DOWN')
})
test('R006 cost is hidden from a picker and every command checks its role', async () => {
  assert('unit_cost' in (await t.view('ID', 'finance', 'lots')).items[0]); assert(!('unit_cost' in (await t.view('ID', 'warehouse', 'lots')).items[0]))
  assert.equal((await t.view('ID', 'warehouse', 'sku', { id: t.w.ID.sku.S01 })).margin, undefined)
  await refuses(t.do('ID', 'warehouse', 'price.set', { sku: t.w.ID.sku.S01, amount: 1, reason: 'x' }), 'FORBIDDEN'); await refuses(t.view('ID', 'cashier', 'export', { table: 'orders' }), 'FORBIDDEN'); await refuses(t.view('ID', 'manager', 'docs', { kind: 'adverse' }), 'FORBIDDEN')
  await refuses(t.do('ID', 'cashier', 'shift.open', { till: 'nope', float: 0, entity: t.w.MY.entity }), 'INPUT')
})
test('R007 one person with two logins cannot approve themselves, and an edit clears the review', async () => {
  const w = t.w.ID, twin = await staff(t.env, w.entity, 'id.twin', [['finance']], t.now, w.who.finance.person); w.who.twin = twin
  const a = await t.do('ID', 'finance', 'merchant.save', { kind: 'transfer', label: 'Bank', reference: 'B-2', reason: 'New account' }); assert(a.pending)
  await refuses(t.do('ID', 'twin', 'approval.decide', { id: a.pending, accept: true, reason: 'ok' }), 'SELF_APPROVAL'); await t.do('ID', 'controller', 'approval.decide', { id: a.pending, accept: true, reason: 'Seen the bank letter' }); await refuses(t.do('ID', 'controller', 'approval.decide', { id: a.pending, accept: true, reason: 'again' }), 'APPROVAL_CLOSED')
  assert.equal((await t.db.one("SELECT reference FROM merchant WHERE entity=? AND kind='transfer' AND state='active'", w.entity))!.reference, 'B-2')
  const d = await t.view('ID', 'safety', 'doc', { id: w.doc['dossier.S01'] }); assert.equal(d.state, 'approved')
  await t.do('ID', 'buyer', 'doc.save', { id: d.id, kind: d.kind, subject: d.subject, rev: d.rev, data: { ...d.data, artwork: 'Edition 2' } }); assert.equal((await t.view('ID', 'safety', 'doc', { id: d.id })).state, 'draft')
  await refuses(t.do('ID', 'safety', 'doc.move', { id: d.id, rev: d.rev, to: 'approved', reason: 'old revision' }), 'STALE'); assert(!(await pub.catalogue(t.env, 'ID', t.now)).items.some(i => i.code === 'S01'))
  await t.do('ID', 'buyer', 'doc.move', { id: d.id, rev: d.rev + 1, to: 'review', reason: 'Ready' }); await refuses(t.do('ID', 'buyer', 'doc.move', { id: d.id, rev: d.rev + 1, to: 'approved', reason: 'self' }), 'FORBIDDEN'); await t.do('ID', 'safety', 'doc.move', { id: d.id, rev: d.rev + 1, to: 'approved', reason: 'Edition 2 checked' })
  assert((await pub.catalogue(t.env, 'ID', t.now)).items.some(i => i.code === 'S01'))
})
test('R008 a failed audit write undoes the change, and entries cannot be edited', async () => {
  await t.env.DB.exec("CREATE TRIGGER broken BEFORE INSERT ON audit WHEN new.op='house.save' BEGIN SELECT RAISE(ABORT,'audit down'); END;")
  await assert.rejects(t.do('ID', 'buyer', 'house.save', { name: 'Ghost', kind: 'partner' })); assert.equal(await t.db.one("SELECT 1 FROM house WHERE name='Ghost'"), null); await t.env.DB.exec('DROP TRIGGER broken')
  await refuses(t.db.batch([t.db.q("UPDATE audit SET person='x'")]), 'APPEND_ONLY'); await refuses(t.db.batch([t.db.q('DELETE FROM audit')]), 'APPEND_ONLY')
  await t.do('ID', 'owner', 'audit.seal', {}); assert.equal((await t.db.all('SELECT 1 FROM audit_seal')).length, 1)
  const seen = JSON.stringify((await t.view('ID', 'manager', 'audit')).items); assert(!/[a-f0-9]{48}/.test(seen))
})
test('A repeated command runs once, even when both copies arrive together', async () => {
  const input = { name: 'Twice', kind: 'partner' }, [a, b] = await Promise.all([t.do('ID', 'buyer', 'house.save', input, 'same-key-000001'), t.do('ID', 'buyer', 'house.save', input, 'same-key-000001')])
  assert.equal(a.id, b.id); assert.equal((await t.db.all("SELECT 1 FROM house WHERE name='Twice'")).length, 1); await refuses(t.do('ID', 'buyer', 'house.save', { ...input, name: 'Other' }, 'same-key-000001'), 'REPLAY_CHANGED')
})
test('Browser rules: origin, header, content type, size, method and plain errors', async () => {
  const b = { market: 'ID' }; assert.equal((await http('/api/v1/shop/quote', b, { headers: { origin: 'https://evil.test' } })).body.code, 'ORIGIN'); assert.equal((await http('/api/v1/shop/quote', b, { headers: { 'x-rona': '' } })).body.code, 'ORIGIN')
  assert.equal((await http('/api/v1/shop/quote', 'x=1', { headers: { 'content-type': 'text/plain' } })).status, 415); assert.equal((await http('/api/v1/shop/quote', '"' + 'x'.repeat(160000) + '"')).status, 413); assert.equal((await http('/api/v1/shop/quote', '{bad')).status, 400)
  assert.equal((await http('/api/v1/shop/quote', undefined, { method: 'DELETE' })).status, 405); assert.equal((await http('/api/v1/staff/me')).status, 401); assert.equal((await http('/api/v1/staff/me', undefined, { cookie: '__Host-rona=' + "' OR 1=1".padEnd(64, '0') })).status, 401); assert.equal((await http('/api/v1/nothing')).status, 404)
  const r = await http('/api/v1/shop/catalogue?market=XX'); assert.equal(r.status, 400); assert.deepEqual(Object.keys(r.body), ['code', 'detail'])
  assert.equal(r.headers.get('cache-control'), 'no-store'); assert.equal(r.headers.get('x-content-type-options'), 'nosniff'); assert.equal(r.headers.get('access-control-allow-origin'), null)
})
test('R014 pressure slows bulk work, then stops checkout while reads continue', async () => {
  assert.equal(modeFor({ requests: 59999 }), 'NORMAL'); assert.equal(modeFor({ rows_read: 3000000 }), 'REVIEW'); assert.equal(modeFor({ rows_written: 75000 }), 'PAUSE_BULK'); assert.equal(modeFor({ requests: 90000 }), 'PRESERVE'); assert.equal(modeFor({ db_bytes: 500 * 1048576 }), 'BLOCK')
  const day = new Date().toISOString().slice(0, 10); await t.db.batch([t.db.q('INSERT INTO usage_day(day,requests) VALUES(?,95000) ON CONFLICT(day) DO UPDATE SET requests=95000', day)]); resetUsage()
  const c = await http('/api/v1/shop/catalogue?market=ID'); assert.equal(c.status, 200); assert.equal(c.body.checkout, false); assert.equal((await http('/api/v1/shop/quote', { market: 'ID', location: t.w.ID.store, fulfil: 'pickup', lines: [{ sku: t.w.ID.sku.S01, qty: 1 }] })).body.code, 'CHECKOUT_PAUSED')
  await t.db.batch([t.db.q('DELETE FROM usage_day')]); resetUsage(); assert.equal((await http('/api/v1/shop/catalogue?market=ID')).body.checkout, true)
  await t.do('ID', 'manager', 'ops.mode', { mode: 'BLOCK', reason: 'Drill' }); assert.equal((await http('/api/v1/shop/catalogue?market=ID')).body.checkout, false); assert.equal((await http('/api/v1/shop/catalogue?market=MY')).body.checkout, true, 'one seller never stops another'); await refuses(t.do('ID', 'manager', 'ops.mode', { mode: 'AUTO', reason: 'x' }), 'FORBIDDEN'); await t.do('ID', 'owner', 'ops.mode', { mode: 'AUTO', reason: 'Drill over' }); resetUsage()
})
test('No customer request or staff read comes near the 50 database calls the Free plan allows', async () => {
  const over: string[] = [], count = async (name: string, f: () => Promise<unknown>) => { meter.calls = 0; await f().catch(() => {}); if (meter.calls > 30) over.push(name + ' ' + meter.calls) }
  await count('catalogue', () => http('/api/v1/shop/catalogue?market=ID')); await count('order', () => t.web('ID', ['S01', 'S02', 'S03', 'V01'].map(c => ({ sku: t.w.ID.sku[c], qty: 1 }))))
  const { views } = await import('../server/views.ts'); for (const v of Object.keys(views)) await count(v, () => t.view('ID', 'owner', v)); assert.deepEqual(over, [])
})
test('R016 the current Worker keeps working on a database that already has the next additive migration', async () => {
  for (const x of await t.db.all("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' AND name NOT LIKE '_cf%'")) await t.env.DB.exec(`ALTER TABLE "${x.name}" ADD COLUMN next_release TEXT`)
  const { o } = await t.web('MY', [{ sku: t.w.MY.sku.S02, qty: 1 }]); await t.pay('MY', o.id, 12900); await t.pick('MY', o.id); await t.do('MY', 'buyer', 'house.save', { name: 'Later', kind: 'partner' }); await t.sale('MY', t.w.MY.sku.V01); await t.balanced()
})
test('R005 a stranger who knows a name cannot lock its owner out, and an administrator cannot suspend an owner', async () => {
  for (let i = 0; i < 12; i++) await http('/api/v1/login', { handle: 'my.owner', key: 'wrong', code: '000000' }, { headers: { 'cf-connecting-ip': '9.9.9.' + i } })
  assert.equal((await http('/api/v1/login', { handle: 'my.owner', key: 'wrong', code: '000000' }, { headers: { 'cf-connecting-ip': '9.9.8.1' } })).body.code, 'SLOW_DOWN')
  const key = 'k'.repeat(40), owner = (await t.db.one("SELECT id FROM staff WHERE handle='my.owner'"))!.id, { sha } = await import('../server/core.ts'); await t.db.batch([t.db.q('UPDATE staff SET key_hash=? WHERE id=?', await sha(key), owner)])
  assert.equal((await http('/api/v1/login', { handle: 'my.owner', key, code: '000000' }, { headers: { 'cf-connecting-ip': '9.9.8.2' } })).body.code, 'SIGN_IN', 'the right key is still heard')
  await t.do('MY', 'owner', 'staff.grants', { id: t.w.MY.who.manager.staff, grants: ['admin'], reason: 'Cover' }); await refuses(t.do('MY', 'manager', 'staff.suspend', { id: owner, reason: 'x' }), 'FORBIDDEN'); await t.do('MY', 'owner', 'staff.grants', { id: t.w.MY.who.manager.staff, grants: ['manager'], reason: 'Back' })
})
test('R016 the health check names the build that answers and the release on record', async () => {
  const read = async () => (await handle(new Request('https://rona.test/api/v1/health'), { ...t.env, VERSION: 'abc1234' }, t.now)).json() as Promise<any>
  assert.deepEqual(await read(), { ok: true, version: 'abc1234', recorded: null, since: null })
  await t.env.DB.exec("INSERT INTO release(version,worker,schema,at) VALUES('abc1234','w1','0018_release.sql',5)"); assert.equal((await read()).recorded, 'abc1234')
  await assert.rejects(t.env.DB.exec('DELETE FROM release'), /APPEND_ONLY/)
})
test('R006 suspending an entity ends every session and closes its shop at once', async () => {
  await t.do('MY', 'owner', 'entity.state', { state: 'suspended', reason: 'Ownership check' }); await refuses(t.do('MY', 'buyer', 'house.save', { name: 'After', kind: 'partner' }), 'SESSION')
  await refuses(pub.catalogue(t.env, 'MY', t.now), 'MARKET'); assert((await pub.catalogue(t.env, 'ID', t.now)).items.length > 0)
  // The way back that the handover describes: the same line, word for word.
  const line = /--command "(UPDATE entity[^"]+)"/.exec(String(readFileSync(import.meta.dirname + '/../../docs/build/HANDOFF.md')))![1]; await t.env.DB.exec(line)
  assert((await pub.catalogue(t.env, 'MY', t.now)).items.length > 0)
})
test('a day that does not exist, or lies in the year 26, is refused with the name of its field', async () => {
  for (const v of ['2026-02-30', '2026-02-29', '2026-13-01', '2026-00-10', '0026-12-10', '2026-1-1', '']) assert.throws(() => day(v, 'due'), (e: any) => e.code === 'INPUT' && e.detail.field === 'due', v)
  for (const v of ['2028-02-29', '2000-01-01', '2026-12-31', '2199-12-31']) assert.equal(day(v, 'due'), v)
})
