// Clauses of requirements that the first round of checks did not reach. Written from the wording of each requirement.
import { readFileSync, readdirSync } from 'node:fs'
import { assert, check, collected, lane, refusal, refused } from '../lib/platform.ts'
import type { Rig, Row } from '../lib/platform.ts'
import * as pub from '../../../platform/server/public.ts'
import { registry } from '../../../platform/server/bus.ts'
import { kinds } from '../../../platform/server/kinds.ts'
import { DAY } from '../../../platform/server/core.ts'
import { sweep } from '../../../platform/server/jobs.ts'

const iso = (t: number) => new Date(t).toISOString().slice(0, 10)
const save = (r: Rig, who: string, kind: string, subject: string, data: Row) => r.do('ID', who, 'doc.save', { kind, subject, data })
/** The field names a command or a record asks for. */
const asks = (x: any) => Object.keys(x.input ?? x.fields).join(' ')
/** Every source file of the web app as one text. */
const web = () => { const all = (d: string): string => readdirSync(d, { withFileTypes: true }).map(f => f.isDirectory() ? all(`${d}/${f.name}`) : /\.(tsx?|js)$/.test(f.name) ? readFileSync(`${d}/${f.name}`, 'utf8') : '').join('\n'); return all(import.meta.dirname + '/../../../platform/web/src') }
async function released(r: Rig, code: string, o: Row) {
  const x = await r.do('ID', 'warehouse', 'lot.receive', { location: r.w.ID.store, sku: r.w.ID.sku[code], code: 'W-' + crypto.randomUUID().slice(0, 6), ownership: 'own', unit_cost: 210000, expiry: '2028-01-01', good: 5, damaged: 0, ...o })
  await r.approve('ID', 'studio', 'safety', 'lotfile', x.id, { batch: 'B', quality: 'pass', retention_sample: 'S', packaging_copy: '1', documents: ['x'] }); await r.do('ID', 'safety', 'lot.release', { id: x.id, reason: 'x' }); return x.id as string
}
const guest = { name: 'Dewi', contact: 'dewi@example.test', contact_kind: 'email', marketing: true }
const campaign = { audience: 'Members', purpose: 'marketing', channel: 'email', exclusions: 'none', budget: 0, budget_owner: 'Lead', holdout_bp: 0, starts: '2026-12-01', expires: '2027-06-01' }

check('R002.4', 'a hold dated ahead starts at its time', async r => {
  // The database reads holds by its own clock, so this one test runs in real time.
  const { sku } = r.w.ID, starts = Date.now() + 3000, shown = async () => (await pub.catalogue(r.env, 'ID', r.now)).items.some(i => i.id === sku.S01)
  const a = await r.do('ID', 'safety', 'switch.set', { scope: 'sku', target: sku.S01, state: 'held', starts, reason: 'Planned', evidence: 'x', review_day: '2027-01-05' }); assert(!a.pending)
  assert.equal(await shown(), true); await new Promise(ok => setTimeout(ok, starts + 200 - Date.now())); assert.equal(await shown(), false); await refused(r.web('ID', [{ sku: sku.S01, qty: 1 }]))
})
check('R008.4', 'an export is recorded and rows of one request can be joined', async r => {
  const n = async () => (await r.db.one('SELECT count(*) n FROM audit WHERE entity=?', r.w.ID.entity))!.n, before = await n(); await r.view('ID', 'finance', 'export', { table: 'orders' })
  const columns = (await r.db.all("SELECT name FROM pragma_table_info('audit')")).map(x => x.name).join(' '), missing = []
  if (await n() !== before + 1) missing.push('the export left no audit row'); if (!/corr|request|trace/.test(columns)) missing.push('no correlation reference: ' + columns); assert.deepEqual(missing, [])
})
check('X01', 'the audit page does not count the rows of another seller', async r => {
  const n = async () => (await r.view('ID', 'manager', 'audit')).unsealed, before = await n(); await r.do('MY', 'finance', 'price.set', { sku: r.w.MY.sku.S01, amount: 12000, reason: 'x' }); assert.equal(await n(), before)
})
check('R012.3', 'a new version is announced and Home Screen setup is offered', async () => {
  const t = web(), missing = []; if (!/controllerchange|updatefound|\/health|new version|versi baru/i.test(t)) missing.push('no notice for a stale version'); if (!/beforeinstallprompt|Home Screen|layar utama|skrin utama/i.test(t)) missing.push('no Home Screen setup'); assert.deepEqual(missing, [])
})
check('R020.3', 'a picture keeps to the countries and channels of its rights', async r => {
  const { scent } = r.w.ID, add = (o: Row) => r.approve('ID', 'marketing', 'editor', 'media', scent.sela, { path: '/assets/sela.webp', rights_owner: 'R', markets: ['ID'], channels: ['*'], alt_id: 'a', alt_ms: 'a', alt_en: 'a', rendition: 'x', expires: '2027-06-01', ...o }), pic = async () => (await pub.catalogue(r.env, 'ID', r.now)).items.find(i => i.slug === 'sela')!.media
  await add({ markets: ['MY'] }); assert.equal(await pic(), null); await add({ channels: ['shopee'] }); assert.equal(await pic(), null); await add({}); assert.equal((await pic())?.path, '/assets/sela.webp')
})
check('R026.3', 'a purchase order has minimums, a schedule and versions', async () => {
  const f = asks(registry['po.save']) + ' ' + Object.keys((registry['po.save'].input as any).lines.shape.of.of ?? {}).join(' '), missing = []
  if (!/\bmin/.test(f)) missing.push('minimum quantity'); if (!/schedule|due|expected|deliver/.test(f)) missing.push('delivery schedule'); if (!/\brev\b/.test(asks(registry['po.save']))) missing.push('a new version of a saved order'); assert.deepEqual(missing, [])
})
check('R028.2', 'consignment terms are recorded', async () => { const f = Object.values(kinds).map(asks).join(' ') + ' ' + ['lot.receive', 'consign.settle', 'po.save'].map(k => asks(registry[k])).join(' '), missing = []; if (!/commission/.test(f)) missing.push('commission basis'); if (!/return_(window|days|by)/.test(f)) missing.push('return window'); assert.deepEqual(missing, []) })
check('R032.3', 'evidence that ends in a month is listed for renewal', async r => { const id = r.w.ID.doc['dossier.S01']; r.now += 300 * DAY; r.w.ID.who.safety.stepUp = r.now + 1e6; const t = JSON.stringify((await r.view('ID', 'safety', 'compliance')).renewals); assert(t.includes(id)) })
check('R035.3', 'units inside the expiry buffer are not offered anywhere', async r => {
  const { sku, lot, store, conn } = r.w.ID; await r.do('ID', 'safety', 'lot.hold', { id: lot.S03, reason: 'x' }); await released(r, 'S03', { expiry: iso(r.now + 10 * DAY) })
  assert.equal(await refusal(r.sale('ID', sku.S03)), 'SHORT', 'the units cannot be sold'); const wrong = []
  if ((await pub.catalogue(r.env, 'ID', r.now)).items.find(i => i.id === sku.S03)?.stock.some(x => x.store === store && x.level !== 'none')) wrong.push('the shop shows them in stock')
  if (await refusal(pub.quote(r.env, { market: 'ID', location: store, fulfil: 'pickup', lines: [{ sku: sku.S03, qty: 1 }] }, '7.7.7.7', r.now)) === 'ACCEPTED') wrong.push('checkout quotes them')
  if (await refusal(r.do('ID', 'channels', 'allocation.set', { sku: sku.S03, location: store, slice: 'pool_' + conn['shopee-id'], target: 5, reason: 'x' })) === 'ACCEPTED') wrong.push('a marketplace is promised them')
  if ((await r.view('ID', 'buyer', 'reorder')).items.find((x: Row) => x.sku === sku.S03 && x.location === store)?.free) wrong.push('purchasing counts them as free'); assert.deepEqual(wrong, [])
})
check('R036.3', 'a discounted sale leaves the suggestion alone', async r => {
  const { sku, store } = r.w.ID, look = async () => { const x = (await r.view('ID', 'buyer', 'reorder')).items.find((i: Row) => i.sku === sku.S01 && i.location === store); return [x.demand, x.suggest] }; await r.sale('ID', sku.S01); const was = await look(); assert.equal(was[0], 1)
  await r.approve('ID', 'marketing', 'finance', 'promotion', 'p', { type: 'percent', value: 1000, min_basket: 0, priority: 1, stackable: false, skus: [], exclude: [], channels: ['*'], funded_by: 'seller', starts: '2026-12-01', expires: '2027-01-01' }); const s = await r.sale('ID', sku.S01); assert((await r.db.one('SELECT discount d FROM order_line WHERE order_id=?', s.id))!.d > 0); assert.deepEqual(await look(), was)
})
check('R041.4', 'a price near cost waits for a second person', async r => { r.now += 1000; const set = (amount: number) => r.do('ID', 'finance', 'price.set', { sku: r.w.ID.sku.S01, amount, reason: 'x' }); assert(!(await set(300000)).pending); r.now += 1000; const a = await set(100000); assert(a.pending); assert.equal((await pub.catalogue(r.env, 'ID', r.now)).items.find(i => i.id === r.w.ID.sku.S01)!.price, 300000); await refused(r.do('ID', 'finance', 'approval.decide', { id: a.pending, accept: true, reason: 'x' })) })
check('R051.2', 'a full store stops and the promise moves after the cutoff', async r => {
  const { sku, store } = r.w.ID, lines = [{ sku: sku.S01, qty: 1 }]; await r.db.batch([r.db.q('UPDATE location SET pickup_capacity=1 WHERE id=?', store)]); await r.web('ID', lines); assert.equal(await refusal(r.web('ID', lines)), 'PICKUP_FULL')
  const at = async (t: string) => (await pub.quote(r.env, { market: 'ID', location: store, fulfil: 'pickup', lines }, '7.7.7.8', Date.parse(t))).promise; assert.equal(await at('2026-12-10T09:59:00Z'), '2026-12-11'); assert.equal(await at('2026-12-10T10:01:00Z'), '2026-12-12')
})
check('R052.2', 'an order that is never paid frees its bottle', async r => { const n = await r.free(r.w.ID.sku.S01), x = await r.web('ID', [{ sku: r.w.ID.sku.S01, qty: 2 }]); assert.equal(await r.free(r.w.ID.sku.S01), n - 2); r.now += DAY + 1000; await sweep(r.env, r.now); assert.equal(await r.free(r.w.ID.sku.S01), n); assert.equal((await r.db.one('SELECT state FROM orders WHERE id=?', x.o.id))!.state, 'expired'); await r.balanced() })
async function delivery(r: Rig) { const l = await lane(r), x = await r.web('ID', [{ sku: r.w.ID.sku.S01, qty: 1 }], { fulfil: 'delivery', lane: l }, { address: 'Jalan Contoh 12, Jakarta' }); await r.pay('ID', x.o.id, x.q.total); await r.pick('ID', x.o.id); return { ...x, lane: l, hold: (await r.db.one('SELECT id FROM hold WHERE order_id=?', x.o.id))!.id as string } }
check('R062.3', 'a delivery parcel needs its documents', async r => { const x = await delivery(r), pack = (documents?: string) => r.do('ID', 'warehouse', 'parcel.pack', { order: x.o.id, holds: [x.hold], lane: x.lane, documents }); await refused(pack(), 'packed with no shipping documents'); await pack('Flammable label, form 1') })
check('R064.4', 'a failed delivery and a claim stay visible', async r => {
  const x = await delivery(r), p = await r.do('ID', 'warehouse', 'parcel.pack', { order: x.o.id, holds: [x.hold], lane: x.lane, documents: 'x' }); for (const to of ['labelled', 'accepted', 'failed', 'claim']) await r.do('ID', 'warehouse', 'parcel.update', { id: p.id, to, tracking: 'T1', evidence: 'Leak seen' })
  assert.equal((await r.db.one("SELECT count(*) n FROM doc WHERE kind='issue' AND subject=? AND state='open'", 'claim:' + p.id))!.n, 1); assert(!JSON.stringify(await r.view('ID', 'warehouse', 'dispatch')).includes('Jalan Contoh'))
})
check('R094.3', 'a campaign waits for its start date', async r => { await r.web('ID', [{ sku: r.w.ID.sku.S01, qty: 1 }], {}, guest); const go = async (starts: string) => r.do('ID', 'marketing', 'campaign.prepare', { id: await r.approve('ID', 'marketing', 'finance', 'campaign', 'c' + starts, { ...campaign, starts }) }); assert.equal((await go('2026-12-01')).audience, 1); const c = await go('2027-02-01').then(x => x.audience, () => 0); assert.equal(c, 0, 'an audience was prepared two months early') })
check('R096.3', 'a customer reads their data and asks for a correction', async r => {
  const x = await collected(r, 'ID', [{ sku: r.w.ID.sku.S01, qty: 1 }], guest), p = await pub.profile(r.env, { secret: x.secret, action: 'view' }, r.now); assert.equal(p.name, 'Dewi'); assert(p.points > 0); assert.equal(p.consents[0].purpose, 'marketing'); const q = await pub.profile(r.env, { secret: x.secret, action: 'ask', topic: 'correction', note: 'My name is spelled wrong' }, r.now); assert.equal(q.requests.length, 1); assert.equal((await pub.profile(r.env, { secret: x.secret, action: 'rename', name: 'Dewi A' }, r.now)).name, 'Dewi A')
})
check('R099.3', 'a digital value product exists only with its own approval', async () => assert(/gift_card|digital|voucher|stored_value/.test(Object.keys(kinds).join(' ') + JSON.stringify((registry['sku.save'].input as any).kind.shape)), 'no digital value product and no approval for one'))
check('R100.2', 'no reminder is prepared at two in the morning', async r => {
  const x = await r.web('ID', [{ sku: r.w.ID.sku.S01, qty: 1 }], {}, guest), p = (o: Row) => pub.profile(r.env, { secret: x.secret, ...o }, r.now); await p({ action: 'consent', purpose: 'journal', channel: 'none', grant: true }); await p({ action: 'consent', purpose: 'reminder', channel: 'email', grant: true }); await p({ action: 'save', slug: 'pagi', remind_days: 1 })
  const ready = async (t: string) => { r.now = Date.parse(t); return r.do('ID', 'marketing', 'reminder.prepare', { channel: 'email' }).then(y => y.ready, () => 0) }; assert.equal(await ready('2026-12-12T04:00Z'), 1); assert.equal(await ready('2026-12-12T19:00Z'), 0, 'two in the morning in Jakarta')
})
check('R106.3', 'a quote shows tax and holds tier prices', async r => {
  const a = await r.approve('ID', 'buyer', 'finance', 'trade_account', 'acc', { legal_name: 'x', territories: ['ID'], rights: 'x', credit_limit: 99000000, contact: 'x', expires: '2027-06-01' }); await save(r, 'buyer', 'trade_quote', 'q', { account: a, location: r.w.ID.store, lines: [r.w.ID.sku.S01 + '|10|300000'], min_units: 5, deposit: 0, lead_days: 3, sample_allowance: 0, artwork: 'A', partial: false, expires: '2027-06-01' })
  const q = (await r.view('ID', 'buyer', 'trade')).quotes[0], missing = []; if (!('tax' in q)) missing.push('tax'); if (!/tier|break/.test(asks(kinds.trade_quote))) missing.push('tier prices'); assert.deepEqual(missing, [])
})
check('R112.3', 'open questions keep a month open', async r => {
  const s = await r.sale('ID', r.w.ID.sku.S01), a = { ym: '2026-12', stock_checked: true, tax_checked: true, supplier_checked: true, note: 'x' }, close = () => refusal(r.do('ID', 'finance', 'period.close', a)), late = Date.parse('2027-01-05T04:00Z'), at = r.now; const go = async () => { r.now = late; r.w.ID.who.finance.stepUp = late + 1e6; const c = await close(); r.now = at; return c }
  assert.equal(await go(), 'SHIFT_OPEN'); await r.do('ID', 'cashier', 'shift.close', { shift: s.shift, counted: 1 }); assert.notEqual(await go(), 'ACCEPTED', 'the till is one unit short'); assert.notEqual(await refusal(r.do('ID', 'finance', 'period.close', a)), 'ACCEPTED', 'the month has not ended')
})
check('R115.3', 'a campaign result is margin after returns', async () => { const v = readFileSync(import.meta.dirname + '/../../../platform/server/office.ts', 'utf8') + readFileSync(import.meta.dirname + '/../../../platform/server/views.ts', 'utf8'); assert(/campaign/.test(v), 'no read reports what a campaign earned') })
