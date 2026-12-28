// The five jobs at the counter and in the stockroom on a bad connection: a slow answer, a lost answer and a connection that drops half-way.
// Each time the person sees what is saved, keeps what was typed or scanned, and can't record it twice.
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

async function person(role, path = '/staff') {
  const c = await browser.newContext({ viewport: { width: 1024, height: 768 }, hasTouch: true }); await c.addInitScript(() => { localStorage.setItem('rona.lang', '2'); window.print = () => {} })
  const p = await c.newPage(); p.setDefaultTimeout(12000); p.on('pageerror', e => trouble.push(`${role}: ${e.message}`)); p.on('console', m => m.type() === 'error' && /Content Security|React|Warning/.test(m.text()) && trouble.push(`${role}: ${m.text()}`))
  await p.goto(`${base}/__dev/login?as=${role}&market=MY&to=${encodeURIComponent(path)}`); await p.locator('main').waitFor(); return p
}
const api = (p, path) => p.evaluate(async x => (await fetch('/api/v1/staff/' + x)).json(), path)
const send = (p, path, body) => p.evaluate(async ([path, body]) => (await fetch('/api/v1/' + path, { method: 'POST', headers: { 'content-type': 'application/json', 'x-rona': '1', 'idempotency-key': crypto.randomUUID() }, body: JSON.stringify(body) })).json(), [path, body])
const button = (p, name) => p.getByRole('button', { name, exact: true }).first(), dialog = p => p.locator('dialog[open]'), see = (p, text) => p.getByText(text).first().waitFor()
/** The change reaches the server and is saved, but the answer never arrives. A 502 is used because Chromium quietly resends a dropped request. */
const lose = (p, op) => p.route('**/api/v1/staff/do/' + op, async r => { await r.fetch(); await r.fulfill({ status: 502, body: '' }) }, { times: 1 })
/** The connection drops on the way out, so the server never hears of the change. */
const cut = (p, op) => p.route('**/api/v1/staff/do/' + op, r => r.abort(), { times: 1 })
const slow = (p, op, ms = 5000) => p.route('**/api/v1/staff/do/' + op, async r => { await new Promise(ok => setTimeout(ok, ms)); await r.continue() }, { times: 1 })
/** No answers at all, until the returned function is called. */
async function dark(p) { await p.route('**/api/v1/**', r => r.abort()); return () => p.unroute('**/api/v1/**') }

async function prepare() {
  const m = await person('manager'), items = (await api(m, 'catalogue')).items, at = (await api(m, 'organisation')).locations.find(l => l.kind === 'store').id, id = c => items.find(k => k.code === c).id, barcode = (await api(m, 'sku?id=' + id('S01'))).aliases.find(a => a.kind === 'barcode').value
  const pickup = async n => {
    const q = await send(m, 'shop/quote', { market: 'MY', location: at, lines: [{ sku: id('S01'), qty: 1 }], fulfil: 'pickup' }), secret = `connection-${n}-`.padEnd(48, 'x'), o = await send(m, 'shop/order', { quote: q.id, secret, total: q.total, lang: 2 })
    await send(m, 'staff/do/tender.record', { order: o.id, kind: 'transfer', amount: q.total, evidence: 'provider_confirmed', reference: 'CONN-000' + n })
    await send(m, 'staff/do/pick.confirm', { order: o.id, items: (await api(m, 'order?id=' + o.id)).holds.map(h => ({ hold: h.id, barcode, lot_code: h.lot_code, seal_ok: true, leak_ok: true })) })
    return { id: o.id, code: (await send(m, 'shop/lookup', { secret })).pickup }
  }
  return { m, at, barcode, pickups: [await pickup(1), await pickup(2), await pickup(3)] }
}
let c, w
const sales = async () => (await api(c, 'orders?state=done')).items.length
const lots = async code => (await api(w, 'lots')).items.filter(l => l.code === code).length
const basket = async () => { await c.goto(base + '/staff/till'); await c.getByRole('heading', { level: 1 }).waitFor(); if (await button(c, 'Clear').count()) await button(c, 'Clear').click(); await c.getByRole('button', { name: /Pagi 30 ml/ }).first().click(); await button(c, 'Cash, exact amount').click() }
const pay = () => button(dialog(c), 'Complete sale').click()

test('sale: a slow answer says so, and closing the dialog can not sell twice', async () => {
  c = await person('cashier', '/staff/till'); await c.getByLabel('Cash in the drawer').first().fill('500'); await button(c, 'Open the till').click(); await c.locator('#till-find').waitFor(); const n = await sales()
  await basket(); await slow(c, 'pos.sale', 6000); await pay(); await dialog(c).getByText('Still waiting…').waitFor()
  await button(dialog(c), 'Close').click(); await button(c, 'Cash, exact amount').click(); await pay(); await dialog(c).getByText('still being sent').waitFor()
  await see(c, 'Sale complete'); assert.equal(await sales(), n + 1)
})
test('sale: a lost answer turns into a clear outcome by itself, and pressing again finishes the one sale', async () => {
  const n = await sales(); await basket(); await lose(c, 'pos.sale'); await pay(); await dialog(c).getByText('may or may not be saved').waitFor()
  await dialog(c).getByText('It was saved after all').waitFor(); await pay(); await see(c, 'Sale complete'); assert.equal(await sales(), n + 1)
  await c.goto(base + '/staff/till'); await c.locator('#till-find').waitFor(); assert.equal(await button(c, 'Clear').count(), 0, 'the basket is done')
})
test('sale: after a lost answer and a reload the basket is cleared and the sale is named', async () => {
  const n = await sales(); await basket(); await lose(c, 'pos.sale'); await pay(); await dialog(c).getByText('may or may not be saved').waitFor(); await c.reload()
  await see(c, /^Saved: /); await c.waitForTimeout(300); assert.equal(await button(c, 'Clear').count(), 0); assert.equal(await sales(), n + 1)
  // The next customer buys the same thing. The till asks before it takes this for a second try.
  await c.getByRole('button', { name: /Pagi 30 ml/ }).first().click(); await button(c, 'Cash, exact amount').click(); await pay(); await dialog(c).last().getByText('This is another one, send it').click(); await see(c, 'Sale complete'); assert.equal(await sales(), n + 2)
})
test('sale: a dropped connection keeps the basket and says nothing was saved', async () => {
  const n = await sales(); await basket(); await cut(c, 'pos.sale'); await pay(); await dialog(c).getByText('It was not saved').waitFor(); assert.equal(await sales(), n)
  await pay(); await see(c, 'Sale complete'); assert.equal(await sales(), n + 1)
})
test('sale: a price that can not be loaded says so, speaks of no saving, and comes by itself', async () => {
  await c.goto(base + '/staff/till'); await c.getByRole('button', { name: /Pagi 30 ml/ }).first().click(); await c.locator('#till-pay:enabled').waitFor(); await c.context().setOffline(true); await c.getByRole('button', { name: /^One more/ }).first().click(); await see(c, 'No connection, so this could not be loaded.'); assert.equal(await c.getByText('may not have been saved').count(), 0); assert.ok(await button(c, 'Take payment').isDisabled())
  await c.context().setOffline(false); await c.locator('#till-pay:enabled').waitFor({ timeout: 20000 }); await button(c, 'Clear').click()
})
test('sale: scans made without a connection wait and join the basket when it returns', async () => {
  await c.goto(base + '/staff/till'); const f = c.locator('#till-find'); await f.waitFor(); const light = await dark(c)
  for (let i = 0; i < 2; i++) { await f.fill(s.barcode); await f.press('Enter'); await c.waitForTimeout(400) }
  await see(c, 'Not looked up, because no answer came'); assert.equal(await c.getByText(`${s.barcode}, ${s.barcode}`).count(), 1)
  await light(); await button(c, 'Cash, exact amount').waitFor(); await c.getByText('Not looked up').waitFor({ state: 'detached' })
  assert.equal((await c.evaluate(() => JSON.parse(sessionStorage.getItem(Object.keys(sessionStorage).find(k => k.startsWith('rona.basket.'))))))[0].qty, 2); await button(c, 'Clear').click()
})
test('sale: an answer that never comes ends after 20 seconds with a clear outcome', async () => {
  const n = await sales(); await basket(); await c.route('**/api/v1/staff/do/pos.sale', () => {}, { times: 1 }); await pay(); await dialog(c).getByText('It was not saved').waitFor({ timeout: 30000 }); assert.equal(await sales(), n); await button(dialog(c), 'Close').click()
})
test('pickup: slow, lost and dropped each hand the order over once', async () => {
  const p = await person('cashier', '/staff/orders?do=collect'), state = async i => (await api(s.m, 'order?id=' + s.pickups[i].id)).state, code = async i => { await p.goto(base + '/staff/orders?do=collect'); await dialog(p).getByRole('textbox').first().fill(s.pickups[i].code) }
  await slow(p, 'order.collect'); await code(0); await dialog(p).getByText('Still waiting…').first().waitFor(); await dialog(p).waitFor({ state: 'detached' }); assert.equal(await state(0), 'done')
  await lose(p, 'order.collect'); await code(1); await dialog(p).getByText('It was saved after all').waitFor(); await dialog(p).locator('button[type=submit]').click(); await dialog(p).waitFor({ state: 'detached' }); assert.equal(await state(1), 'done')
  await cut(p, 'order.collect'); await code(2); await dialog(p).getByText('It was not saved').waitFor(); assert.equal(await state(2), 'open'); assert.equal(await dialog(p).getByRole('textbox').first().inputValue(), s.pickups[2].code)
  await dialog(p).locator('button[type=submit]').click(); await dialog(p).waitFor({ state: 'detached' }); assert.equal(await state(2), 'done')
})
const goods = async code => { await w.locator(`input[name=place][value="${s.at}"]`).check({ force: true }); const none = w.getByRole('radio', { name: 'No purchase order' }); if (!await none.isChecked()) await none.check({ force: true }); await w.getByLabel(/^Lot/).fill(code); await w.getByLabel('SKU').selectOption({ index: 1 }); const o = w.getByRole('radio', { name: 'Bought' }); if (await o.count()) await o.check({ force: true }); const cost = w.getByLabel(/cost/i).first(); if (await cost.count()) await cost.fill('90'); await w.getByLabel('Good units').fill('6') }
const receive = () => button(w, 'Receive into quarantine').click()
test('receiving: a change after a lost answer is not received a second time', async () => {
  w = await person('warehouse', '/staff/receive'); await w.locator('input[name=place]').first().waitFor({ state: 'attached' }); await w.waitForTimeout(500)
  await goods('W-1'); await lose(w, 'lot.receive'); await receive(); await see(w, 'It was saved after all'); await w.getByText('Damaged units or a note').click(); await w.getByLabel(/^Note/).fill('One box dented'); await receive()
  await dialog(w).getByText('The same one, do not send again').click(); await see(w, 'W-1'); assert.equal(await lots('W-1'), 1); assert.equal(await w.getByLabel(/^Lot/).inputValue(), '')
})
test('receiving: a dropped connection or a reload keeps what was typed', async () => {
  await goods('W-2'); await cut(w, 'lot.receive'); await receive(); await see(w, 'It was not saved'); assert.equal(await lots('W-2'), 0); await w.reload()
  await see(w, 'What you had not finished is still here.'); assert.equal(await w.getByLabel(/^Lot/).inputValue(), 'W-2'); assert.equal(await w.getByLabel('Good units').inputValue(), '6')
  // The other way round: contact goes and comes back while the form is half filled.
  const light = await dark(w), f = w.getByLabel(/Scan a barcode/); await f.fill(s.barcode); await f.press('Enter'); await see(w, 'Not looked up'); await light(); await w.getByText('Not looked up').waitFor({ state: 'detached' }); assert.equal(await w.getByLabel(/^Lot/).inputValue(), 'W-2')
  await slow(w, 'lot.receive'); await receive(); await see(w, 'Still waiting…'); await w.getByText('W-2').first().waitFor(); assert.equal(await lots('W-2'), 1)
})
test('count: every line sent once, and lines without an answer stay until it is known', async () => {
  await w.goto(base + '/staff/transfers?part=sheet'); await w.locator(`input[name=place][value="${s.at}"]`).check({ force: true }); const f = w.locator('form ul input'); await f.nth(2).waitFor(); const counts = async () => (await api(w, 'lots')).counts?.length ?? 0, before = await counts()
  let asked = 0; w.on('request', r => { if (r.url().endsWith('/do/count.submit')) asked++ })
  for (let i = 0; i < 3; i++) await f.nth(i).fill(String(i + 1)); await lose(w, 'count.submit'); await w.locator('form button[type=submit]').click(); await see(w, 'may or may not be saved'); await see(w, 'Counts sent: 1.')
  assert.equal(await f.nth(0).inputValue(), '', 'saved, so it left the sheet'); assert.equal(await f.nth(1).inputValue(), '2'); await w.reload(); await f.nth(1).waitFor(); assert.equal(await f.nth(1).inputValue(), '2')
  await cut(w, 'count.submit'); await w.locator('form button[type=submit]').click(); await see(w, 'It was not saved'); assert.equal(await f.nth(1).inputValue(), '2')
  await w.locator('form button[type=submit]').click(); await see(w, 'Counts sent: 2.'); assert.equal(await f.nth(2).inputValue(), ''); assert.equal(await w.locator('form ul').getByText(/^Counted \d/).count(), 3, 'every line that was sent says so'); assert.equal(asked, 4); assert.ok(await counts() >= before)
})
test('transfer: changing the units after a lost answer does not send stock twice', async () => {
  const sent = async () => (await api(w, 'lots')).transfers.length, fill = async n => { const l = dialog(w).getByLabel('Lot', { exact: true }), o = l.locator('option').nth(1); await o.waitFor({ state: 'attached' }); await l.selectOption({ index: 1 }); const to = dialog(w).getByLabel('To', { exact: true }); if (!await to.inputValue()) await to.selectOption({ index: 1 }); await dialog(w).getByLabel('Units').fill(n) }, go = () => button(dialog(w), 'Send stock').click()
  const before = await sent(); await w.goto(base + '/staff/transfers?do=send'); await fill('2'); await lose(w, 'transfer.send'); await go(); await dialog(w).getByText('may or may not be saved').waitFor(); await dialog(w).getByLabel('Units').fill('3'); await go()
  await dialog(w).last().getByText('The same one, do not send again').click(); await dialog(w).first().waitFor({ state: 'detached' }); assert.equal(await sent(), before + 1)
  await w.goto(base + '/staff/transfers?do=send'); await fill('1'); await cut(w, 'transfer.send'); await go(); await dialog(w).getByText('It was not saved').waitFor(); await w.reload(); assert.equal(await dialog(w).getByLabel('Units').inputValue(), '1'); assert.equal(await sent(), before + 1)
  await slow(w, 'transfer.send'); await go(); await dialog(w).getByText('Still waiting…').waitFor(); await dialog(w).waitFor({ state: 'detached' }); assert.equal(await sent(), before + 2)
})
test('on a 1024 px touch tablet every control in the five jobs is a full finger wide, and the button that finishes stays in view', async () => {
  const check = async (p, finish) => { const r = await p.evaluate(() => { const top = document.querySelector('dialog[open]') ?? document.body; return { over: document.documentElement.scrollWidth - innerWidth, small: [...top.querySelectorAll('main button,dialog button,main input,dialog input,main select,dialog select')].filter(e => e.checkVisibility() && !e.closest('.sr-only') && !/radio|checkbox/.test(e.type) && e.getBoundingClientRect().height < 44).map(e => e.innerText || e.tagName) } }); assert.deepEqual(r, { over: 0, small: [] }, finish); const box = await button(dialog(p).or(p.locator('main')).last(), finish).boundingBox(); assert.ok(box.y + box.height <= 768 && box.width > 280, `${finish} ${JSON.stringify(box)}`) }
  await basket(); await check(c, 'Complete sale'); await button(dialog(c), 'Close').click(); await check(c, 'Take payment')
  await c.goto(base + '/staff/orders?do=collect'); await dialog(c).waitFor(); await check(c, 'Hand over order')
  await w.goto(base + '/staff/receive'); await w.getByLabel('Good units').waitFor(); await check(w, 'Receive into quarantine')
  await w.goto(base + '/staff/transfers?part=sheet'); const f = w.locator('form ul input').first(); await f.waitFor(); await f.fill('1'); await check(w, 'Send counts (1)'); await f.fill('')
  await w.goto(base + '/staff/transfers?do=send'); await dialog(w).getByLabel('Units').waitFor(); await check(w, 'Send stock')
  // The names of the places come after the list. No internal number shows meanwhile.
  let free; const held = new Promise(r => { free = r }); await w.route(/api\/v1\/staff\/organisation/, async r => { await held; await r.continue() }); await w.goto(base + '/staff/transfers'); const row = w.locator('main tbody tr').first(); await row.waitFor()
  assert.doesNotMatch(await w.locator('main').innerText(), /lc_/); assert.equal(await w.evaluate(() => { const t = document.querySelector('main table'); return t.scrollWidth - t.parentElement.clientWidth }), 0); free(); await row.getByText('Bangsar').first().waitFor(); await w.unrouteAll({ behavior: 'wait' })
})
test('no screen raised a script or security-policy error', () => assert.deepEqual(trouble, []))
