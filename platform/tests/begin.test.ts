// From an empty database to the first sale, with nothing but the app's own commands. No seed data is used.
import assert from 'node:assert/strict'
import { after, before, test } from 'node:test'
import * as auth from '../server/auth.ts'
import { Ctx, loadActor, run } from '../server/bus.ts'
import type { Actor } from '../server/bus.ts'
import { DAY, Db, sha } from '../server/core.ts'
import type { Row } from '../server/core.ts'
import { handle } from '../server/index.ts'
import * as pub from '../server/public.ts'
import { view } from '../server/views.ts'
import { beginSql } from '../tools/begin.ts'
import { key } from '../tools/seed.ts'
import { T0, blank, iso, migrate, refuses, statements } from './rig.ts'

type M = 'ID' | 'MY'
let env: Awaited<ReturnType<typeof blank>>['env'], close: () => Promise<void>, db: Db, now = T0, links: { handle: string; token: string }[]
before(async () => {
  const b = await blank(); env = b.env; close = b.close; db = new Db(env.DB); await migrate(env)
  const first = await beginSql([{ market: 'ID', name: 'PT Contoh Satu', owner: 'Fictional Owner' }, { market: 'MY', name: 'Contoh Satu Sdn Bhd', owner: 'Fictional Owner' }], now); links = first.invites; await env.DB.batch(first.sql.map(s => env.DB.prepare(s)))
})
after(() => close())
/** The same steps a new member of staff takes: open the link, add the authenticator, sign in. */
async function join(handle: string, invite: string): Promise<Actor> {
  const code = async (s32: string, shift: number) => auth.totp(s32, Math.floor(now / 30000) + shift), a = await auth.enrol(env, { invite }, now) as Row, k = await auth.enrol(env, { invite, code: await code(a.secret, -1) }, now) as Row, token = await auth.login(env, { handle, key: k.key, code: await code(a.secret, 0) }, handle, now)
  const s = (await db.one('SELECT staff FROM session WHERE hash=?', await sha(token)))!; return (await loadActor(db, s.staff, await sha(token), now + 30 * DAY))!
}
const who: Record<string, Actor> = {}
const go = (m: M, w: string, op: string, input: Row) => run(env, who[m + w], op, input, key(), now), see = (m: M, w: string, name: string, p: Record<string, string> = {}) => view(new Ctx(env, who[m + w], now), name, p) as Promise<any>
const two = async (m: M, a: string, b: string, op: string, input: Row) => { const r = await go(m, a, op, input); assert(r.pending, op); return (await go(m, b, 'approval.decide', { id: r.pending, accept: true, reason: 'Checked' })).result as Row }
const paper = async (m: M, by: string, reviewer: string, kind: string, subject: string, data: Row) => { const d = await go(m, by, 'doc.save', { kind, subject, data }); await go(m, by, 'doc.move', { id: d.id, rev: 1, to: 'review', reason: 'Ready' }); await go(m, reviewer, 'doc.move', { id: d.id, rev: 1, to: 'approved', reason: 'Checked' }) }
const next = async (m: M) => (await see(m, 'owner', 'setup')).next, sum = async (m: M, account: string) => (await db.one("SELECT COALESCE(sum(amount),0) n FROM running r JOIN entity e ON e.id=r.entity WHERE e.market=? AND r.kind='ledger' AND r.key=?", m, account))!.n

for (const m of ['ID', 'MY'] as M[]) test(`R117 R006 ${m}: an empty company reaches its first sale in the store and in the web shop`, async () => {
  const my = m === 'MY', at = [my ? 11900 : 389000, my ? 2900 : 99000, my ? 23900 : 790000], cost = my ? 3700 : 120000, bar = (n: number) => `${my ? 9 : 8}00000000${n}`
  who[m + 'owner'] = await join(m.toLowerCase() + '.owner', links.find(x => x.handle.startsWith(m.toLowerCase()))!.token)
  assert((await see(m, 'owner', 'work')).work.some((x: Row) => x.id === 'setup' && x.href === '/staff/setup')); assert.equal(await next(m), 'people'); assert.deepEqual((await see(m, 'owner', 'setup')).missing, ['manager', 'cashier', 'warehouse', 'buyer', 'finance', 'safety', 'marketing', 'studio'])
  await refuses(pub.catalogue(env, m, now), 'MARKET')
  for (const [h, roles] of [['shop', ['manager', 'cashier', 'warehouse']], ['stock', ['buyer', 'marketing', 'studio']], ['money', ['finance']], ['check', ['safety']]] as [string, string[]][]) { const r = await go(m, 'owner', 'staff.invite', { handle: `${m}-${h}`, name: 'Fictional ' + h, grants: roles }), link = auth.once.get(r.id)!; who[m + h] = await join(`${m}-${h}`.toLowerCase(), link) }
  assert.equal(await next(m), 'place'); const store = (await go(m, 'owner', 'location.save', { name: 'First store', kind: 'store', tz: my ? 'Asia/Kuala_Lumpur' : 'Asia/Jakarta' })).id
  // A step that is with a second person says who that is, and never counts the person who asked.
  const wait = async (w: string, id: string) => (await see(m, w, 'setup')).steps.find((x: Row) => x.id === id).wait
  assert.equal(await next(m), 'pay'); assert.equal(await wait('owner', 'pay'), undefined); const early = await go(m, 'owner', 'merchant.save', { kind: 'cash', label: 'Early', reference: 'EXAMPLE', reason: 'Too early' })
  assert.deepEqual(await wait('owner', 'pay'), { n: 1, roles: ['owner', 'finance'], names: ['Fictional money'], href: null }); assert.equal((await wait('money', 'pay')).href, '/staff/approvals'); assert.equal((await wait('stock', 'pay')).href, null)
  await env.DB.prepare("UPDATE staff SET state='suspended' WHERE id=?").bind(who[m + 'money'].staff).run(); assert.deepEqual((await wait('owner', 'pay')).names, [], 'nobody is left to agree'); await env.DB.prepare("UPDATE staff SET state='active' WHERE id=?").bind(who[m + 'money'].staff).run()
  await go(m, 'money', 'approval.decide', { id: early.pending, accept: false, reason: 'Not yet' }); assert.equal(await wait('owner', 'pay'), undefined, 'a refused request waits for nobody'); for (const kind of ['cash', 'transfer']) await two(m, 'owner', 'money', 'merchant.save', { kind, label: kind, reference: 'EXAMPLE', reason: 'First account' })
  assert.equal(await next(m), 'tax'); const draft = await go(m, 'money', 'doc.save', { kind: 'tax', subject: 'other', data: { tax_class: 'other', label: 'Example', rate_bp: 0, inclusive: true, starts: iso(now), invoice: 'Fictional', evidence: ['Synthetic'] } }); assert.equal(await wait('owner', 'tax'), undefined, 'a draft waits for its writer'); await go(m, 'money', 'doc.move', { id: draft.id, rev: 1, to: 'review', reason: 'Ready' })
  assert.deepEqual(await wait('owner', 'tax'), { n: 1, roles: ['finance', 'owner'], names: ['Fictional Owner'], href: '/staff/records/tax' }); await paper(m, 'money', 'owner', 'tax', 'cosmetic', { tax_class: 'cosmetic', label: 'Example tax', rate_bp: my ? 0 : 1100, inclusive: true, starts: iso(now - DAY), invoice: 'Fictional rule', evidence: ['Synthetic, not tax advice'] })

  // Products from one sheet. A row that lacks something is named and stays for later.
  assert.equal(await next(m), 'goods'); const facts = { family: 'fresh', concentration: 'Eau de Parfum', intensity: 2 }
  const sheet = await go(m, 'stock', 'onboard.stage', { kind: 'product', rows: [{ key: 'A30', house: 'Rona', name: 'Pagi', kind: 'bottle', ml: 30, price: at[0], barcode: bar(1), ...facts }, { key: 'A02', house: 'rona', name: 'pagi', kind: 'vial', ml: 2, price: at[1], barcode: bar(2) }, { key: 'P50', house: 'Atelier Example', name: 'Pagi', kind: 'partner', ml: 50, price: at[2], barcode: bar(3), ...facts },
    { key: 'B30', house: 'Rona', name: 'Sela', kind: 'bottle', ml: 30, price: at[0], barcode: bar(4) }, { key: 'C30', house: 'Rona', name: 'Pagi', kind: 'bottle', ml: 50, price: at[0], barcode: bar(1) }, { key: 'D30', house: 'Rona', name: 'Pagi', kind: 'partner', ml: 30, price: at[0] }] })
  assert.deepEqual(sheet.totals, { accepted: 6 }); const left = (await see(m, 'stock', 'onboarding', { batch: sheet.id })).left; assert.deepEqual(left, { kind: 'product', rows: 6, worth: 0, ready: 3, taxes: [{ name: 'cosmetic', n: 3, ok: true }], why: [{ n: 4, why: 'SCENT_FACTS' }, { n: 5, why: 'BARCODE_TAKEN' }, { n: 6, why: 'KIND_HOUSE' }] })
  await refuses(go(m, 'stock', 'onboard.apply', { id: sheet.id, rows: 5, worth: 0 }), 'SHEET_CHANGED'); await refuses(go(m, 'stock', 'onboard.apply', { id: sheet.id, rows: 6, worth: 0, location: store }), 'LOCATION')
  assert.equal((await db.one('SELECT count(*) n FROM sku k JOIN entity e ON e.id=k.entity WHERE e.market=?', m))!.n, 0); const asked = await go(m, 'stock', 'onboard.apply', { id: sheet.id, rows: 6, worth: 0 }); await refuses(go(m, 'money', 'onboard.apply', { id: sheet.id, rows: 6, worth: 0 }), 'ASKED')
  { const w = await wait('stock', 'goods'); assert.equal(w.n, 1); assert.deepEqual(w.names, ['Fictional Owner', 'Fictional money']); assert.equal(await wait('stock', 'stock'), undefined) }
  await refuses(go(m, 'stock', 'approval.decide', { id: asked.pending, accept: true, reason: 'Mine' }), 'SELF_APPROVAL'); assert.deepEqual((await go(m, 'money', 'approval.decide', { id: asked.pending, accept: true, reason: 'Checked' })).result, { id: sheet.id, made: 3, left: 3 }); await refuses(go(m, 'owner', 'approval.decide', { id: asked.pending, accept: true, reason: 'Twice' }), 'APPROVAL_CLOSED')
  await refuses(go(m, 'stock', 'onboard.apply', { id: sheet.id, rows: 3, worth: 0 }), 'NOTHING_MADE')
  // A corrected row takes the place of the one that lacked something. What was made stays made.
  const fixed = await go(m, 'stock', 'onboard.stage', { kind: 'product', rows: [{ key: 'B30', house: 'Rona', name: 'Pagi', kind: 'bottle', ml: 100, price: at[0] }, { key: 'A30', house: 'Rona', name: 'Pagi', kind: 'bottle', ml: 31, price: at[0] }, { key: 'D30', house: 'Rona', name: 'Pagi', kind: 'partner', ml: 30, price: at[0] }] }); assert.deepEqual(fixed.totals, { accepted: 1, repeat: 2 })
  assert.equal((await see(m, 'stock', 'onboarding', { batch: sheet.id })).left.rows, 2); assert.equal((await see(m, 'stock', 'onboarding', { batch: fixed.id })).left.ready, 1)
  const goods = (await see(m, 'stock', 'catalogue')).items as Row[], sku = (c: string) => goods.find(x => x.code === c)!; assert.deepEqual(goods.map(x => x.code).sort(), ['A02', 'A30', 'P50']); assert.equal(sku('A02').scent, sku('A30').scent); assert.equal(sku('A30').volume_ul, 30000); assert.equal(new Set((await db.all('SELECT s.slug FROM scent s JOIN entity e ON e.id=s.entity WHERE e.market=?', m)).map(x => x.slug)).size, 2)

  assert.equal(await next(m), 'words'); const copy = [0, 1, 2].map(lang => ({ lang, opening: 'Jeruk', heart: 'Teh', drydown: 'Kayu', story: 'Teras rumah.', warning: 'Mudah terbakar.' }))
  for (const s of [sku('A30'), sku('P50')]) { const d = await see(m, 'stock', 'scent', { id: s.scent }); await go(m, 'stock', 'scent.save', { id: s.scent, house: s.house_id, name: s.name, slug: d.slug, ...facts, brightness: 3, warmth: 3, copy }); await go(m, 'stock', 'scent.publish', { id: s.scent, state: 'published', reason: 'Three languages checked' }) }
  assert.equal(await next(m), 'files'); const until = iso(now + 300 * DAY)
  await paper(m, 'stock', 'money', 'supplier', sku('P50').house_id, { legal_name: 'Atelier Example Ltd (fictional)', house: sku('P50').house_id, markets: [m], channels: ['*'], contact: 'Fictional', copy_rights: true, evidence: ['Synthetic letter'], expires: until })
  for (const c of ['A30', 'A02', 'P50']) await paper(m, 'stock', 'check', 'dossier.' + m, sku(c).id, my ? { cnh: 'Fictional', notification: 'EXAMPLE', pif_custody: 'Fictional', label: 'Example', claims: 'Descriptive only', contact: 'Fictional', halal: 'not_applicable', evidence: ['Synthetic'], expires: until, instrument: 'To be verified' } : { responsible: 'Fictional', bpom: 'EXAMPLE', pack: c, artwork: 'Example', claims: 'Descriptive only', halal: 'pending_review', evidence: ['Synthetic'], expires: until, instrument: 'To be verified' })

  // Stock that was there before the first day is an asset, not a debt to a supplier.
  assert.equal(await next(m), 'stock'); const open = await go(m, 'stock', 'onboard.stage', { kind: 'opening', rows: [{ key: '1', sku: 'A30', lot: 'L-1', qty: 5, unit_cost: cost, expiry: iso(now + 500 * DAY) }, { key: '2', sku: 'P50', lot: 'L-1', qty: 2, unit_cost: cost }, { key: '3', sku: 'A02', lot: 'L-9', qty: 9, unit_cost: 10, expiry: iso(now - 9 * DAY) }] }), all = 7 * cost + 90
  const done = await two(m, 'stock', 'money', 'onboard.apply', { id: open.id, rows: 3, worth: all, location: store }); assert.deepEqual([done.made, done.left], [2, 1]); assert.deepEqual((await see(m, 'stock', 'onboarding', { batch: open.id })).left.why, [{ n: 3, why: 'LOT_EXPIRED' }])
  assert.deepEqual([await sum(m, 'inventory'), await sum(m, 'opening_balance'), await sum(m, 'payable:supplier')], [7 * cost, -7 * cost, 0]); assert.equal(await next(m), 'stock', 'nothing is on sale before its lot is released')
  for (const l of (await see(m, 'check', 'lots')).items as Row[]) { assert.equal(l.state, 'quarantine'); const own = l.ownership === 'own'; await paper(m, 'stock', 'check', own ? 'lotfile' : 'authenticity', l.id, own ? { batch: 'L-1', quality: 'pass', retention_sample: 'Shelf', packaging_copy: '1', documents: ['Synthetic'] } : { packaging: 'match', lot_evidence: 'Carton', provenance: 'Fictional', expiry_checked: true }); await go(m, 'check', 'lot.release', { id: l.id, reason: 'Complete' }) }
  assert.equal(await next(m), 'till'); await refuses(go(m, 'owner', 'shop.open', { open: true, reason: 'Too early' }).then(r => go(m, 'check', 'approval.decide', { id: r.pending, accept: true, reason: 'x' })), 'NOT_READY')
  const till = (await go(m, 'shop', 'till.save', { location: store, name: 'Till 1' })).id

  const shift = await go(m, 'shop', 'shift.open', { till, float: 0 }), q = await see(m, 'shop', 'price', { lines: JSON.stringify([{ sku: sku('A30').id, qty: 1 }]) }); assert.equal(q.total, at[0])
  await go(m, 'shop', 'pos.sale', { shift: shift.id, lines: [{ sku: sku('A30').id, qty: 1 }], expect: q.total, tenders: [{ kind: 'cash', amount: q.total }] }); assert.equal(await sum(m, 'cogs'), cost); assert(!(await see(m, 'owner', 'work')).work.some((x: Row) => x.id === 'setup'))
  // What a company may add later. Each is off until it really works, and says so when it waits.
  const extra = async (id: string) => (await see(m, 'owner', 'setup')).more.find((x: Row) => x.id === id); assert.deepEqual((await see(m, 'owner', 'setup')).more.filter((x: Row) => x.on).map((x: Row) => x.id), ['transfer'])
  const lane = await go(m, 'shop', 'doc.save', { kind: 'lane', subject: 'first', data: { carrier: 'Fictional', service: 'Road', direction: 'outward', mode: 'road', from: 'A', to: 'B', max_ml: 100, max_units: 5, fee: 0, classification: 'To be verified', contract: 'Synthetic', accepted: true, promise_days: 3, expires: until } }); await go(m, 'shop', 'doc.move', { id: lane.id, rev: 1, to: 'review', reason: 'Ready' })
  assert.deepEqual(await extra('delivery'), { id: 'delivery', on: false, wait: { n: 1, roles: ['safety', 'owner'], names: ['Fictional Owner', 'Fictional check'], href: '/staff/records/lane' } }); await go(m, 'check', 'doc.move', { id: lane.id, rev: 1, to: 'approved', reason: 'Checked' }); assert.deepEqual(await extra('delivery'), { id: 'delivery', on: true })
  await go(m, 'owner', 'setting.save', { key: 'points_unit', value: 1000, reason: 'Start' }); assert.equal((await extra('points')).on, true); await go(m, 'owner', 'setting.save', { key: 'points_unit', value: 0, reason: 'Stop' }); assert.equal((await extra('points')).on, false)
  await go(m, 'shop', 'slot.save', { location: store, service: 'consultation', starts: now + DAY, langs: 'id', operator: who[m + 'shop'].staff, capacity: 1 }); assert.equal((await extra('visits')).on, true)
  const s = await see(m, 'owner', 'setup'); assert.deepEqual([s.next, s.ready, s.open], ['shop', 2, false]); await refuses(pub.catalogue(env, m, now), 'MARKET'); await two(m, 'owner', 'check', 'shop.open', { open: true, reason: 'Ready' })
  const list = await pub.catalogue(env, m, now); assert.deepEqual(list.items.map((x: Row) => x.code ?? x.id).length, 3); const w = await pub.quote(env, { market: m, location: store, lines: [{ sku: sku('P50').id, qty: 1 }], fulfil: 'pickup' }, '1.1.1.1', now), o = await pub.submit(env, { quote: w.id, secret: 'a'.repeat(48), total: w.total, lang: 2 }, '1.1.1.1', now); assert(o.id)
  assert.equal((await go(m, 'owner', 'shop.open', { open: false, reason: 'Pause' })).pending, undefined); await refuses(pub.catalogue(env, m, now), 'MARKET')
  // A closed shop still answers, says so, and sells nothing.
  const page = async () => await (await handle(new Request(`https://rona.test/api/v1/shop/catalogue?market=${m}`), env as never, now)).json() as Row, shut = await page(); assert.deepEqual([shut.closed, shut.checkout, shut.items, shut.seller], [true, false, [], ''])
  assert.equal((await pub.lookup(env, { secret: 'a'.repeat(48) }, '1.1.1.1', now)).number, 'R-000002', 'an order placed before stays readable'); await refuses(pub.quote(env, { market: m, location: store, lines: [{ sku: sku('P50').id, qty: 1 }], fulfil: 'pickup' }, '1.1.1.1', now), 'MARKET')
})
for (const m of ['ID', 'MY'] as M[]) test(`R117 R060 ${m}: the first month of a new company closes, with a return, a short till and its tax file`, async () => {
  const my = m === 'MY', store = (await see(m, 'owner', 'organisation')).locations[0].id, start = (await see(m, 'money', 'month')).ym as string, [order] = ((await see(m, 'shop', 'orders')).items as Row[]).filter(o => o.number === 'R-000001'), o = await see(m, 'shop', 'order', { id: order.id }), tender = o.tenders[0], shift = (await see(m, 'shop', 'till')).shift
  const month = async () => { const x = await see(m, 'money', 'month', { ym: start }); return [x.next, x.steps.map((s: Row) => s.state + ':' + s.items.map((i: Row) => i.code).join('+')).join(' ')] }
  // The buyer brings the bottle back sealed. The cash leaves the open till once a second person has agreed.
  const back = await go(m, 'shop', 'rma.open', { order: o.id, line: o.lines[0].id, qty: 1, reason: 'Changed mind', seal: 'sealed' }), lot = (await see(m, 'shop', 'order', { id: o.id })).lots?.[0]?.lot ?? (await db.one("SELECT lot FROM hold WHERE line=? AND state='done'", o.lines[0].id))!.lot
  await go(m, 'shop', 'rma.receive', { id: back.id, lot, location: store, seal: 'sealed' }); await go(m, 'check', 'rma.close', { id: back.id, disposition: 'restock', location: store, reason: 'Sealed' })
  const refund = await two(m, 'shop', 'money', 'refund.request', { order: o.id, tender: tender.id, amount: back.value, rma: back.id, shift: shift.id, reason: 'Return' }); await refuses(go(m, 'shop', 'shift.close', { shift: shift.id, counted: 0 }), 'REFUND_PENDING'); await go(m, 'shop', 'refund.confirm', { id: refund.id, outcome: 'confirmed', shift: shift.id })
  await go(m, 'shop', 'pos.sale', { shift: shift.id, lines: [{ sku: o.lines[0].sku, qty: 1 }], expect: o.total, tenders: [{ kind: 'cash', amount: o.total }] })
  assert.deepEqual(await month(), ['tills', 'open:SHIFT_OPEN done: done: wait:MONTH_RUNNING later:NO_SELLER+FILE_AFTER'])
  assert.equal((await go(m, 'shop', 'shift.close', { shift: shift.id, counted: o.total - 100 })).state, 'variance'); await refuses(go(m, 'shop', 'shift.approve', { shift: shift.id, reason: 'Mine' }), 'SELF_APPROVAL'); await go(m, 'money', 'shift.approve', { shift: shift.id, reason: 'Coins' })
  // The tax identity takes a second person, so it is asked for before the month is over.
  assert.deepEqual(await month(), ['file', 'done: done: done: wait:MONTH_RUNNING open:NO_SELLER+FILE_AFTER'])
  await paper(m, 'money', 'owner', 'tax_profile', 'seller', { legal_name: 'Fictional', tax_id: my ? 'C1234567890' : '1234567890123456', ...(my ? { reg_no: '202001234567', msic: '47722', activity: 'Fictional', state_code: '14' } : {}), street: 'Example street', city: 'Example', postcode: '10000', phone: my ? '+60300000000' : '+62210000000', email: 'x@example.test', evidence: ['Synthetic'] })
  assert.deepEqual(await month(), ['close', 'done: done: done: wait:MONTH_RUNNING later:FILE_AFTER'])

  // The bank statement: the takings brought to the bank, the owner's money, and what the shop paid for.
  const day = iso(now), line = async (reference: string, amount: number, at = day) => { await go(m, 'money', 'bank.import', { account: 'MAIN', rows: [{ reference, amount, day: at }] }); return ((await see(m, 'money', 'settlements')).bank as Row[]).find(b => b.reference === reference)!.id as string }, held = o.total - 100
  const book = (bank: string, as: string, more: Row = {}) => go(m, 'money', 'bank.book', { bank, as, ...more })
  const much = await line('SETOR-1', held + 1), some = await line('SETOR-2', held); await refuses(book(much, 'cash'), 'DEPOSIT_SHORT'); await refuses(book(some, 'rent', { note: 'x' }), 'BANK_SIDE'); await refuses(book(some, 'other'), 'NOTE'); await book(some, 'cash'); assert.deepEqual([await sum(m, 'cash'), await sum(m, 'safe'), await sum(m, 'bank')], [0, 0, held]); await refuses(book(some, 'cash'), 'BANK')
  await book(much, 'owner', { note: 'Start money' }); assert.equal(await sum(m, 'owner_funds'), -held - 1); const rent = await line('SEWA', -5000); await refuses(book(rent, 'rent'), 'NOTE'); await refuses(go(m, 'owner', 'bank.book', { bank: rent, as: 'rent', note: 'x' }), 'FORBIDDEN'); await book(rent, 'rent', { note: 'First month' }); assert.equal(await sum(m, 'expense:rent'), 5000)
  await book(await line('ATM', -700), 'cash'); assert.equal(await sum(m, 'safe'), 700); await book(await line('PEMASOK', -300), 'supplier', { note: 'Boxes' }); assert.equal(await sum(m, 'payable:supplier'), 300); assert.equal((await month())[1], 'done: done: done: wait:MONTH_RUNNING later:FILE_AFTER')

  const was = now; now += 32 * DAY; await env.DB.prepare('UPDATE session SET expires=?').bind(now + 90 * DAY).run(); for (const w of ['owner', 'money', 'shop', 'check', 'stock']) who[m + w] = { ...who[m + w], stepUp: now + DAY }
  assert.equal((await month())[1], 'done: done: done: open:CLOSE_READY later:FILE_AFTER'); await two(m, 'money', 'owner', 'period.close', { ym: start, stock_checked: true, tax_checked: true, supplier_checked: true, note: 'First month' }); assert.deepEqual(await month(), ['file', 'done: done: done: done: open:FILE_NONE'])
  const f = await go(m, 'money', 'doc.save', { kind: 'filing', data: { template: my ? 'myinvois_month' : 'coretax_retail', template_version: my ? '1.0' : '1.A5/1.A9/1.B', tax_code: my ? 'MY06' : 'Normal', applicability: 'Consumers', month: start } }), shown = await see(m, 'money', 'filing', { id: f.id }); assert.deepEqual(shown.findings.filter((x: Row) => x.stop), []); assert(shown.file, 'the tax file is ready')
  // A line that the bank shows after the month has closed is booked now and names its month.
  const late = await line('ADMIN', -10); await go(m, 'money', 'bank.match', { bank: late, targets: [], fee: 10, note: 'Fee of last month' }); const power = await line('LISTRIK', -20); await book(power, 'utilities', { note: 'Last month' })
  assert.deepEqual((await db.all("SELECT substr(j.day,1,7) ym,j.original_ym was FROM journal j JOIN entity e ON e.id=j.entity WHERE e.market=? AND j.ref IN (?,?)", m, 'bank:' + late, 'bank:' + power)).map(x => [x.ym > start, x.was]), [[true, start], [true, start]]); assert.deepEqual((await db.all('SELECT journal,sum(amount) off FROM journal_line GROUP BY journal HAVING off<>0')), []); now = was
})
test('R006 one owner of both companies stays one person, and a second start changes nothing', async () => {
  assert.equal((await db.one("SELECT count(DISTINCT person) n FROM staff WHERE handle IN ('id.owner','my.owner')"))!.n, 1); const before = await db.one('SELECT (SELECT count(*) FROM entity) e,(SELECT count(*) FROM staff) s')
  const again = await beginSql([{ market: 'ID', name: 'PT Contoh Dua', owner: 'Someone Else' }], now); await assert.rejects(env.DB.batch(again.sql.map(s => env.DB.prepare(s)))); assert.deepEqual(await db.one('SELECT (SELECT count(*) FROM entity) e,(SELECT count(*) FROM staff) s'), before)
  await assert.rejects(beginSql([{ market: 'ID', name: '', owner: 'X' }], now)); assert(!again.sql.join('').includes(again.invites[0].token)); assert.equal(statements(again.sql.join('\n')).length, again.sql.length)
})
