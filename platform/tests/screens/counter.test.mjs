// The jobs around the counter, on a phone and a tablet: the drawer, goods and money going back, replacements, visits and samples.
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { after, before, test } from 'node:test'
import { serve } from '../server.ts'

const require = createRequire(import.meta.url), trouble = []
let base = process.env.BASE_URL, browser, server, s = {}
before(async () => {
  if (!process.env.BASE_URL) {
    server = await serve(); base = server.base
  }
  let chromium; try { ({ chromium } = require('playwright')) } catch { ({ chromium } = require('playwright-core')) }
  browser = await chromium.launch(); s = await prepare()
})
after(async () => { await browser?.close(); server?.stop() })

async function person(role, path = '/staff', width = 390) {
  const c = await browser.newContext({ viewport: { width, height: width < 500 ? 844 : 768 }, hasTouch: true }); await c.addInitScript(() => { localStorage.setItem('rona.lang', '2'); window.print = () => {} })
  const p = await c.newPage(); p.setDefaultTimeout(12000); p.on('pageerror', e => trouble.push(`${role}: ${e.message}`)); p.on('console', m => m.type() === 'error' && /Content Security|React|Warning/.test(m.text()) && trouble.push(`${role}: ${m.text()}`))
  await p.goto(`${base}/__dev/login?as=${role}&market=MY&to=${encodeURIComponent(path)}`); await p.locator('main').waitFor(); return p
}
const api = (p, path) => p.evaluate(async x => (await fetch('/api/v1/staff/' + x)).json(), path)
/** The supplier that may sell the brand of P01. */
const seller = async p => { const { house_id } = (await api(p, 'catalogue')).items.find(k => k.code === 'P01'); return (await api(p, 'purchasing')).suppliers.find(s => s.state === 'approved' && s.house === house_id) }
const send = (p, path, body) => p.evaluate(async ([path, body]) => (await fetch('/api/v1/' + path, { method: 'POST', headers: { 'content-type': 'application/json', 'x-rona': '1', 'idempotency-key': crypto.randomUUID() }, body: JSON.stringify(body) })).json(), [path, body])
const button = (p, name) => p.getByRole('button', { name, exact: true }).first(), dialog = p => p.locator('dialog[open]'), see = (p, text) => p.getByText(text).first().waitFor()
/** The change reaches the server and is saved, but the answer never arrives. A 502 is used because Chromium quietly resends a dropped request. */
const lose = (p, op) => p.route('**/api/v1/staff/do/' + op, async r => { await r.fetch(); await r.fulfill({ status: 502, body: '' }) }, { times: 1 })
/** No answers at all, until the returned function is called. */
async function dark(p) { await p.route('**/api/v1/**', r => r.abort()); return () => p.unroute('**/api/v1/**') }

async function prepare() {
  const m = await person('manager'), items = (await api(m, 'catalogue')).items, at = (await api(m, 'organisation')).locations.find(l => l.kind === 'store').id, sku = items.find(k => k.code === 'S01').id
  return { m, at, sku }
}
let c, shift
const sell = async () => { const q = await api(c, 'price?lines=' + encodeURIComponent(JSON.stringify([{ sku: s.sku, qty: 1 }]))), o = await send(c, 'staff/do/pos.sale', { shift, lines: [{ sku: s.sku, qty: 1 }], expect: q.total, tenders: [{ kind: 'cash', amount: q.total }] }); return api(c, 'order?id=' + o.id) }
const wide = async p => assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'nothing runs off the side')
/** Takes one bottle back by tapping, and leaves the finished dialog open. */
const back = async o => { await c.goto(base + '/staff/returns?do=take'); const d = dialog(c); await d.getByLabel('Number on the receipt').fill(o.number); await c.keyboard.press('Enter'); await d.locator('label:has(input[name=lot])').first().click(); await d.getByText('Sealed', { exact: true }).click(); await d.getByText('Damaged', { exact: true }).click(); await button(d, 'Receive goods').click(); await d.getByText('Goods received into quarantine').waitFor(); return d }

test('opening: the start page says the till is shut, and a half-finished count survives a reload', async () => {
  c = await person('cashier'); await c.getByRole('link', { name: 'Open the till' }).click(); await button(c, 'Count by note and coin').click(); await c.getByLabel(/RM\s?100/).first().fill('5'); await see(c, /RM\s?500\.00/)
  await c.reload(); await see(c, 'What you had not finished is still here.'); assert.equal(await c.getByLabel(/RM\s?100/).first().inputValue(), '5'); await button(c, 'Type a total').or(c.getByRole('button', { name: /total/i })).first().click(); assert.match(await c.getByLabel('Cash in the drawer').first().inputValue(), /500/)
  await button(c, 'Open the till').click(); await c.locator('#till-find').waitFor(); shift = (await api(c, 'till')).shift.id; assert.deepEqual(await c.evaluate(() => Object.keys(sessionStorage).filter(k => k.startsWith('rona.draft.cash'))), [], 'a used count is gone')
  await c.goto(base + '/staff'); await c.getByRole('link', { name: 'Till', exact: true }).last().waitFor(); assert.equal(await c.getByRole('link', { name: 'Open the till' }).count(), 0)
})
test('the start page keeps its jobs in reach when the figures can not be read', async () => {
  const p = await person('cashier'); await p.route('**/api/v1/staff/console**', r => r.abort()); await p.reload(); await p.getByRole('navigation', { name: 'Start' }).getByRole('link', { name: 'Take goods back' }).waitFor(); await button(p, 'Try again').waitFor(); await wide(p); await p.context().close()
})
test('Rona opened without a server says what to do at the counter, and opens by itself when the server is back', async () => {
  const p = await person('cashier'); await p.route('**/api/**', r => r.abort()); await p.reload(); await p.getByRole('heading', { name: 'Rona can’t be reached' }).waitFor(); assert.equal(await p.locator('main ol li').count(), 4); await wide(p)
  await button(p, 'Try again').click(); await p.getByRole('heading', { name: 'Rona can’t be reached' }).waitFor(); await p.unroute('**/api/**'); await p.getByRole('navigation', { name: 'Start' }).waitFor({ timeout: 12000 }); await p.context().close()
})
for (const width of [390, 1024]) test(`a web order at ${width} px is announced, rings once the sound is on, and counts on the tab`, async () => {
  const f = await person('finance'), item = { market: 'MY', location: s.at, lines: [{ sku: s.sku, qty: 1 }], fulfil: 'pickup' }
  const order = async () => { const q = await send(f, 'shop/quote', item), o = await send(f, 'shop/order', { quote: q.id, secret: crypto.randomUUID() + crypto.randomUUID(), total: q.total, lang: 2, name: 'Aina', contact: 'aina@example.com', contact_kind: 'email' }); assert.ok(o.id, JSON.stringify([q, o])); const paid = await send(f, 'staff/do/tender.record', { order: o.id, kind: 'transfer', amount: q.total, reference: 'AL-' + o.id, evidence: 'provider_confirmed' }); assert.ok(paid.id ?? paid.ok ?? !paid.code, JSON.stringify(paid)) }
  const x = await browser.newContext({ viewport: { width, height: 844 }, hasTouch: true }); await x.addInitScript(() => { localStorage.setItem('rona.lang', '2'); window.rung = 0; window.badge = []; const start = OscillatorNode.prototype.start; OscillatorNode.prototype.start = function (...a) { window.rung++; return start.apply(this, a) }; navigator.setAppBadge = async n => { window.badge.push(n) } })
  const p = await x.newPage(); p.setDefaultTimeout(12000); p.on('pageerror', e => trouble.push('alert: ' + e.message)); await p.clock.install()
  await p.goto(`${base}/__dev/login?as=warehouse&market=MY&to=/staff/lots`); await p.locator('main h1').waitFor(); await p.waitForLoadState('networkidle'); const waiting = async () => +(/^\((\d+)\) /.exec(await p.title())?.[1] ?? 0), before = await waiting(), news = p.getByRole('status').filter({ hasText: 'New order to prepare' }), minutes = async () => { await p.clock.runFor(4 * 60000); await p.waitForLoadState('networkidle') }
  assert.match(await p.title(), /· Rona$/); assert.equal(await news.count(), 0, 'what was there already is not news'); await order(); await minutes(); await news.waitFor(); assert.equal(await waiting(), before + 1); assert.equal(await p.evaluate(() => window.badge.at(-1)), before + 1); assert.equal(await p.evaluate(() => window.rung), 0, 'silent until it is turned on'); await wide(p)
  if (process.env.SHOTS) await p.screenshot({ path: `${process.env.SHOTS}/alert-${width}.png` })
  await button(p, 'Later').click(); await news.waitFor({ state: 'detached' }); if (width < 1000) await button(p, 'Menu').click()
  const sound = p.getByRole('button', { name: /New order sound/ }).last(); await sound.click(); assert.equal(await sound.getAttribute('aria-pressed'), 'true'); assert.equal(await p.evaluate(() => window.rung), 2, 'it plays once so the person knows it'); if (process.env.SHOTS) await p.screenshot({ path: `${process.env.SHOTS}/sound-${width}.png` }); if (width < 1000) await button(dialog(p), 'Close').click()
  // In the background too, because nobody may be looking.
  await p.evaluate(() => { Object.defineProperty(document, 'hidden', { configurable: true, get: () => true }) }); await order(); await minutes(); await news.waitFor(); assert.equal(await p.evaluate(() => window.rung), 4)
  await news.getByRole('link', { name: 'Prepare orders' }).click(); await p.waitForURL('**/staff/dispatch'); await news.waitFor({ state: 'detached' }); assert.match(await p.title(), /Prepare orders · Rona$/); await x.close(); await f.context().close()
})
// The push host is made up here, and so is the subscription: this shows what our own pages, server and worker do, not that a real phone rings.
test('a message while asleep: the owner allows it, a person asks on their device, an order wakes it, and signing out ends it', async () => {
  const o = await person('owner', '/staff/organisation?tab=rules', 1024); await see(o, 'Not allowed'); await button(o, 'Allow').click(); await dialog(o).getByLabel('Reason').fill('Night orders'); await wide(o)
  await dialog(o).locator('button[type=submit]').click(); await see(o, 'Allowed'); if (process.env.SHOTS) await o.screenshot({ path: `${process.env.SHOTS}/push-owner.png`, fullPage: true }); await o.context().close()
  const x = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true }); await x.grantPermissions(['notifications'], { origin: base })
  await x.addInitScript(() => {
    localStorage.setItem('rona.lang', '2'); const key = 'test.sub', of = v => v && { endpoint: v, options: {}, unsubscribe: async () => { sessionStorage.removeItem(key); return true } }
    // The small headless browser grants the permission and still reads it back as refused.
    Object.defineProperty(Notification, 'permission', { get: () => 'granted' })
    PushManager.prototype.getSubscription = async () => of(sessionStorage.getItem(key)); PushManager.prototype.subscribe = async o => { window.asked = [o.userVisibleOnly, o.applicationServerKey.length]; sessionStorage.setItem(key, 'https://fcm.googleapis.com/fcm/send/made-up'); return of(sessionStorage.getItem(key)) }
  })
  const p = await x.newPage(); p.setDefaultTimeout(12000); p.on('pageerror', e => trouble.push('push: ' + e.message)); await p.goto(`${base}/__dev/login?as=warehouse&market=MY&to=/staff/lots`); await p.locator('main h1').waitFor(); await p.evaluate(async () => { await navigator.serviceWorker.ready })
  await button(p, 'Menu').click(); const ask = p.getByRole('button', { name: /Message while asleep/ }).last(); assert.equal(await ask.getAttribute('aria-pressed'), 'false'); await ask.click(); await p.getByRole('button', { name: 'Message while asleep: on' }).last().waitFor(); await wide(p)
  assert.deepEqual(await p.evaluate(() => window.asked), [true, 65]); assert.equal((await api(p, 'me')).push.devices.length, 1); if (process.env.SHOTS) await p.screenshot({ path: `${process.env.SHOTS}/push-menu.png` })
  await p.reload(); await button(p, 'Menu').click(); await p.getByRole('button', { name: 'Message while asleep: on' }).last().waitFor(); await p.keyboard.press('Escape')
  const f = await person('finance'), q = await send(f, 'shop/quote', { market: 'MY', location: s.at, lines: [{ sku: s.sku, qty: 1 }], fulfil: 'pickup' }), made = await send(f, 'shop/order', { quote: q.id, secret: crypto.randomUUID() + crypto.randomUUID(), total: q.total, lang: 2, name: 'Aina', contact: 'aina@example.com', contact_kind: 'email', marketing: false })
  await send(f, 'staff/do/tender.record', { order: made.id, kind: 'transfer', amount: q.total, reference: 'PUSH-1', evidence: 'provider_confirmed' }); let hits = []; for (let i = 0; i < 40 && !hits.length; i++) { hits = await (await fetch(base + '/__dev/pushes')).json(); await p.waitForTimeout(100) } assert.deepEqual(hits, ['https://fcm.googleapis.com/fcm/send/made-up'])
  // The browser hands the empty message to our worker, which shows the words of this person's language and tells the open page.
  const worker = x.serviceWorkers()[0]; await worker.evaluate(() => { self.registration.showNotification = async (title, o) => { self.shown = [title, o.body, o.lang, o.tag] } })
  const cdp = await x.newCDPSession(p); let id; cdp.on('ServiceWorker.workerRegistrationUpdated', e => { id ??= e.registrations[0]?.registrationId }); await cdp.send('ServiceWorker.enable'); for (let i = 0; i < 40 && !id; i++) await p.waitForTimeout(100)
  await cdp.send('ServiceWorker.deliverPushMessage', { origin: base, registrationId: id, data: '' }); await p.getByText('New order to prepare').first().waitFor()
  assert.deepEqual(await worker.evaluate(() => self.shown), ['New order to prepare', 'Open Rona to prepare it.', 'en', 'order'])
  await button(p, 'Menu').click(); await button(p, 'Sign out').click(); await p.getByLabel('Name').or(p.locator('form')).first().waitFor(); assert.equal(await p.evaluate(() => sessionStorage.getItem('test.sub')), null); assert.equal(await p.evaluate(() => localStorage.getItem('rona.push')), null)
  await p.goto(`${base}/__dev/login?as=warehouse&market=MY&to=/staff/lots`); await p.locator('main h1').waitFor(); assert.equal((await api(p, 'me')).push.devices.length, 0); await button(p, 'Menu').click(); await p.getByRole('button', { name: 'Message while asleep: off' }).last().waitFor(); await x.close(); await f.context().close()
})
let sold
test('refund: asked for straight from the return, approved with names and money, then paid back at the till', async () => {
  sold = await sell(); const d = await back(sold), total = 'RM ' + (sold.total / 100).toFixed(2); await wide(c); await d.getByRole('link', { name: 'Request refund' }).click()
  await dialog(c).getByLabel('Amount').waitFor(); assert.equal(await dialog(c).getByLabel('Amount').inputValue(), (sold.total / 100).toFixed(2)); assert.equal(await dialog(c).getByLabel('Reason').inputValue(), 'Damaged'); await dialog(c).locator('button[type=submit]').click(); await dialog(c).getByText('Waiting for approval').first().waitFor(); await button(dialog(c), 'Close').click()
  await see(c, /Refund of RM.* is waiting for approval/); assert.equal(await button(c, 'Request refund').count(), 0, 'the same money is not offered twice')
  await s.m.goto(base + '/staff/approvals'); await s.m.locator('main tr').filter({ hasText: 'Refund' }).first().getByRole('button').first().click(); const text = (await dialog(s.m).innerText()).replaceAll('\u00a0', ' '); assert.ok(text.includes(sold.number) && text.includes(total) && text.includes('Cash'), text); assert.doesNotMatch(text, /\b(or|te|rm)_\w+/); await dialog(s.m).getByLabel('Reason').fill('Seen'); await button(dialog(s.m), 'Approve').click(); await dialog(s.m).waitFor({ state: 'detached' })
  await c.goto(base + '/staff'); await c.getByText('Cash to pay back to customers').first().click(); await see(c, /in cash for the customer/); await c.getByRole('link', { name: sold.number }).click(); await button(c, 'Pay back cash').click(); await lose(c, 'refund.confirm'); const give = dialog(c).getByRole('button', { name: /handed over/ }); await give.click(); await dialog(c).getByText('It was saved after all').waitFor(); await give.click(); await dialog(c).waitFor({ state: 'detached' })
  assert.equal((await api(c, 'order?id=' + sold.id)).refunds[0].state, 'confirmed'); assert.equal(await button(c, 'Pay back cash').count(), 0); await c.goto(base + '/staff/till'); await c.locator('#till-find').waitFor(); assert.equal(await c.getByText(/in cash for the customer/).count(), 0)
})
test('exchange: the replacement is sold straight from the return', async () => {
  const d = await back(await sell()); await d.getByRole('link', { name: 'Sell replacement' }).click(); await c.getByRole('button', { name: /Sela 30 ml/ }).first().click(); await button(c, 'Cash, exact amount').click(); await button(dialog(c), 'Complete sale').click(); await see(c, 'Sale complete')
  await see(c, /for the old goods is not refunded yet/); await wide(c); const receipt = c.url().replace(/receipt.*/, 'receipt?sale=1'); await c.getByRole('link', { name: 'Request refund' }).click(); assert.equal(await dialog(c).getByLabel('Reason').inputValue(), 'Damaged'); await dialog(c).locator('button[type=submit]').click(); await dialog(c).getByText('Waiting for approval').first().waitFor()
  await c.goto(receipt); await see(c, 'Sale complete'); assert.equal(await c.getByText(/for the old goods/).count(), 0, 'asked for once')
})
test('return: another reason is written down, and is asked for only when it is needed', async () => {
  const o = await sell(); await c.goto(base + '/staff/returns?do=take'); const d = dialog(c); await d.getByLabel('Number on the receipt').fill(o.number); await button(d, 'Find').click(); await d.locator('label:has(input[name=lot])').first().click(); await d.getByText('Sealed', { exact: true }).click(); assert.equal(await d.getByLabel('Write the reason').count(), 0)
  await d.getByText('Something else', { exact: true }).click(); assert.ok(await button(d, 'Receive goods').isDisabled()); await d.getByLabel('Write the reason').fill('Gift not wanted'); await button(d, 'Receive goods').click(); await d.getByText('Goods received into quarantine').waitFor(); assert.equal((await api(c, 'order?id=' + o.id)).returns[0].reason, 'Gift not wanted')
})
test('till: one field takes a name, a part of a name and a code', async () => {
  await c.goto(base + '/staff/till'); const f = c.getByRole('searchbox', { name: 'Scan or find a product' }), clear = button(c, 'Clear'); await f.fill('pagi 30'); await f.press('Enter'); await f.fill('S01'); await f.press('Enter'); await clear.waitFor(); await c.getByText('Pagi 30 ml', { exact: true }).first().waitFor()
  await f.fill('sela'); await f.press('Enter'); await c.getByRole('button', { name: /^Pagi/ }).first().waitFor({ state: 'detached' }); for (let i = 0; i < 100 && await f.inputValue() !== 'sela'; i++) await c.waitForTimeout(100); await c.waitForTimeout(400); assert.equal(await f.inputValue(), 'sela', 'several fit, so the person chooses'); await c.getByRole('button', { name: /^Sela 30 ml/ }).click(); assert.equal(await f.inputValue(), '')
  await f.fill('nothing like it'); await f.press('Enter'); await c.getByRole('alert').first().waitFor(); await wide(c); await c.keyboard.press('Escape'); await clear.click(); await f.waitFor()
})
test('receiving: a scan leaves the deliveries that wait for the product, and a wrong product is said at once', async () => {
  const b = await person('buyer'), items = (await api(b, 'catalogue')).items, id = k => items.find(x => x.code === k).id, supplier = (await seller(b)).id, code = async k => (await api(b, 'sku?id=' + id(k))).aliases.find(a => a.kind === 'barcode').value; for (const n of [7, 9]) await send(b, 'staff/do/po.save', { supplier, lines: [{ sku: id('P01'), ordered: n, unit_cost: 9000 }] })
  const w = await person('warehouse', '/staff/receive'), go = button(w, 'Receive into quarantine'), scan = async k => { await w.getByLabel('Scan a barcode or type a code').fill(await code(k)); await button(w, 'Find').click() }; await w.getByRole('radio', { name: 'Bangsar' }).check({ force: true }); assert.equal(await w.getByLabel('Unit cost').count(), 0, 'cost is asked only without an order')
  await scan('P01'); await w.getByRole('radio', { name: /7 × Ember/ }).check(); await scan('S01'); await see(w, /Pagi 30 ml is not due on order PO-/); assert.ok(await go.isDisabled()); await scan('P01'); await w.getByText(/is not due on order/).waitFor({ state: 'detached' }); await button(w, 'All 7 arrived').click(); await wide(w)
  await w.getByLabel(/^Lot/).fill('P01-C1'); if (!await w.getByRole('radio', { name: 'Bought' }).isChecked()) await w.getByRole('radio', { name: 'Bought' }).check({ force: true }); await go.click(); await see(w, 'Received 7 units of lot P01-C1'); assert.ok(await w.evaluate(() => scrollY < 5), 'the outcome is in view')
  // That order is complete, so the other one is next, and never "No purchase order" by itself.
  assert.equal(await w.getByRole('radio', { name: 'No purchase order' }).isChecked(), false)
})
test('pickup: a typed code survives a reload, and leaving the page forgets it', async () => {
  await c.goto(base + '/staff/orders?do=collect'); await dialog(c).getByRole('textbox').first().fill('ABCD-1234'); await c.waitForTimeout(200); await c.reload(); await dialog(c).waitFor(); assert.equal(await dialog(c).getByRole('textbox').first().inputValue(), 'ABCD-1234')
  await button(dialog(c), 'Close').click(); await dialog(c).waitFor({ state: 'detached' }); await c.waitForTimeout(200); assert.equal(await c.evaluate(() => sessionStorage.getItem('rona.draft.pickup')), null)
})
for (const width of [390, 1024]) test(`visits at ${width} px: a slot in two taps, a visitor by name, an arrival and taking it back`, async () => {
  const p = await person('adviser', '/staff/visits', width), taken = async () => (await api(p, 'visits')).bookings; await p.getByText(/of 1 taken/).first().waitFor(); const n = (await api(p, 'visits')).slots.length
  await button(p, 'Open a slot').click(); await button(dialog(p), 'Open a slot').click(); await dialog(p).waitFor({ state: 'detached' }); assert.equal((await api(p, 'visits')).slots.length, n + 1)
  const had = (await taken()).length; await button(p, 'Book a visitor').click(); await wide(p); await lose(p, 'booking.make'); await dialog(p).getByLabel('Name').fill('Aina ' + width); await dialog(p).locator('button[type=submit]').click(); await dialog(p).getByText('It was saved after all').waitFor(); await dialog(p).locator('button[type=submit]').click(); await dialog(p).waitFor({ state: 'detached' })
  assert.equal((await taken()).length, had + 1, 'booked once'); const row = p.locator('li').filter({ hasText: 'Aina ' + width }); await row.getByRole('button', { name: 'Has arrived' }).click(); await row.getByRole('button', { name: 'Not here yet' }).click(); await row.getByRole('button', { name: 'Has arrived' }).waitFor(); assert.equal((await taken()).find(b => b.name === 'Aina ' + width).state, 'confirmed'); await wide(p); await p.context().close()
})
test('samples: a lost answer hands the vial over once, and a reload keeps the visitor', async () => {
  const p = await person('adviser', '/staff/discovery'), asks = []; p.on('request', r => { if (r.url().endsWith('/do/sample.give')) asks.push(r.headers()['idempotency-key']) })
  const vial = p.locator('main li input[type=checkbox]').first(); await vial.waitFor(); await vial.check(); await p.waitForTimeout(200); await p.reload(); await vial.waitFor(); assert.ok(await vial.isChecked(), 'the ticked vial is kept')
  await lose(p, 'sample.give'); await p.locator('main form button[type=submit]').click(); await see(p, 'may or may not be saved'); await see(p, 'Sample recorded.'); await p.getByText('Given', { exact: false }).first().waitFor(); assert.ok(await vial.isDisabled(), 'the vial can not be given again to this visitor'); assert.equal(asks.length, 1)
  await p.reload(); await vial.waitFor(); assert.ok(await vial.isDisabled(), 'the visitor is still the same after a reload'); await button(p, 'Next visitor').click(); assert.ok(!await vial.isDisabled()); await wide(p); await p.context().close()
})
test('till: an answer that comes late leaves what the cashier typed meanwhile', async () => {
  await c.goto(base + '/staff/till'); const f = c.getByRole('searchbox', { name: 'Scan or find a product' }); await f.waitFor(); await c.waitForTimeout(300); await c.route('**/api/v1/staff/catalogue?**q=S01**', async r => { await new Promise(ok => setTimeout(ok, 700)); await r.continue() })
  await f.fill('S01'); await f.press('Enter'); await f.fill('sela'); await button(c, 'Clear').waitFor(); await c.waitForTimeout(100); assert.equal(await f.inputValue(), 'sela'); await c.getByRole('button', { name: /^Sela 30 ml/ }).click(); assert.equal(await f.inputValue(), ''); await button(c, 'Clear').click(); await c.unroute('**/api/v1/staff/catalogue?**q=S01**')
})
test('till: a late answer to a code nobody knows leaves the next name alone', async () => {
  await c.goto(base + '/staff/till'); const f = c.getByRole('searchbox', { name: 'Scan or find a product' }); await f.waitFor(); await c.waitForTimeout(300); await c.route('**/api/v1/staff/catalogue?**q=ZZ-9**', async r => { await new Promise(ok => setTimeout(ok, 700)); await r.continue() })
  await f.fill('ZZ-9'); await f.press('Enter'); await f.fill('sela'); await c.getByRole('alert').first().waitFor(); assert.equal(await f.inputValue(), 'sela'); await c.unroute('**/api/v1/staff/catalogue?**q=ZZ-9**'); await f.fill('')
})
test('closing: a count by note survives a reload, and the finished till shows what was counted', async () => {
  await c.goto(base + '/staff/till'); await button(c, 'Close the till').click(); await button(dialog(c), 'Count by note and coin').click(); await dialog(c).getByLabel(/RM\s?100/).first().fill('6'); await c.waitForTimeout(200); await c.reload(); await button(c, 'Close the till').click()
  assert.equal(await dialog(c).getByLabel(/RM\s?100/).first().inputValue(), '6'); await dialog(c).locator('button[type=submit]').click(); await dialog(c).getByText(/You counted RM\s?600\.00/).waitFor(); await wide(c); await c.keyboard.press('Escape'); await button(c, 'Open the till').waitFor()
})
test('no screen raised a script or security-policy error', () => assert.deepEqual(trouble, []))
