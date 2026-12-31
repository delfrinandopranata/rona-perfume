// M01 to M04
import { assert, check, collected, cookieFor, fields, hire, http, key, pending, race, refusal, refused } from '../lib/platform.ts'
import { localDay } from '../../../platform/server/core.ts'
import * as pub from '../../../platform/server/public.ts'
import { modeFor, resetUsage } from '../../../platform/server/usage.ts'
import { totp } from '../../../platform/server/auth.ts'
import { sweep } from '../../../platform/server/jobs.ts'

const midnight = Date.parse('2026-12-24T16:30:00Z')
check('R001.1', 'a sale after local midnight lands on the store day', async r => {
  assert.equal(localDay('Asia/Jakarta', midnight), '2026-12-24')
  for (const z of ['Asia/Makassar', 'Asia/Jayapura', 'Asia/Kuala_Lumpur']) assert.equal(localDay(z, midnight), '2026-12-25', z)
  const { second, who } = r.w.ID; assert(second); r.now = midnight
  await hire(r, 'ID', 'bali', [['manager', second]])
  const till = await r.do('ID', 'bali', 'till.save', { location: second, name: 'Bali till' })
  await r.do('ID', 'bali', 'shift.open', { till: till.id, float: 0 })
  assert.equal((await r.db.one("SELECT day FROM shift WHERE till=?", till.id))!.day, '2026-12-25'); assert(who)
  const jakarta = await r.sale('ID', r.w.ID.sku.S01)
  assert.equal((await r.db.one('SELECT day FROM orders WHERE id=?', jakarta.id))!.day, '2026-12-24')
})
check('R001.2', 'a Malaysian store cannot draw Indonesian stock', async r => {
  const { ID, MY } = r.w, before = await r.db.all('SELECT * FROM stock ORDER BY lot,location,bucket')
  await refused(r.do('MY', 'owner', 'location.source', { store: MY.store, warehouse: ID.warehouse }))
  await refused(r.do('MY', 'warehouse', 'transfer.send', { lot: ID.lot.S01, from: ID.store, to: MY.store, qty: 1 }))
  await refused(r.do('ID', 'warehouse', 'transfer.send', { lot: ID.lot.S01, from: ID.store, to: MY.store, qty: 1 }))
  await refused(r.web('MY', [{ sku: ID.sku.S01, qty: 1 }]))
  assert.deepEqual(await r.db.all('SELECT * FROM stock ORDER BY lot,location,bucket'), before)
})
check('R001.3', 'market, currency and time zone must agree', async r => {
  await refused(r.do('MY', 'owner', 'location.save', { name: 'Wrong', kind: 'store', tz: 'Asia/Jakarta' }))
  await refused(r.do('ID', 'owner', 'location.save', { name: 'Wrong', kind: 'store', tz: 'Asia/Kuala_Lumpur' }))
  await refused(r.db.batch([r.db.q("INSERT INTO entity VALUES('en_x','X','MY','IDR','active')")]))
})
check('R002.1 R002.2', 'withdrawing the Malaysian partner leaves Indonesia selling', async r => {
  const { MY, ID } = r.w, q = await pub.quote(r.env, { market: 'MY', location: MY.store, lines: [{ sku: MY.sku.P01, qty: 1 }], fulfil: 'pickup' }, '9.9.9.9', Date.now())
  await r.do('MY', 'safety', 'switch.set', { scope: 'house', target: MY.house.ember, state: 'held', reason: 'Withdrawn', review_day: '2027-01-10' })
  const my = await pub.catalogue(r.env, 'MY', Date.now()), id = await pub.catalogue(r.env, 'ID', Date.now())
  assert(!my.items.some(x => x.id === MY.sku.P01)); assert(id.items.some(x => x.id === ID.sku.S01)); assert(id.items.some(x => x.id === ID.sku.P01))
  await refused(pub.submit(r.env, { quote: q.id, secret: 'a'.repeat(48), total: q.total, lang: 2 }, '9.9.9.8', Date.now()), 'an earlier quote must not get through')
  await refused(pub.quote(r.env, { market: 'MY', location: MY.store, lines: [{ sku: MY.sku.P01, qty: 1 }], fulfil: 'pickup' }, '9.9.9.7', Date.now()))
})
check('R002.3', 'a hold shows owner, reason, evidence and review date', async r => {
  await r.do('ID', 'safety', 'switch.set', { scope: 'sku', target: r.w.ID.sku.S02, state: 'held', reason: 'Label check', evidence: 'Case 12', review_day: '2027-01-10' })
  const s = (await r.view('ID', 'manager', 'organisation')).switches.find((x: any) => x.target === r.w.ID.sku.S02)
  assert.equal(s.reason, 'Label check'); assert.equal(s.evidence, 'Case 12'); assert(s.owner); assert(s.review_at)
})
check('R003.1', 'leading zeroes survive', async r => {
  const { sku } = r.w.ID; await r.do('ID', 'buyer', 'alias.add', { kind: 'merchant', value: '000123', target: sku.S02 })
  assert((await r.view('ID', 'buyer', 'sku', { id: sku.S02 })).aliases.some((a: any) => a.value === '000123'))
})
check('R003.2', 'a reused supplier code opens a review and keeps two lots', async r => {
  const { sku, store, house } = r.w.ID, input = { location: store, sku: sku.P01, code: 'SUP-1', ownership: 'purchased', supplier: house.ember, unit_cost: 5, good: 2, damaged: 0 }
  const a = await r.do('ID', 'warehouse', 'lot.receive', input), b = await r.do('ID', 'warehouse', 'lot.receive', input)
  assert.notEqual(a.id, b.id); assert.equal(await r.qty(a.id, 'quarantine'), 2); assert.equal(await r.qty(b.id, 'quarantine'), 2)
  assert((await r.db.all("SELECT data FROM doc WHERE kind='issue' AND state='open'")).some(d => d.data.includes('SUP-1')))
})
check('R004.1', 'a connection with no data says unknown', async r => {
  const c = await r.view('ID', 'manager', 'console'); assert(c.channels.length); assert(c.channels.every((x: any) => x.coverage === 'unknown'))
})
check('R004.2', 'a cashier sees only their outlet', async r => {
  const s = await r.sale('ID', r.w.ID.sku.S01); await r.web('ID', [{ sku: r.w.ID.sku.S02, qty: 1 }])
  assert.equal((await r.view('ID', 'cashier2', 'orders')).items.length, 0)
  await refused(r.view('ID', 'cashier2', 'order', { id: s.id }))
  const c = await r.view('ID', 'cashier2', 'console'); assert.equal(c.orders.n, 0); assert(!c.stock.available, 'stock of another outlet')
  const lots = await r.view('ID', 'cashier2', 'lots'); assert.equal(lots.items.flatMap((x: any) => x.stock).length, 0)
})
check('R004.2', 'a cashier does not see approvals raised at another outlet', async r => {
  const s = await r.sale('ID', r.w.ID.sku.S01); const o = await r.view('ID', 'manager', 'order', { id: s.id })
  const rma = await r.do('ID', 'manager', 'rma.open', { order: s.id, line: o.lines[0].id, qty: 1, reason: 'Changed mind', seal: 'sealed' }); await r.do('ID', 'manager', 'rma.receive', { id: rma.id, lot: r.w.ID.lot.S01, location: r.w.ID.store, seal: 'sealed' })
  await r.do('ID', 'manager', 'refund.request', { order: s.id, tender: o.tenders[0].id, amount: 1, rma: rma.id, reason: 'Return' })
  assert.equal((await r.view('ID', 'cashier2', 'approvals')).items.length, 0)
})

async function enrol(r: any, invite: string) {
  const a = await http(r, 'POST', '/api/v1/enrol', { body: { invite } }); assert.equal(a.status, 200, a.text)
  const step = Math.floor(Date.now() / 30000), b = await http(r, 'POST', '/api/v1/enrol', { body: { invite, code: await totp(a.json.secret, step - 1) } }); assert.equal(b.status, 200, b.text)
  const login = await http(r, 'POST', '/api/v1/login', { body: { handle: b.json.handle, key: b.json.key, code: await totp(a.json.secret, step) } }); assert.equal(login.status, 200, login.text)
  return { ...b.json, secret: a.json.secret, cookie: login.headers.get('set-cookie')!.split(';')[0], set: login.headers.get('set-cookie')! }
}
async function invite(r: any, grants: string[]) {
  const c = await cookieFor(r, 'ID', 'owner', true), x = await http(r, 'POST', '/api/v1/staff/do/staff.invite', { cookie: c, headers: { 'idempotency-key': key() }, body: { handle: 'new.person', name: 'New', grants } })
  assert.equal(x.status, 200, x.text); return x.json
}
check('R005.1 R005.2 R005.3 X06', 'recovery ends sessions, works once and needs a new factor', async r => {
  const inv = await invite(r, ['finance']), me = await enrol(r, inv.invite)
  assert.match(me.set, /HttpOnly/i); assert.match(me.set, /Secure/i); assert.match(me.set, /SameSite=(Strict|Lax)/i)
  assert.equal((await http(r, 'POST', '/api/v1/enrol', { body: { invite: inv.invite } })).status, 403, 'an invitation works once')
  assert.equal((await http(r, 'GET', '/api/v1/staff/me', { cookie: me.cookie })).status, 200)
  const rec = await http(r, 'POST', '/api/v1/recover', { body: { handle: me.handle, recovery: me.recovery } }); assert.equal(rec.status, 200, rec.text)
  assert.equal((await http(r, 'GET', '/api/v1/staff/me', { cookie: me.cookie })).status, 401, 'the old session is dead')
  assert.equal((await http(r, 'POST', '/api/v1/recover', { body: { handle: me.handle, recovery: me.recovery } })).status, 403, 'a recovery code works once')
  const change = { kind: 'transfer', label: 'Bank', reference: 'NEW', reason: 'Changed' }
  assert.equal((await http(r, 'POST', '/api/v1/staff/do/merchant.save', { cookie: me.cookie, headers: { 'idempotency-key': key() }, body: change })).status, 401)
  assert.equal((await http(r, 'POST', '/api/v1/login', { body: { handle: me.handle, key: me.key, code: await totp(me.secret, Math.floor(Date.now() / 30000) + 1) } })).status, 403, 'the old key and factor are dead')
})
check('R005.1', 'a new link is shown once, to the person who made it', async r => {
  const inv = await invite(r, ['finance']), c = await cookieFor(r, 'ID', 'owner', true), k = key(), ask = () => http(r, 'POST', '/api/v1/staff/do/staff.link', { cookie: c, headers: { 'idempotency-key': k }, body: { id: inv.id } }), a = await ask(); assert.equal(a.status, 200, a.text); assert.notEqual(a.json.invite, inv.invite)
  const b = await ask(); assert.equal(b.status, 200); assert.equal(b.json.invite, undefined, 'the same request again shows nothing'); assert.equal((await http(r, 'POST', '/api/v1/enrol', { body: { invite: inv.invite } })).status, 403)
  assert(!(await http(r, 'GET', '/api/v1/staff/staff', { cookie: c })).text.includes(a.json.invite)); assert.equal((await enrol(r, a.json.invite)).handle, 'new.person')
})
check('R005.4', 'idle, expired and signed-out sessions are refused', async r => {
  const c = await cookieFor(r, 'ID', 'manager'); assert.equal((await http(r, 'GET', '/api/v1/staff/me', { cookie: c })).status, 200)
  await http(r, 'POST', '/api/v1/staff/logout', { cookie: c }); assert.equal((await http(r, 'GET', '/api/v1/staff/me', { cookie: c })).status, 401)
  const d = await cookieFor(r, 'ID', 'manager'); await r.db.batch([r.db.q('UPDATE session SET expires=? WHERE revoked=0', Date.now() - 1)]); assert.equal((await http(r, 'GET', '/api/v1/staff/me', { cookie: d })).status, 401)
})
check('R006.1', 'finance sees landed cost and a picker sees none anywhere', async r => {
  const id = r.w.ID.sku.S01, f = await r.view('ID', 'finance', 'sku', { id }); assert(fields(f, /landed/).length)
  for (const who of ['warehouse', 'cashier', 'adviser']) for (const [v, p] of [['sku', { id }], ['lots', {}], ['catalogue', {}], ['docs', { kind: 'lotfile' }], ['approvals', {}]] as const) {
    const x = await r.view('ID', who, v, p as any).catch(() => ({})); assert.deepEqual(fields(x, /unit_cost|landed|margin|contribution|^cost/), [], `${who} ${v}`)
  }
  await r.do('ID', 'finance', 'price.set', { sku: id, amount: 100, reason: 'Below floor' }); const a = await r.view('ID', 'warehouse', 'approvals')
  assert(!JSON.stringify(a).includes('"amount":100'), 'a picker reads a pending price below cost')
})
check('R006.2', 'a suspended shop loses reads, writes and exports at once', async r => {
  const c = await cookieFor(r, 'ID', 'finance', true), my = await cookieFor(r, 'MY', 'finance', true); assert.equal((await http(r, 'GET', '/api/v1/staff/export?table=orders', { cookie: c })).status, 200)
  await r.do('ID', 'owner', 'entity.state', { state: 'suspended', reason: 'Test' })
  for (const p of ['me', 'export?table=orders', 'orders']) assert.equal((await http(r, 'GET', '/api/v1/staff/' + p, { cookie: c })).status, 401, p)
  assert.equal((await http(r, 'POST', '/api/v1/staff/do/house.save', { cookie: c, headers: { 'idempotency-key': key() }, body: { name: 'X', kind: 'own' } })).status, 401)
  await refused(r.do('ID', 'buyer', 'house.save', { name: 'X', kind: 'own' }), 'a request already past sign-in')
  assert.equal((await http(r, 'GET', '/api/v1/staff/export?table=orders', { cookie: my })).status, 200, 'the other seller keeps working')
})
check('R006.3', 'a manager of one store cannot act on another store', async r => {
  const { second, store, sku, lot } = r.w.ID; assert(second); await hire(r, 'ID', 'bali', [['manager', second], ['warehouse', second]])
  const web = await r.web('ID', [{ sku: sku.S02, qty: 1 }]); await r.pay('ID', web.o.id, web.q.total)
  const count = await r.do('ID', 'warehouse', 'count.submit', { location: store, lot: lot.S01, counted: 1 }), tester = await r.do('ID', 'manager', 'tester.open', { location: store, lot: lot.S03, check_days: 30 })
  const hold = await r.db.one("SELECT id FROM hold WHERE order_id=?", web.o.id), hits: string[] = []
  // Returns and safety holds are left out: serving a customer or stopping a lot at another branch can be legitimate.
  const tries: [string, any][] = [['order.cancel', { id: web.o.id, reason: 'No' }], ['count.approve', { id: count.id, accept: true, reason: 'No' }], ['tester.close', { id: tester.id, outcome: 'No' }],
    ['price.set', { sku: sku.S01, location: store, amount: 380000, reason: 'No' }], ['price.set', { sku: sku.S01, amount: 380000, reason: 'No' }],
    ['allocation.set', { sku: sku.S01, location: store, slice: 'web', target: 1, reason: 'No' }], ['pick.swap', { hold: hold!.id, lot: lot.S02, reason: 'No' }], ['stock.move', { lot: lot.S01, location: store, from: 'available', to: 'damaged', qty: 1, reason: 'No' }]]
  for (const [op, input] of tries) { const c = await refusal(r.do('ID', 'bali', op, input)); if (!['LOCATION', 'FORBIDDEN'].includes(c)) hits.push(`${op}: ${c}`) }
  assert.deepEqual(hits, [], 'commands that ignore the store limit')
})
check('R007.1 R007.3', 'nobody approves their own refund, and an approval is used once', async r => {
  const s = await r.sale('ID', r.w.ID.sku.S01), o = await r.view('ID', 'manager', 'order', { id: s.id }), rma = await r.do('ID', 'manager', 'rma.open', { order: s.id, line: o.lines[0].id, qty: 1, reason: 'Changed mind', seal: 'sealed' })
  await r.do('ID', 'manager', 'rma.receive', { id: rma.id, lot: r.w.ID.lot.S01, location: r.w.ID.store, seal: 'sealed' })
  await hire(r, 'ID', 'twin', [['finance']], r.w.ID.who.manager.person)
  const ask = await r.do('ID', 'manager', 'refund.request', { order: s.id, tender: o.tenders[0].id, amount: 1000, rma: rma.id, reason: 'Return' }); assert(ask.pending)
  const say = { id: ask.pending, accept: true, reason: 'Yes' }
  assert.equal(await refusal(r.do('ID', 'manager', 'approval.decide', say)), 'SELF_APPROVAL'); assert.equal(await refusal(r.do('ID', 'twin', 'approval.decide', say)), 'SELF_APPROVAL')
  assert.equal((await r.db.one('SELECT count(*) n FROM refund'))!.n, 0)
  const both = await race([r.do('ID', 'finance', 'approval.decide', say), r.do('ID', 'controller', 'approval.decide', say)]); assert.equal(both.won.length, 1)
  await refused(r.do('ID', 'controller', 'approval.decide', say)); assert.equal((await r.db.one('SELECT count(*) n FROM refund'))!.n, 1)
})
check('R007.2', 'an edit after signing cancels the signature', async r => {
  const { sku, doc } = r.w.ID, d = await r.db.one('SELECT * FROM doc WHERE id=?', doc['dossier.S01']); assert.equal(d!.state, 'approved')
  const e = await r.do('ID', 'buyer', 'doc.save', { id: d!.id, kind: d!.kind, subject: sku.S01, rev: d!.rev, data: { ...JSON.parse(d!.data), pack: 'Changed' } }); assert.notEqual(e.state, 'approved')
  const s = await r.do('ID', 'finance', 'price.set', { sku: sku.S01, amount: 100, reason: 'Low' }); assert(s.pending)
  await r.db.batch([r.db.q("UPDATE approval SET input=replace(input,'100','99') WHERE id=?", s.pending)]); await refused(r.do('ID', 'owner', 'approval.decide', { id: s.pending, accept: true, reason: 'Yes' }))
})
check('R008.1', 'no audit row means no change', async r => {
  await r.env.DB.prepare("CREATE TRIGGER broken_audit BEFORE INSERT ON audit BEGIN SELECT RAISE(ABORT,'audit offline'); END").run()
  await assert.rejects(r.do('ID', 'buyer', 'house.save', { name: 'Ghost', kind: 'partner' })); assert.equal(await r.db.one("SELECT 1 FROM house WHERE name='Ghost'"), null)
})
check('R008.2', 'a manager can follow a reversal without private fields', async r => {
  const x = await r.web('ID', [{ sku: r.w.ID.sku.S01, qty: 1 }], {}, { name: 'Sari Private', contact: 'sari@example.com', contact_kind: 'email' }); await r.do('ID', 'manager', 'order.cancel', { id: x.o.id, reason: 'Customer asked' })
  const a = await r.view('ID', 'manager', 'audit', { object: x.o.id }), text = JSON.stringify(a); assert(a.items.some((i: any) => i.op === 'order.cancel' && i.reason === 'Customer asked' && i.person && i.at))
  assert(a.items.some((i: any) => i.op === 'order.place')); for (const p of ['Sari', 'sari@', x.secret]) assert(!text.includes(p), p)
})
check('R008.2', 'free text in a reason does not carry a contact into the audit log', async r => {
  const x = await r.web('ID', [{ sku: r.w.ID.sku.S01, qty: 1 }]); await r.do('ID', 'manager', 'order.cancel', { id: x.o.id, reason: 'Call sari@example.com' })
  assert(!JSON.stringify(await r.view('ID', 'manager', 'audit', { object: x.o.id })).includes('sari@example.com'))
})
check('R008.3', 'audit rows are permanent', async r => { await refused(r.db.batch([r.db.q("UPDATE audit SET reason='x'")])); await refused(r.db.batch([r.db.q('DELETE FROM audit')])) })

check('R014.1', 'quota loss stops checkout and says so', async r => {
  assert.equal(modeFor({ requests: 59999 }), 'NORMAL'); assert.equal(modeFor({ rows_written: 90000 }), 'PRESERVE'); assert.equal(modeFor({ rows_read: 5000000 }), 'BLOCK')
  await r.db.batch([r.db.q("INSERT INTO usage_day(day,rows_written) VALUES(?,95000) ON CONFLICT(day) DO UPDATE SET rows_written=95000", new Date().toISOString().slice(0, 10))]); resetUsage()
  const q = await http(r, 'POST', '/api/v1/shop/quote', { body: { market: 'ID', location: r.w.ID.store, lines: [{ sku: r.w.ID.sku.S01, qty: 1 }], fulfil: 'pickup' } }); assert.equal(q.status, 503)
  const c = await http(r, 'GET', '/api/v1/shop/catalogue?market=ID'); assert.equal(c.json.checkout, false, 'the storefront can show a stale stock notice'); resetUsage()
})
check('R014.3', 'background work waits before orders do', async r => { r.now = Date.now(); const calls = r.db.raw; assert(calls); const full = await sweep(r.env, r.now, 'PAUSE_BULK'); assert.equal(full.pulled, 0); assert.equal(full.sent, 0); assert.equal(modeFor({ requests: 76000 }), 'PAUSE_BULK') })
check('R012.2', 'API replies are never stored', async r => {
  for (const p of ['/api/v1/shop/catalogue?market=ID', '/api/v1/shop/journal?market=ID', '/api/v1/staff/me', '/api/v1/nothing']) assert.match((await http(r, 'GET', p)).headers.get('cache-control') ?? '', /no-store/, p)
  const c = await cookieFor(r, 'ID', 'manager'); assert.match((await http(r, 'POST', '/api/v1/staff/logout', { cookie: c })).headers.get('clear-site-data') ?? '', /cache/)
})
check('R010.2', 'a missing language stops publication', async r => {
  const { house } = r.w.ID, copy = (lang: number) => ({ lang, opening: 'a', heart: 'b', drydown: 'c', story: 'd', warning: 'e' })
  const s = await r.do('ID', 'buyer', 'scent.save', { house: house.own, name: 'Two', slug: 'two', family: 'fresh', concentration: 'EDP', intensity: 1, brightness: 1, warmth: 1, copy: [copy(0), copy(2)] })
  await refused(r.do('ID', 'marketing', 'scent.publish', { id: s.id, state: 'published', reason: 'Go' }))
})
