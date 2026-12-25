// The daily office jobs, on a phone and at a desk: bank lines, purchase orders, lot releases, prices, records and slots in another time zone.
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { after, before, test } from 'node:test'
import { totp } from '../../server/auth.ts'
import { serve } from '../server.ts'

const require = createRequire(import.meta.url), trouble = [], day = n => new Date(Date.now() + n * 864e5).toISOString().slice(0, 10)
let base = process.env.BASE_URL, browser, server, sku, at
before(async () => {
  if (!process.env.BASE_URL) {
    server = await serve(); base = server.base
  }
  let chromium; try { ({ chromium } = require('playwright')) } catch { ({ chromium } = require('playwright-core')) }
  browser = await chromium.launch(); const m = await person('manager'), items = (await api(m, 'catalogue')).items; sku = Object.fromEntries(items.map(k => [k.code, k.id])); at = (await api(m, 'organisation')).locations.find(l => l.kind === 'store').id; await m.context().close()
})
after(async () => { await browser?.close(); server?.stop() })
async function person(role, path = '/staff', width = 390, market = 'MY') {
  const c = await browser.newContext({ viewport: { width, height: 844 }, timezoneId: 'Asia/Jakarta' }); await c.addInitScript(() => localStorage.setItem('rona.lang', '2'))
  const p = await c.newPage(); p.setDefaultTimeout(12000); p.on('pageerror', e => trouble.push(`${role}: ${e.message}`)); p.on('console', m => m.type() === 'error' && /Content Security|React|Warning/.test(m.text()) && trouble.push(`${role}: ${m.text()}`))
  await p.goto(`${base}/__dev/login?as=${role}&market=${market}&to=${encodeURIComponent(path)}`); await p.locator('main h1').first().waitFor(); return p
}
const api = (p, path) => p.evaluate(async x => (await fetch('/api/v1/staff/' + x)).json(), path)
const send = async (p, path, body) => { const r = await p.evaluate(async ([path, body]) => (await fetch('/api/v1/' + path, { method: 'POST', headers: { 'content-type': 'application/json', 'x-rona': '1', 'idempotency-key': crypto.randomUUID() }, body: JSON.stringify(body) })).json(), [path, body]); assert.ok(!r.error, path + ' ' + JSON.stringify(r)); return r }
const act = (p, op, input) => send(p, 'staff/do/' + op, input), button = (p, name) => p.getByRole('button', { name, exact: true }).first(), dialog = p => p.locator('dialog[open]'), gone = p => dialog(p).waitFor({ state: 'detached' })
const wide = async p => assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'nothing runs off the side')
const lose = (p, op) => p.route('**/api/v1/staff/do/' + op, async r => { await r.fetch(); await r.fulfill({ status: 502, body: '' }) }, { times: 1 })

for (const width of [390, 1280]) test(`bank lines at ${width} px: a sure payment in one tap, a doubtful one is looked at, a charge has a note`, async () => {
  const f = await person('finance', '/staff', width), n = 'T' + width, paid = []
  for (let i = 0; i < 2; i++) { const q = await send(f, 'shop/quote', { market: 'MY', location: at, lines: [{ sku: sku[i ? 'S02' : 'S01'], qty: 1 }], fulfil: 'pickup' }), o = await send(f, 'shop/order', { quote: q.id, secret: (n + i + Date.now()).repeat(4), total: q.total, lang: 2 }); await act(f, 'tender.record', { order: o.id, kind: 'transfer', amount: q.total, evidence: 'provider_confirmed', reference: `TRF-${n}-${i}` }); paid.push(q.total) }
  await act(f, 'bank.import', { account: 'MAIN', rows: [{ reference: `TRF-${n}-0 AINA`, amount: paid[0], day: day(0) }, { reference: 'IBG ' + n, amount: paid[1], day: day(0) }, { reference: 'CHARGE ' + n, amount: -1200, day: day(-1) }] })
  await f.goto(base + '/staff/payments?part=bank'); const row = t => f.locator('main tr').filter({ hasText: t }), state = async t => (await api(f, 'settlements')).bank.find(b => b.reference === t).state
  await lose(f, 'bank.match'); const one = row(`TRF-${n}-0 AINA`).getByRole('button', { name: /^Match/ }); await wide(f); await one.click(); await f.getByText('It was saved after all').or(f.getByText(/may or may not/)).first().waitFor(); if (await one.count()) await one.click().catch(() => {})
  await row(`TRF-${n}-0 AINA`).getByRole('button').first().waitFor({ state: 'detached' }); assert.equal(await state(`TRF-${n}-0 AINA`), 'matched')
  const doubt = row('IBG ' + n); assert.equal(await doubt.getByRole('button', { name: /^Match/ }).count(), 0, 'an amount alone is no proof'); await doubt.getByRole('button', { name: /^(Check|Find)/ }).click()
  const tick = dialog(f).locator('label').filter({ hasText: `TRF-${n}-1` }); if (!await tick.locator('input').isChecked()) await tick.click(); await dialog(f).getByText('Equal to the bank line.').waitFor(); await wide(f); await dialog(f).locator('button[type=submit]').click(); await gone(f); assert.equal(await state('IBG ' + n), 'matched')
  await row('CHARGE ' + n).getByRole('button', { name: /^What it was for/ }).click(); const book = dialog(f).locator('button[type=submit]'); assert.ok(await book.isDisabled(), 'a reason comes first'); await dialog(f).getByLabel('This money paid for').selectOption({ label: 'Bank charge' }); assert.ok(await book.isDisabled(), 'a charge needs a note'); await dialog(f).getByLabel('Note').fill('Monthly fee'); await wide(f); await book.click(); await gone(f); assert.equal(await state('CHARGE ' + n), 'matched')
  // Money that is no buyer's payment is booked for what it is.
  await act(f, 'bank.import', { account: 'MAIN', rows: [{ reference: 'RENT ' + n, amount: -5000, day: day(-1) }, { reference: 'OWNER ' + n, amount: 9000, day: day(-1) }] }); await f.reload(); await row('RENT ' + n).getByRole('button', { name: /^What it was for/ }).click(); await dialog(f).getByLabel('This money paid for').selectOption({ label: 'Rent' }); await dialog(f).getByLabel('Note').fill('December'); await book.click(); await gone(f); assert.equal(await state('RENT ' + n), 'matched')
  await row('OWNER ' + n).getByRole('button', { name: /^(Check|Find)/ }).click(); await button(f, 'Not a buyer’s payment').click(); await dialog(f).getByLabel('This money came from').selectOption({ label: 'Owner' }); await dialog(f).getByLabel('Note').fill('Start money'); await wide(f); if (process.env.SHOTS) await f.screenshot({ path: `${process.env.SHOTS}/bank-${width}.png` }); await book.click(); await gone(f); assert.equal(await state('OWNER ' + n), 'matched'); await f.context().close()
})
test('sending stock from a place whose goods still wait for their check says so', async () => {
  const p = await person('warehouse', '/staff', 390), place = (await api(p, 'organisation')).locations.find(l => l.kind === 'warehouse').id
  await act(p, 'lot.receive', { location: place, sku: sku.S01, code: 'WAITING-1', ownership: 'own', unit_cost: 9000, good: 5, damaged: 0 }); await p.goto(base + '/staff/transfers?do=send'); await dialog(p).getByLabel('From').selectOption(place); await dialog(p).getByText('No lot here can be sent. 5 units here still wait for their lot check.').waitFor(); await wide(p); await p.context().close()
})
for (const width of [390, 1280]) test(`what to buy at ${width} px: the list becomes one order for each supplier, never under its minimum`, async () => {
  const b = await person('buyer', '/staff', width), sup = (await api(b, 'purchasing')).suppliers.find(x => x.state === 'approved'), was = await act(b, 'po.save', { supplier: sup.id, terms: '30 days', lines: [{ sku: sku.P01, ordered: 12, min_units: 12, unit_cost: 9100 }] })
  // Two stores are short of one product, and a second product was never bought here.
  await b.route('**/api/v1/staff/reorder**', async r => { const x = await (await r.fetch()).json(), row = (code, location, suggest) => ({ sku: sku[code], code, volume_ul: 50000, name: 'Scent ' + code, field: 'house', location, store: location, free: 1, transit: 0, demand: 9, incoming: 0, suggest }); await r.fulfill({ json: { ...x, items: [row('P01', 'one', 5), row('P01', 'two', 3), row('S01', 'one', 4), row('S02', 'one', 0)] } }) })
  await b.goto(base + '/staff/partners'); await b.getByRole('link', { name: 'What to buy' }).click(); const list = b.getByRole('table', { name: 'Suggested orders' }); await list.getByText(sup.name).waitFor(); assert.match(await list.innerText(), /12 × Scent P01/); assert.match(await list.innerText(), /No supplier known yet[^]*4 × Scent S01/); assert.ok(!(await list.innerText()).includes('S02')); await wide(b)
  if (process.env.SHOTS) await b.screenshot({ path: `${process.env.SHOTS}/buy-${width}.png`, fullPage: true })
  await list.locator('tr').filter({ hasText: sup.name }).getByRole('button', { name: /^Check and order/ }).click(); assert.equal(await dialog(b).getByLabel('Ordered').inputValue(), '12'); await dialog(b).locator('button[type=submit]').click(); await gone(b)
  const made = (await api(b, 'purchasing')).orders.find(o => o.supplier === sup.id); assert.notEqual(made.id, was.id); assert.deepEqual(made.lines.map(l => [l.ordered, l.min_units, l.unit_cost]), [[12, 12, 9100]]); assert.equal(made.terms, '30 days')
  await list.locator('tr').filter({ hasText: 'No supplier known yet' }).getByRole('button', { name: /^Check and order/ }).click(); assert.equal(await dialog(b).getByLabel('Ordered').inputValue(), '4'); await dialog(b).locator(`option[value=${sku.S01}]`).waitFor({ state: 'attached' }); assert.equal(await dialog(b).getByLabel('SKU').inputValue(), sku.S01); assert.ok(await dialog(b).locator('button[type=submit]').isDisabled(), 'the supplier and the cost are still to fill in'); await wide(b)
  if (process.env.SHOTS) await b.screenshot({ path: `${process.env.SHOTS}/buy2-${width}.png` }); await b.context().close()
})
for (const width of [390, 1280]) test(`supplier bills at ${width} px: a bill is written down, shown as due and paid by the bank line that fits`, async () => {
  const b = await person('buyer'), sup = (await api(b, 'purchasing')).suppliers[0].id, order = await act(b, 'po.save', { supplier: sup, lines: [{ sku: sku.P01, ordered: 5, unit_cost: 1000 }] }), number = (await api(b, 'purchasing')).orders.find(o => o.id === order.id).number; await b.context().close()
  const f = await person('finance', '/staff/partners', width), box = f.locator('section').filter({ has: f.getByRole('heading', { name: new RegExp('^' + number) }) }).last(), n = 'F' + width, cents = width * 10; await box.getByRole('button', { name: 'Record invoice' }).click(); await dialog(f).getByLabel('Number').fill(n); await dialog(f).getByLabel('Amount').fill(String(cents / 100)); await dialog(f).getByLabel(/^Due/).fill(day(-1)); await dialog(f).locator('button[type=submit]').click(); await gone(f)
  await f.goto(base + '/staff/partners?part=bills'); const row = f.locator('main tr').filter({ hasText: n }); await row.getByText('Past due').waitFor(); await row.getByText(/Billed .* more/).waitFor(); await wide(f); if (process.env.SHOTS) await f.screenshot({ path: `${process.env.SHOTS}/bills-${width}.png`, fullPage: true })
  await act(f, 'bank.import', { account: 'MAIN', rows: [{ reference: 'SUP ' + n, amount: -cents, day: day(0) }] }); await f.goto(base + '/staff/payments?part=bank'); await f.locator('main tr').filter({ hasText: 'SUP ' + n }).getByRole('button', { name: /^What it was for/ }).click()
  const bill = dialog(f).getByRole('checkbox', { name: new RegExp(n) }), go = dialog(f).locator('button[type=submit]'); assert.ok(await bill.isChecked(), 'the bill of the same amount is already chosen'); await bill.uncheck(); assert.ok(await go.isDisabled(), 'without a bill it needs a note'); await bill.check(); await wide(f); if (process.env.SHOTS) await f.screenshot({ path: `${process.env.SHOTS}/paybill-${width}.png` }); await go.click(); await gone(f)
  await f.goto(base + '/staff/partners?part=bills'); await f.locator('main h1').waitFor(); assert.ok(!(await api(f, 'purchasing')).bills.some(x => x.number === n)); await f.context().close()
})
for (const width of [390, 1280]) test(`purchase order at ${width} px: the last cost is filled in, a reload keeps the order, and it can be repeated`, async () => {
  const b = await person('buyer', '/staff', width), sup = (await api(b, 'purchasing')).suppliers[0].id; await act(b, 'po.save', { supplier: sup, terms: '30 days', lines: [{ sku: sku.P01, ordered: 12, unit_cost: 9100 }] })
  await b.goto(base + '/staff/partners'); await button(b, 'New purchase order').click(); await dialog(b).locator(`option[value=${sku.P01}]`).waitFor({ state: 'attached' }); assert.equal(await dialog(b).getByLabel('SKU').inputValue(), sku.P01); assert.equal(await dialog(b).getByLabel('Unit cost').inputValue(), '91.00'); await dialog(b).getByLabel('Ordered').fill('24'); await dialog(b).getByText(/RM\s?2,184\.00/).waitFor(); await wide(b)
  await b.waitForTimeout(200); await b.reload(); await button(b, 'New purchase order').click(); assert.equal(await dialog(b).getByLabel('Ordered').inputValue(), '24'); await dialog(b).locator('button[type=submit]').click(); await gone(b); const now = async () => (await api(b, 'purchasing')).orders; assert.equal((await now())[0].lines[0].ordered, 24)
  const n = (await now()).length; await button(b, 'Order again').click(); assert.equal(await dialog(b).getByLabel('Ordered').inputValue(), '24'); await dialog(b).locator('button[type=submit]').click(); await gone(b); assert.equal((await now()).length, n + 1); await button(b, 'New purchase order').click(); assert.equal(await dialog(b).getByLabel('Ordered').inputValue(), '', 'a placed order is forgotten'); await b.context().close()
})
for (const width of [390, 1280]) test(`a lot at ${width} px: read the file, approve and release in one go, by someone who did not receive it`, async () => {
  const [w, st, sa] = await Promise.all([person('warehouse'), person('studio'), person('safety', '/staff', width)]), code = 'T' + width, lot = await act(w, 'lot.receive', { location: at, sku: sku.S01, code, ownership: 'own', unit_cost: 3000, expiry: day(700), good: 4, damaged: 0 })
  await sa.goto(base + '/staff/lots/' + lot.id); await sa.getByText('Batch release file: not added yet.').waitFor(); assert.equal(await button(sa, 'Approve file and release').count(), 0)
  const d = await act(st, 'doc.save', { kind: 'lotfile', subject: lot.id, data: { batch: 'B-77', quality: 'pass', retention_sample: 'Shelf 4', packaging_copy: 'P-3', documents: ['coa.pdf'] } }); await act(st, 'doc.move', { id: d.id, rev: 1, to: 'review', reason: 'Ready' })
  await sa.goto(base + '/staff/records'); await sa.getByRole('heading', { name: 'Needs attention' }).waitFor(); await wide(sa); await sa.goto(base + '/staff/records/lotfile'); await sa.locator('main').getByText(code, { exact: true }).first().waitFor(); await wide(sa)
  await sa.goto(base + '/staff/lots?state=quarantine'); await wide(sa); await sa.getByRole('link', { name: code }).click(); await button(sa, 'Approve file and release').click(); await dialog(sa).getByText('Shelf 4').waitFor(); await wide(sa); await lose(sa, 'lot.release'); await dialog(sa).getByLabel('Reason').fill('Checked'); const go = dialog(sa).locator('button[type=submit]'); await go.click(); await dialog(sa).getByText(/It was saved after all|may or may not/).first().waitFor(); if (await dialog(sa).count()) await go.click().catch(() => {}); await gone(sa)
  assert.equal((await api(sa, 'lot?id=' + lot.id)).state, 'released'); assert.equal((await api(sa, 'doc?id=' + d.id)).state, 'approved'); await wide(sa); for (const p of [w, st, sa]) await p.context().close()
})
test('a price is changed from its row, and the approver sees the price now', async () => {
  const f = await person('finance', '/staff/prices'), o = await person('owner'); await f.locator('main tr').filter({ hasText: 'S02' }).getByRole('button', { name: /^Change price/ }).click(); await dialog(f).getByLabel('Amount').fill('32'); await dialog(f).getByLabel('Reason').fill('Clearance'); await dialog(f).locator('button[type=submit]').click(); await dialog(f).getByText('Waiting for approval').first().waitFor()
  await o.goto(base + '/staff/approvals'); await o.locator('main tr').filter({ hasText: 'S02' }).getByRole('button').first().click(); await dialog(o).getByText('Price now').waitFor(); assert.match(await dialog(o).innerText(), /129\.00[^]*32\.00/); await wide(o); await f.context().close(); await o.context().close()
})
test('a slot in Bali planned from Jakarta is on Bali time', async () => {
  const o = await person('owner', '/staff', 1280, 'ID'), places = (await api(o, 'organisation')).locations, bali = places.find(l => l.name === 'Seminyak'), java = places.find(l => l.name === 'Senopati'), when = day(4), p = await person('manager&at=second', '/staff', 1280, 'ID'); await o.context().close()
  await p.route('**/api/v1/staff/organisation**', async r => { const x = await (await r.fetch()).json(); await r.fulfill({ json: { ...x, locations: [...x.locations.filter(l => l.id !== java.id), java] } }) }); await p.route('**/api/v1/staff/me', async r => { const x = await (await r.fetch()).json(); await r.fulfill({ json: { ...x, at: { ...x.at, 'slot.save': [bali.id, java.id] } } }) }); await p.goto(base + '/staff/visits')
  await button(p, 'Open a slot').click(); const d = dialog(p); await d.getByLabel('Service').selectOption({ label: 'Consultation' }); await d.getByLabel('Location').selectOption(java.id); await d.getByLabel('Starts').fill(when + 'T14:00'); await d.getByText('GMT+7').waitFor(); await d.getByLabel('Location').selectOption(bali.id); await d.getByText('GMT+8').waitFor(); assert.equal(await d.getByLabel('Starts').inputValue(), when + 'T14:00', 'the hour on the wall stays')
  await d.getByLabel('Staff member').selectOption({ index: 1 }); await d.getByLabel('English').check(); await d.locator('button[type=submit]').click(); await gone(p); assert.ok((await api(p, 'visits')).slots.some(s => s.location === bali.id && s.starts === Date.parse(when + 'T06:00:00Z'))); await p.context().close()
})
test('an office page that can not be read says so and can be tried again', async () => {
  const f = await person('finance'); for (const [view, path] of [['settlements', '/staff/payments?part=bank'], ['month', '/staff/month'], ['prices', '/staff/prices'], ['records', '/staff/records']]) { 
    // The button has to ask again by itself. Once the answer can come through, the page may also mend itself before the next press.
    let ok = false; await f.route(`**/api/v1/staff/${view}**`, r => ok ? r.continue() : r.abort()); await f.goto(base + path); await button(f, 'Try again').waitFor(); const asked = f.waitForRequest(q => q.url().includes('/api/v1/staff/' + view)); await button(f, 'Try again').click(); await asked
    ok = true; await button(f, 'Try again').click({ timeout: 3000 }).catch(() => {}); await button(f, 'Try again').waitFor({ state: 'detached' }); await wide(f) } await f.context().close()
})
test('no screen raised a script or security-policy error', () => assert.deepEqual(trouble, []))
test('each desk role starts its day from its own pages, and a page with one part shows no tab', async () => {
  for (const [who, first, all] of [['care', 'Customer care', 4], ['marketing', 'Publishing', 2], ['buyer', 'What to buy', 2], ['finance', 'Bank', 2], ['safety', 'Market files', 2], ['studio', 'Development', 2], ['channels', 'Marketplace', 2], ['owner', 'Approvals', 2]]) {
    const p = await person(who, '/staff', 390), nav = p.getByRole('navigation', { name: 'Start' }), links = await nav.locator('a').evaluateAll(a => a.map(x => x.getAttribute('href'))); assert.equal(links.length, all, who + ' ' + links); assert.match(await nav.locator('a').first().innerText(), new RegExp('^' + first)); await wide(p)
    for (const to of links) { await p.goto(base + to); await p.locator('main h1').waitFor(); assert.equal(await p.getByText('Page not found').count(), 0, who + ' ' + to) }
    await p.context().close()
  }
  const b = await person('buyer', '/staff/prices', 390); await b.getByRole('link', { name: /Pagi 30 ml/ }).waitFor(); assert.equal(await b.locator('main').getByRole('navigation', { name: 'Prices' }).count(), 0); await b.goto(base + '/staff/organisation'); await b.locator('main h1').waitFor(); await b.context().close()
  const o = await person('care', '/staff/orders', 390); await o.getByLabel('Order number').fill('NOPE-1'); await o.getByText('No orders match.').waitFor(); await o.context().close()
})
test('on a phone the office lists take short rows, and a market lists its own product file only', async () => {
  const o = await person('owner', '/staff/people', 390), row = o.getByRole('table', { name: 'Staff access' }).locator('tbody tr').first(); await row.waitFor(); assert.ok((await row.boundingBox()).height < 130, 'a person takes a short row'); await row.getByRole('button', { name: 'Change access' }).click(); await dialog(o).getByLabel('Role').first().waitFor(); await wide(o)
  await o.goto(base + '/staff/audit'); const first = o.locator('main tbody tr').first(); await first.waitFor(); assert.ok((await first.boundingBox()).height < 100, 'an entry takes a short row'); await first.getByRole('button').click(); await dialog(o).getByText('Object', { exact: true }).first().waitFor(); await wide(o)
  // An opened entry tells what was entered in words: no raw data, no code of a choice, no bare moment.
  await o.addInitScript(() => localStorage.setItem('rona.lang', '0')); await o.goto(base + '/staff/audit')
  await o.locator('main tbody tr').filter({ hasText: 'Jadwal kunjungan disimpan' }).first().getByRole('button').click(); const told = await dialog(o).innerText(); assert.match(told, /Konsultasi/); assert.match(told, /Indonesia, Melayu, English/); assert.doesNotMatch(told, /[{}"]|\d{13}|Starts|Langs/); await o.addInitScript(() => localStorage.setItem('rona.lang', '2'))
  // No list shows an internal number, also while the names are still on their way.
  await o.route(/api\/v1\/staff\/(organisation|catalogue)(\?|$)/, async r => { await new Promise(ok => setTimeout(ok, 1500)); await r.continue().catch(() => {}) })
  for (const to of ['/staff/audit', '/staff/people', '/staff/partners?part=suppliers']) { await o.goto(base + to); await o.locator('main tbody tr').first().waitFor(); assert.doesNotMatch(await o.locator('main').innerText(), /\b[a-z]{1,2}_[0-9a-f]{18}\b/, to) }
  await o.unroute(/api\/v1\/staff\/(organisation|catalogue)(\?|$)/)
  await o.goto(base + '/staff/organisation'); await o.locator('main tbody tr').first().waitFor(); assert.ok((await o.locator('main tbody tr').first().boundingBox()).height < 110); await wide(o); await o.context().close()
  for (const [market, own, other] of [['MY', 'NPRA', 'BPOM'], ['ID', 'BPOM', 'NPRA']]) { const p = await person('safety', '/staff/records', 390, market); await p.locator('main').getByRole('link', { name: new RegExp(own) }).first().waitFor(); assert.equal(await p.locator('main').getByRole('link', { name: new RegExp(other) }).count(), 0, market); await p.context().close() }
})
test('a percentage is typed the way people say it, for a tax rule and for a promotion', async () => {
  const f = await person('finance', '/staff/records/tax', 390); await button(f, 'New record').click(); const d = dialog(f), rate = d.getByLabel('Rate', { exact: true }); await d.getByLabel('Tax class').fill('luxury'); await d.getByLabel('Label').fill('Luxury rate'); await d.getByLabel('Text on the invoice').fill('Made-up'); await d.getByLabel('Starts').fill(day(3))
  await rate.fill('1100'); await button(d, 'Save').click(); await d.locator('[aria-invalid=true]').first().waitFor(); await rate.fill('11,5'); await button(d, 'Save').click(); await gone(f); assert.equal((await api(f, 'docs?kind=tax')).items.find(x => x.data.tax_class === 'luxury').data.rate_bp, 1150)
  await f.locator('main tbody button').filter({ hasText: 'luxury' }).first().click(); await d.getByText('11.5%').waitFor(); await f.addInitScript(() => localStorage.setItem('rona.lang', '1')); await f.goto(base + '/staff/records/tax'); await f.locator('main tbody button').filter({ hasText: 'luxury' }).first().click(); await d.locator('li').filter({ hasText: 'dibuat' }).waitFor(); await f.context().close()
  const m = await person('marketing', '/staff/prices?part=promotion', 390); await button(m, 'New record').click(); const e = dialog(m), value = e.getByLabel('Value', { exact: true }); await e.getByLabel('Type').waitFor(); assert.equal(await value.count(), 0, 'the figure waits for its type'); await e.getByLabel('Type').selectOption('percent'); await value.fill('10'); await e.getByLabel('Type').selectOption('amount'); assert.equal(await value.inputValue(), '', 'ten percent never turns into an amount')
  await e.getByLabel('Type').selectOption('percent'); await value.fill('10'); await e.getByLabel('Minimum basket').fill('0'); await e.getByLabel('Priority').fill('1'); await e.getByLabel('Code').fill('TEN'); await e.getByLabel('Funded by').selectOption('seller'); await e.getByLabel('Starts').fill(day(0)); await e.getByLabel(/^(Expires|Valid until|Ends)/).fill(day(9)); await e.getByRole('checkbox', { name: /Rona website|Web/ }).first().check(); await button(e, 'Save').click(); await gone(m)
  assert.equal((await api(m, 'docs?kind=promotion')).items.find(x => x.data.code === 'TEN').data.value, 1000); await wide(m); await m.context().close()
})
test('the parts of a product are filled in field by field, with the cost of one unit beneath', async () => {
  for (const width of [390, 1280]) {
    const s = await person('studio', '/staff/development?part=bom', width), d = dialog(s), name = 'Bottle ' + width; await button(s, 'New record').click(); await d.getByLabel('Name').fill(name); await d.getByLabel('Unit cost').fill('9.00'); await d.getByLabel('Share that is usable').fill('90'); await d.getByText('RM 10.00').waitFor(); await button(d, 'Add').click()
    await d.getByLabel('Name').nth(1).fill('Pump'); await d.getByLabel('Units').nth(1).fill('2'); const subject = d.locator('select').first(); await subject.selectOption({ index: 1 }); await d.getByLabel('Carton', { exact: true }).fill('v4'); await d.getByLabel('Carton that was reviewed').fill('v4'); await d.getByLabel('Freight').fill('1.20')
    const saved = async () => (await api(s, 'docs?kind=bom')).items.find(x => x.data.components[0].startsWith(name)); await button(d, 'Save').click(); await d.locator('fieldset p.text-bad').waitFor(); assert.equal(await saved(), undefined, 'a part without a cost is refused, never counted as free')
    await d.getByLabel('Unit cost').nth(1).fill('2.50'); await d.getByText('RM 15.00').waitFor(); await wide(s); await button(d, 'Save').click(); await gone(s); assert.deepEqual((await saved()).data.components, [name + '|1|900|9000', 'Pump|2|250|10000'])
    await s.locator('main tbody button').first().click(); await d.getByText(/Pump 2 × RM\s2\.50.*RM\s15\.00/).first().waitFor(); await wide(s); await s.context().close()
  }
})
test('a record page leads to the full form, and what stays there is picked by name', async () => {
  const roads = { finance: { promotion: 'Promotion', tax_profile: 'Seller' }, buyer: { supplier: 'Supplier', trade_account: 'Accounts', consignment: 'Consignment terms' }, marketing: { creator: 'Creators', campaign: 'Campaigns', season: '' }, studio: { bom: 'Components and cost' }, adviser: { personal: '', care: '' } }
  for (const [role, kinds] of Object.entries(roads)) {
    const p = await person(role, '/staff', 390)
    for (const [kind, part] of Object.entries(kinds)) {
      await p.goto(base + '/staff/records/' + kind); const road = p.locator('main').getByRole('link', { name: /^Fill in and change under / }); await road.waitFor(); assert.equal(await button(p, 'New record').count(), 0, kind); await wide(p)
      const href = await road.getAttribute('href'); await road.click(); await p.waitForURL(base + href); await p.locator('main h1').waitFor()
      if (part) await p.locator('main').locator('[role=tab][aria-selected=true],[aria-current]').filter({ hasText: part }).first().waitFor({ timeout: 10000 }).catch(() => assert.fail(`${kind} opens its own part`))
    }
    await p.context().close()
  }
  const f = await person('finance', '/staff/records/tax', 390); await button(f, 'New record').click(); await dialog(f).getByLabel('Tax class').waitFor(); assert.equal(await dialog(f).getByLabel('About').count(), 0, 'nothing asks for a subject that nobody reads'); await f.context().close()
  const b = await person('buyer', '/staff/partners?part=suppliers', 390); await button(b, 'New record').click(); await dialog(b).getByRole('checkbox', { name: 'Shopee' }).waitFor(); await wide(b); await b.context().close()
  const m = await person('marketing', '/staff/fragrances', 390), scent = (await api(m, 'catalogue')).scents[0].id; await m.goto(base + '/staff/fragrances/' + scent + '?part=media'); await button(m, 'New record').click(); await dialog(m).getByRole('checkbox', { name: 'Shopee' }).waitFor(); await wide(m); await m.context().close()
})
test('words already in use are offered while typing: tax classes, people and lots', async () => {
  const offers = async (p, label) => { const box = dialog(p).getByLabel(label).first(); await box.waitFor(); const read = () => box.evaluate(e => [...(e.list?.options ?? [])].map(o => o.value)); let l = await read(); for (let i = 0; i < 40 && !l.length; i++) { await p.waitForTimeout(100); l = await read() } return l }
  for (const path of ['/staff/records/tax', '/staff/prices?part=tax']) { const f = await person('finance', path, 390); await button(f, 'New record').click(); assert.ok((await offers(f, 'Tax class')).includes('cosmetic'), path); await dialog(f).getByText(/exactly the same word/).waitFor(); await wide(f); await f.context().close() }
  const b = await person('buyer', '/staff/fragrances', 390); await button(b, 'New product').click(); assert.ok((await offers(b, /^Tax class/)).includes('cosmetic')); await b.context().close()
  const m = await person('manager', '/staff/operations', 390); await button(m, 'New review').click(); assert.ok((await offers(m, /^Owner/)).length > 3); await dialog(m).getByLabel('Topic').fill('Lamp'); await dialog(m).getByLabel(/^Owner/).fill('Someone outside'); await dialog(m).locator('button[type=submit]').click()
  for (let i = 0; i < 40 && !(await api(m, 'docs?kind=issue')).items.some(x => x.data.owner === 'Someone outside'); i++) await m.waitForTimeout(100); assert.ok((await api(m, 'docs?kind=issue')).items.some(x => x.data.owner === 'Someone outside'), 'another name stays possible'); await m.context().close()
  const s = await person('safety', '/staff/recalls?part=adverse', 390); await button(s, 'New record').click(); assert.ok((await offers(s, /^Lot/)).length > 0); assert.ok((await offers(s, 'Qualified reviewer')).length > 3); await wide(s); await s.context().close()
})
test('suggestions that arrive while somebody types do not interrupt them', async () => {
  const f = await person('finance', '/staff', 390); let let_go; const wait = new Promise(r => { let_go = r }); await f.route(/staff\/catalogue/, async r => { await wait; await r.continue() })
  await f.goto(base + '/staff/records/tax'); await button(f, 'New record').click(); const box = dialog(f).getByLabel('Tax class'); await box.click(); await f.keyboard.type('cos'); assert.equal(await box.evaluate(e => e.list?.options.length ?? 0), 0); let_go()
  for (let i = 0; i < 50 && !await box.evaluate(e => e.list?.options.length ?? 0); i++) await f.waitForTimeout(100); assert.ok(await box.evaluate(e => e.list?.options.length ?? 0) > 0); await f.keyboard.type('metic'); assert.equal(await box.inputValue(), 'cosmetic'); await f.context().close()
})
test('a form names every empty field at once, sends nothing, and goes to the first one', async () => {
  const f = await person('finance', '/staff/records/tax', 390); let sent = 0; f.on('request', r => { if (r.url().includes('/staff/do/')) sent++ }); await button(f, 'New record').click(); const d = dialog(f), focus = () => f.evaluate(() => document.activeElement?.labels?.[0]?.textContent)
  await button(d, 'Save').click(); await d.getByText('Not filled in yet.').first().waitFor(); assert.equal(await d.getByText('Not filled in yet.').count(), 5); assert.equal(await focus(), 'Tax class'); assert.equal(sent, 0); await wide(f); if (process.env.SHOTS) await f.screenshot({ path: process.env.SHOTS + '/need.png' })
  await d.getByLabel('Tax class').fill('gift'); assert.equal(await d.getByText('Not filled in yet.').count(), 4, 'a filled field loses its message'); await d.getByLabel('Label').fill('Gift'); await d.getByLabel('Text on the invoice').fill('Made-up'); await d.getByLabel('Starts').fill(day(3)); await d.getByLabel('Rate', { exact: true }).fill('abc'); await button(d, 'Save').click(); await d.getByText('Check Rate.').waitFor(); assert.equal(sent, 0)
  await d.getByLabel('Rate', { exact: true }).fill('90'); await button(d, 'Save').click(); await d.getByText('Check Rate.').waitFor(); assert.equal(sent, 1, 'the server judges the figure'); assert.equal(await focus(), 'Rate'); await f.context().close()
  const b = await person('buyer', '/staff/fragrances', 390); await button(b, 'New fragrance').click(); await dialog(b).locator('button[type=submit]').click(); await dialog(b).getByText('Not filled in yet.').first().waitFor(); assert.ok(await dialog(b).locator('[aria-invalid=true]').first().evaluate(e => e === document.activeElement && e.getBoundingClientRect().top >= 0 && e.getBoundingClientRect().bottom <= innerHeight), 'the first empty field is in view'); await wide(b); await b.context().close()
})
test('a button that waits for something says what, and lets go once it is there', async () => {
  const o = await person('owner', '/staff/people', 390), d = dialog(o); let sent = 0; o.on('request', r => { if (r.url().includes('/staff/do/')) sent++ }); await button(o, 'Invite staff').click(); const go = d.locator('button[type=submit]'); await go.click({ force: true }); await d.getByText('Still needed: Name, Username, Access.').waitFor(); await wide(o); if (process.env.SHOTS) await o.screenshot({ path: process.env.SHOTS + '/wants.png' })
  await d.getByLabel('Name', { exact: true }).fill('New Person'); await d.getByText('Still needed: Username, Access.').waitFor(); await d.getByLabel('Name', { exact: true }).press('Enter'); assert.equal(sent, 0); await d.getByLabel('Username').fill('new.person'); await d.getByLabel('Role').selectOption('adviser'); await d.getByLabel('Location').selectOption({ index: 1 }); await d.getByText(/^Still needed/).waitFor({ state: 'detached' }); assert.ok(await go.isEnabled()); await o.context().close()
  const b = await person('buyer', '/staff/trade', 390), q = dialog(b); await button(b, 'New quote').click(); await b.waitForTimeout(4300); const save = q.locator('button[type=submit]'); assert.equal((await save.textContent()).trim(), 'Save', 'a form that is not filled in is not at work'); await save.click({ force: true }); await q.getByText(/^Still needed: .*Unit price/).waitFor(); await q.getByText('Not filled in yet.').first().waitFor(); await wide(b); await b.context().close()
})
test('a half-filled window asks before it closes, and an empty one just closes', async () => {
  const f = await person('finance', '/staff/records/tax', 390), d = dialog(f), out = () => f.mouse.click(5, 5); await button(f, 'New record').click(); await d.getByLabel('Tax class').waitFor(); await out(); await gone(f)
  await button(f, 'New record').click(); await d.getByLabel('Tax class').fill('gift'); await out(); await gone(f); await button(f, 'New record').click(); await d.getByLabel('Tax class').fill('gift'); await d.getByLabel('Label').fill('Gift')
  for (const leave of [out, () => f.keyboard.press('Escape'), () => d.getByRole('button', { name: 'Close' }).click()]) { await leave(); await d.getByText('This form is not saved yet.').waitFor(); await wide(f); if (process.env.SHOTS) await f.screenshot({ path: process.env.SHOTS + '/leave.png' }); await d.getByRole('button', { name: 'Keep filling in' }).click(); assert.equal(await d.getByLabel('Label').inputValue(), 'Gift') }
  await out(); await d.getByRole('button', { name: 'Discard' }).click(); await gone(f); await button(f, 'New record').click(); assert.equal(await d.getByLabel('Label').inputValue(), '')
  await d.getByLabel('Tax class').fill('gift2'); await d.getByLabel('Label').fill('Gift'); await d.getByLabel('Rate', { exact: true }).fill('5'); await d.getByLabel('Text on the invoice').fill('Made-up'); await d.getByLabel('Starts').fill(day(3)); await button(d, 'Save').click(); await gone(f); await f.context().close()
})
test('figures and lists stay on the screen with text at twice the size', async () => {
  const big = await browser.browserType().launch({ args: ['--blink-settings=defaultFontSize=32'] }), was = browser; browser = big
  try { for (const [role, path] of [['finance', '/staff/books'], ['buyer', '/staff/transfers?part=reorder'], ['manager', '/staff/performance'], ['warehouse', '/staff/lots']]) { const p = await person(role, path, 390); await p.locator('main h1').waitFor(); await p.locator('main dl, main tbody tr, main form').first().waitFor(); await p.waitForTimeout(300); await wide(p); await p.context().close() } } finally { browser = was; await big.close() }
})
const taxRule = async (d, name) => { await d.getByLabel('Tax class').fill(name); await d.getByLabel('Label').fill('Gift'); await d.getByLabel('Rate', { exact: true }).fill('5'); await d.getByLabel('Text on the invoice').fill('Made-up'); await d.getByLabel('Starts').fill(day(3)) }
test('a sign-in that runs out covers the page and gives the half-filled form back to the same person only', async () => {
  const code = (secret, shift) => totp(secret, Math.floor(Date.now() / 30000) + shift), o = await person('owner', '/staff/people', 390), { invite } = await send(o, 'staff/do/staff.invite', { handle: 'timo', name: 'Timo Out', grants: ['finance'] }), { secret } = await send(o, 'enrol', { invite }), { key } = await send(o, 'enrol', { invite, code: await code(secret, -1) }); await o.context().close()
  const enter = async (p, shift) => { await p.getByLabel('Username').fill('timo'); await p.getByLabel('Access key').fill(key); await p.getByLabel('Authenticator code').fill(await code(secret, shift)); await button(p, 'Sign in').click() }
  const f = await person('finance', '/staff/records/tax', 390), d = f.locator('dialog[open]').filter({ hasText: 'Tax class' }), door = f.getByRole('dialog', { name: 'Sign in again to go on' })
  // Someone else signs in: nothing of the first person's work is left, and nothing was sent.
  await button(f, 'New record').click(); await taxRule(d, 'left'); await f.context().clearCookies(); await button(d, 'Save').click(); await door.waitFor(); await wide(f)
  assert.ok(await f.evaluate(() => { const r = document.querySelector('dialog[aria-label]').getBoundingClientRect(); return r.width === innerWidth && r.height === innerHeight && !document.elementFromPoint(20, innerHeight - 5).closest('form')?.textContent.includes('Tax class') }), 'the page behind is covered')
  if (process.env.SHOTS) await f.screenshot({ path: process.env.SHOTS + '/again.png' })
  await f.keyboard.press('Escape'); await f.keyboard.press('Escape'); await f.waitForTimeout(200); assert.ok(await door.isVisible(), 'Escape does not open the page')
  await enter(f, 0); await f.waitForURL(u => u.pathname === '/staff'); await f.getByText('Timo Out').first().waitFor({ state: 'attached' }); assert.equal(await f.locator('dialog[open]').count(), 0)
  // The same person signs in: the form is as it was, and the change goes out once by itself.
  await f.goto(base + '/staff/records/tax'); let sent = 0; f.on('response', r => { if (r.url().includes('doc.save') && r.ok()) sent++ }); await button(f, 'New record').click(); await taxRule(d, 'kept'); await f.context().clearCookies(); await button(d, 'Save').click(); await door.waitFor()
  await enter(f, 1); await door.waitFor({ state: 'detached' }); await gone(f); await f.locator('main tbody').getByText('kept').first().waitFor(); assert.equal(sent, 1); await f.context().close()
})
test('two people who change one record both keep what they entered', async () => {
  const f = await person('finance', '/staff/records/tax', 390), d = dialog(f); await button(f, 'New record').click(); await taxRule(d, 'shared'); await button(d, 'Save').click(); await gone(f)
  await f.locator('main tbody').getByText('shared').first().click(); await button(d, 'Edit').click(); await d.getByLabel('Label').fill('Mine')
  const rule = () => f.evaluate(async () => (await (await fetch('/api/v1/staff/docs?kind=tax')).json()).items.find(x => x.data.tax_class === 'shared')), r = await rule(); await send(f, 'staff/do/doc.save', { id: r.id, rev: r.rev, kind: 'tax', subject: r.subject, data: { ...r.data, label: 'Theirs', rate_bp: 700 } })
  await button(d, 'Save').click(); await d.getByText('Someone else has just changed this').waitFor(); await d.getByText('Label: Gift → Theirs (yours is used)').waitFor(); assert.ok(await d.getByText('Someone else has just changed this').evaluate(e => { const r = e.getBoundingClientRect(); return r.top >= 0 && r.bottom <= innerHeight })); await d.getByText(/^Rate: 5\s?% → 7\s?%$/).waitFor(); await wide(f); if (process.env.SHOTS) await f.screenshot({ path: process.env.SHOTS + '/theirs.png' })
  assert.equal(await d.getByLabel('Label').inputValue(), 'Mine'); assert.equal(await d.getByLabel('Rate', { exact: true }).inputValue(), '7'); await button(d, 'Save').click(); await gone(f); const now = await rule(); assert.deepEqual([now.data.label, now.data.rate_bp], ['Mine', 700]); await f.context().close()
})
test('a quote changed by two people keeps both changes', async () => {
  const b = await person('buyer', '/staff/trade', 390), me = await api(b, 'me'), units = (await api(b, 'catalogue')).items, [one, two] = ['S01', 'S02'].map(c => units.find(k => k.code === c)), account = (await act(b, 'doc.save', { kind: 'trade_account', subject: '', data: { legal_name: 'Hotel Dua', territories: [me.market], rights: 'Resale to guests', credit_limit: 900000000, contact: 'Made-up', addresses: ['Jalan Contoh 1'], expires: day(200) } })).id
  const location = (await api(b, 'trade')).locations?.[0]?.id ?? at, data = { account, location, lines: [`${one.id}|6|100000`], tiers: [], min_units: 1, deposit: 0, lead_days: 3, sample_allowance: 0, artwork: 'None', partial: false, expires: day(30) }, id = (await act(b, 'doc.save', { kind: 'trade_quote', subject: account, data })).id
  const doc = () => api(b, 'doc?id=' + id), theirs = async change => { const r = await doc(); await act(b, 'doc.save', { id, rev: r.rev, kind: 'trade_quote', subject: r.subject, data: { ...r.data, ...change } }) }, d = dialog(b)
  // They change the lines, this person the days: both stand.
  await b.goto(`${base}/staff/trade/quotes/${id}`); await button(b, 'Edit').click(); await d.getByLabel('Lead time (days)').fill('9'); await theirs({ lines: [`${one.id}|8|100000`, `${two.id}|2|50000`] })
  await button(d, 'Save').click(); await d.getByText('Someone else has just changed this').waitFor(); assert.equal(await d.getByLabel('Units', { exact: true }).count(), 2); assert.equal(await d.getByLabel('Units', { exact: true }).first().inputValue(), '8'); await wide(b); if (process.env.SHOTS) await b.screenshot({ path: process.env.SHOTS + '/quote.png' })
  await button(d, 'Save').click(); await gone(b); let r = await doc(); assert.equal(r.data.lead_days, 9); assert.equal(r.data.lines.length, 2)
  // Both change the lines: these stay, and theirs are shown.
  await b.reload(); await button(b, 'Edit').click(); await d.getByLabel('Units', { exact: true }).first().fill('5'); await theirs({ lines: [`${one.id}|7|100000`] }); await button(d, 'Save').click(); await d.getByText(/→ .* 7 × .*\(yours is used\)/).waitFor()
  await button(d, 'Save').click(); await gone(b); r = await doc(); assert.deepEqual(r.data.lines.map(l => l.split('|')[1]), ['5', '2']); await b.context().close()
})
test('closing a window puts the keyboard back where it was, also when one window opened the next', async () => {
  const f = await person('finance', '/staff/records/tax', 390), d = dialog(f), row = f.locator('main tbody button').first(), on = async l => { for (let i = 0; i < 30; i++) { if (await l.evaluate(e => e === document.activeElement)) return true; await f.waitForTimeout(50) } return false }
  await row.press('Enter'); await button(d, 'Edit').press('Enter'); await d.getByLabel('Tax class').waitFor(); await f.keyboard.press('Escape'); await gone(f); assert.ok(await on(row), 'the row that was opened'); await f.context().close()
  const m = await person('manager', '/staff/returns?do=take', 390); await dialog(m).waitFor(); await m.keyboard.press('Escape'); await gone(m); await m.waitForTimeout(200); assert.equal(await m.evaluate(() => document.activeElement.id), 'main'); await m.context().close()
})
test('a long list says that it goes on and grows without leaving the screen', async () => {
  // The server's side is in long-lists.test.ts. Here its answers are played, so that nobody has to save 150 records.
  const f = await person('finance', '/staff/records/tax', 390), one = (await api(f, 'docs?kind=tax')).items[0]
  await f.route('**/staff/docs?*', async r => { const n = +(new URL(r.request().url()).searchParams.get('n') ?? 100); await new Promise(ok => setTimeout(ok, 300)); await r.fulfill({ json: { items: Array.from({ length: Math.min(n, 150) }, (_, i) => ({ ...one, id: 'dc_' + i })), ...(n < 150 ? { more: true } : {}) } }) })
  await f.reload(); await f.getByText('100 rows are shown. There are more.').waitFor(); await wide(f); const rows = f.locator('main tbody tr'), more = f.getByRole('button', { name: 'Show more' }); assert.equal(await rows.count(), 100); await more.scrollIntoViewIfNeeded(); if (process.env.SHOTS) await f.screenshot({ path: process.env.SHOTS + '/more.png' })
  await more.click(); await f.waitForTimeout(100); assert.equal(await rows.count(), 100, 'the rows stay while more load'); await more.waitFor({ state: 'detached' }); assert.equal(await rows.count(), 150); await f.context().close()
})
test('payout orders can be narrowed to the ones not settled, and the total owed is on the page', async () => {
  const f = await person('finance', '/staff/settlement?tab=orders', 390); await f.getByText('Still owed by marketplaces').first().waitFor(); const all = await api(f, 'payoutorders'), open = await api(f, 'payoutorders?open=1')
  await f.locator('main').getByLabel('Only orders not settled, last 90 days').check(); await f.waitForTimeout(500)
  assert(open.items.every(o => !o.closed) && open.items.length <= all.items.length); if (open.items.length) assert.equal(await f.locator('main tbody tr').count(), open.items.length); else await f.getByText('Every order of the last 90 days is settled.').first().waitFor()
  await wide(f); if (process.env.SHOTS) await f.screenshot({ path: process.env.SHOTS + '/payout-orders.png' })
})
test('a no reaches the person who asked, with the name and the reason', async () => {
  const f = await person('finance', '/staff', 390), sku = (await api(f, 'catalogue')).items.find(k => k.code === 'S02').id, { pending } = await act(f, 'price.set', { sku, amount: 1000, reason: 'Clearance sale' }); assert.ok(pending)
  const o = await person('owner', '/staff'), no = await act(o, 'approval.decide', { id: pending, accept: false, reason: 'Far below cost' }); assert.equal(no.state, 'rejected', JSON.stringify(no)); await o.context().close()
  await f.reload(); await f.getByText('Your requests that were not approved').first().waitFor(); await f.goto(base + '/staff/approvals'); await f.locator('main tbody tr').filter({ hasText: 'rejected' }).first().getByRole('button').click(); await dialog(f).getByText('Far below cost').waitFor(); await dialog(f).getByText('Answered by').waitFor(); assert.equal(await dialog(f).getByText('Open until').count(), 0); await wide(f)
  await f.context().close()
})
test('a record that was sent back opens with who did it, why and what comes next', async () => {
  const s = await person('studio', '/staff', 390), lot = (await api(s, 'lots')).items[0].id, d = await act(s, 'doc.save', { kind: 'lotfile', subject: lot, data: { batch: 'B-1', quality: 'pass', retention_sample: 'S', packaging_copy: 'P', documents: ['x'] } }); assert.ok(d.id, JSON.stringify(d)); await act(s, 'doc.move', { id: d.id, rev: d.rev ?? 1, to: 'review', reason: 'Ready' })
  const q = await person('safety', '/staff'), back = await act(q, 'doc.move', { id: d.id, rev: d.rev ?? 1, to: 'draft', reason: 'A digit is missing' }); assert.equal(back.state, 'draft', JSON.stringify(back)); await q.context().close()
  await s.reload(); await s.getByRole('link', { name: /Batch release file: sent back to you/ }).first().click(); await s.locator('main tbody tr').filter({ hasText: 'draft' }).filter({ hasText: 'B-1' }).first().getByRole('button').first().click()
  await dialog(s).getByText(/sent this back: A digit is missing/).waitFor(); await dialog(s).getByText('Correct it, save it and send it for review again.').waitFor(); await wide(s); await s.context().close()
})
test('Back shows a list with its search and filters as they were left, and a link shows it fresh', async () => {
  const s = await person('manager', '/staff/lots', 1100), main = s.locator('main'), find = main.getByRole('searchbox'), code = (await api(s, 'lots?at=' + at)).items[0].code, store = main.getByRole('combobox').first()
  const left = async () => { await main.getByRole('link', { name: code, exact: true }).waitFor(); assert.equal(await find.inputValue(), code); await store.locator(`option[value="${at}"]`).waitFor({ state: 'attached' }); assert.equal(await store.inputValue(), at) }
  await find.fill(code); await store.selectOption(at); await main.getByRole('link', { name: code, exact: true }).click(); await s.waitForURL('**/staff/lots/*'); await s.goBack(); await left(); await s.reload(); await left()
  await s.getByRole('link', { name: 'Orders', exact: true }).first().click(); await s.waitForURL('**/staff/orders'); assert.equal(await main.getByRole('searchbox').inputValue(), ''); const state = main.getByLabel('Status'); await state.selectOption('done'); await s.goBack(); await left(); await s.goForward(); await main.getByRole('searchbox').waitFor(); assert.equal(await state.inputValue(), 'done')
  await s.goBack(); await left(); await s.getByRole('link', { name: 'Orders', exact: true }).first().click(); await main.getByLabel('Channel').waitFor(); await s.getByRole('link', { name: 'Stock and lots', exact: true }).first().click(); await s.waitForURL('**/staff/lots'); await find.waitFor(); assert.equal(await find.inputValue(), '', 'a link opens the page fresh')
  await s.context().close()
})
test('a short count opens a case in plain words that leads to the lot, where found units go back on sale', async () => {
  const w = await person('warehouse', '/staff'), l = (await api(w, 'lots?state=released&at=' + at)).items.find(x => x.stock.some(k => k.location === at && k.bucket === 'available' && k.qty > 2)), n = l.stock.find(k => k.location === at && k.bucket === 'available').qty
  const k = await act(w, 'count.submit', { location: at, lot: l.id, counted: n - 1 }), m = await person('manager', '/staff'); await act(m, 'count.approve', { id: k.id, accept: true, reason: 'Recounted' })
  await w.addInitScript(() => localStorage.setItem('rona.lang', '0')); await w.goto(base + '/staff/operations'); const row = w.locator('main tbody tr').filter({ hasText: 'Hitungan kurang 1 unit' }).filter({ hasText: l.code }).first(); await row.getByRole('button').first().click()
  await dialog(w).getByText(/Unit yang ditemukan dapat dijual lagi/).waitFor(); assert.doesNotMatch(await dialog(w).innerText(), /count:|ct_/); await wide(w); await dialog(w).getByRole('link', { name: new RegExp(l.code) }).click(); await w.waitForURL('**/staff/lots/' + l.id)
  await m.goto(base + '/staff/lots/' + l.id); await m.locator('main tbody tr').filter({ hasText: 'Unexplained' }).first().getByRole('button', { name: 'Move' }).click(); await dialog(m).getByText(/If the units turn up/).waitFor(); assert.ok(await dialog(m).locator('option', { hasText: 'Ready to sell' }).count()); await wide(m)
  await w.context().close(); await m.context().close()
})
test('whoever sent a transfer by mistake cancels it from the list', async () => {
  const w = await person('warehouse', '/staff'), l = (await api(w, 'lots?state=released&at=' + at)).items.find(x => x.stock.some(k => k.location === at && k.bucket === 'available' && k.qty > 2)), to = (await api(w, 'organisation')).locations.find(x => x.kind === 'warehouse').id, sent = await act(w, 'transfer.send', { lot: l.id, from: at, to, qty: 2 }); assert.ok(sent.id, JSON.stringify(sent))
  await w.goto(base + '/staff/transfers'); const row = w.locator('main tbody tr').filter({ hasText: l.code }).first(); await row.waitFor(); await wide(w); await row.getByRole('button', { name: 'Cancel transfer', exact: true }).click(); await dialog(w).getByText(/2 units go back to/).waitFor(); await dialog(w).getByLabel('Reason').fill('Wrong store'); await dialog(w).getByRole('button', { name: 'Cancel transfer', exact: true }).last().click()
  await gone(w).catch(() => {}); assert.ok(!(await api(w, 'lots')).transfers.some(x => x.id === sent.id)); await w.context().close()
})
test('a date typed wrong on receipt is corrected on the lot page', async () => {
  const w = await person('warehouse', '/staff'), code = 'FIX-' + Date.now().toString(36), r = await act(w, 'lot.receive', { location: at, sku: sku.S02, code, ownership: 'own', unit_cost: 1000, expiry: day(40), good: 2, damaged: 0 }); assert.ok(r.id, JSON.stringify(r))
  await w.goto(base + '/staff/lots/' + r.id); await w.getByRole('button', { name: 'Correct code or date' }).click(); assert.equal(await dialog(w).getByLabel('Lot code').or(dialog(w).getByLabel('Code')).first().inputValue(), code); await dialog(w).locator('input[type=date]').fill(day(400)); await dialog(w).getByLabel('Reason').fill('Read again'); await wide(w); await dialog(w).getByRole('button', { name: 'Correct code or date' }).click(); await gone(w)
  assert.equal(new Date((await api(w, 'lot?id=' + r.id)).expiry).toISOString().slice(0, 10), day(400)); assert.equal(await w.getByRole('button', { name: 'Correct the cost' }).count(), 0, 'the warehouse sees no cost'); await w.context().close()
})
test('a typing mistake in a brand, a store, a till or a new product is corrected where it stands', async () => {
  const fix = async (p, row, label, value) => { await row.getByRole('button', { name: 'Edit', exact: true }).click(); const f = dialog(p).getByLabel(label, { exact: true }); assert.notEqual(await f.inputValue(), ''); await f.fill(value); await wide(p); await dialog(p).getByRole('button', { name: 'Save', exact: true }).click(); await gone(p) }, end = Date.now().toString(36)
  const b = await person('buyer', '/staff'), h = await act(b, 'house.save', { name: 'Tset ' + end, kind: 'partner' }); assert.ok(h.id, JSON.stringify(h)); await b.goto(base + '/staff/fragrances?part=houses')
  await fix(b, b.locator('main tbody tr').filter({ hasText: 'Tset ' + end }), 'Name', 'Test ' + end); await b.locator('main tbody tr').filter({ hasText: 'Test ' + end }).waitFor()
  const k = await act(b, 'sku.save', { scent: (await api(b, 'sku?id=' + sku.S02)).scent, code: 'T5-' + end, kind: 'bottle', volume_ul: 5000 }); assert.ok(k.id, JSON.stringify(k)); await b.goto(base + '/staff/variants/' + k.id); await fix(b, b.locator('main'), 'Code', 'T50-' + end); assert.equal((await api(b, 'sku?id=' + k.id)).code, 'T50-' + end)
  await b.goto(base + '/staff/variants/' + sku.S02); await b.getByText('Edition', { exact: true }).first().waitFor(); assert.equal(await b.locator('main').getByRole('button', { name: 'Edit', exact: true }).count(), 0, 'a product with stock stays what it is'); await b.context().close()
  const m = await person('manager', '/staff'), till = await act(m, 'till.save', { location: at, name: 'Tlil ' + end }); assert.ok(till.id, JSON.stringify(till)); await m.goto(base + '/staff/shifts'); await fix(m, m.locator('main tbody tr').filter({ hasText: 'Tlil ' + end }), 'Name', 'Till ' + end); await m.locator('main tbody tr').filter({ hasText: 'Till ' + end }).waitFor(); await m.context().close()
  const o = await person('owner', '/staff/organisation'), place = (await api(o, 'organisation')).locations.find(x => x.id === at); await fix(o, o.locator('main tbody tr').filter({ hasText: place.name }).first(), 'Name', place.name + ' 2'); await o.locator('main tbody tr').filter({ hasText: place.name + ' 2' }).first().waitFor()
  assert.ok((await act(o, 'location.save', { id: at, name: place.name, kind: place.kind, tz: place.tz, pickup_capacity: place.pickup_capacity })).id); await o.context().close()
})
test('a visit time is changed and withdrawn on a phone, and its guests stay listed', async () => {
  const m = await person('manager', '/staff', 390), staff = (await api(m, 'operators')).items[0].id, starts = Math.ceil(Date.now() / 3600000) * 3600000 + 26 * 3600000 + 660000, made = await act(m, 'slot.save', { location: at, service: 'consultation', starts, langs: '2', operator: staff, capacity: 1 }); assert.ok(made.id, JSON.stringify(made))
  const mine = async () => (await api(m, 'visits')).slots.find(s => s.id === made.id), part = () => m.locator('main section').filter({ hasText: /:11/ }).first()
  await m.goto(base + '/staff/visits'); await part().getByRole('button', { name: 'Edit', exact: true }).click(); await dialog(m).getByLabel('Service').waitFor(); await dialog(m).locator('input[type=number], input[inputmode=numeric]').first().fill('2'); await wide(m); await button(dialog(m), 'Save').click(); await gone(m); assert.deepEqual([(await mine()).capacity, (await mine()).starts], [2, starts])
  assert.ok((await act(m, 'booking.make', { slot: made.id, name: 'Guest Who Called' })).id); await m.reload(); await part().getByRole('button', { name: 'Edit', exact: true }).click(); await dialog(m).getByText(/a guest has booked/).waitFor(); assert.equal(await dialog(m).getByLabel('Service').count(), 0); await m.keyboard.press('Escape'); await gone(m)
  await part().getByRole('button', { name: 'Withdraw slot' }).click(); await dialog(m).getByText(/Bookings cancelled with it: 1/).waitFor(); await dialog(m).getByLabel('Reason').fill('Adviser is ill'); await wide(m); await button(dialog(m), 'Withdraw slot').click(); await gone(m)
  await part().getByText('Withdrawn', { exact: true }).waitFor(); await part().getByText('Guest Who Called').waitFor(); assert.equal(await part().getByRole('button').count(), 0); await wide(m); await m.context().close()
})
test('a barcode typed on the wrong product is removed there', async () => {
  const b = await person('buyer', '/staff', 390), value = '899' + String(Date.now()).slice(-10), made = await act(b, 'alias.add', { kind: 'barcode', value, target: sku.S02 }); assert.ok(made.id, JSON.stringify(made)); await b.goto(base + '/staff/variants/' + sku.S02 + '?part=codes')
  const row = b.locator('main tbody tr').filter({ hasText: value }); await row.getByRole('button', { name: 'Remove code' }).click(); await dialog(b).getByLabel('Reason').fill('Wrong box'); await wide(b); await button(dialog(b), 'Remove code').click(); await gone(b); assert.ok(!(await api(b, 'sku?id=' + sku.S02)).aliases.some(a => a.value === value && a.state !== 'retired')); await b.context().close()
})
test('the books name what each entry is about and lead there, and a row keeps its button beside its details on a phone', async () => {
  const f = await person('finance', '/staff/books', 390), rows = f.getByRole('table', { name: 'Latest entries' }).locator('tbody tr'), lot = rows.filter({ hasText: 'Stock received' }).first(); await lot.waitFor(); assert.match(await lot.innerText(), /S0|V0|P0|TRIO|FIX|N-/); await wide(f)
  await lot.getByRole('button').click(); await dialog(f).getByText('About', { exact: true }).waitFor(); await dialog(f).getByRole('link').first().click(); await f.waitForURL('**/staff/lots/*'); await f.goto(base + '/staff/books'); await f.getByRole('button', { name: 'Inventory' }).first().click(); await f.waitForURL('**/inventory'); await f.locator('main tbody tr').first().waitFor(); await wide(f); await f.context().close()
  const m = await person('manager', '/staff/prices', 390), row = m.locator('main tbody tr').first(); await row.waitFor(); assert.ok((await row.boundingBox()).height < 90, 'a price takes a short row'); await wide(m); await m.context().close()
})
