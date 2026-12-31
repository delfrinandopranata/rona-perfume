// Store and stock work done through the real screens, one person at a time: `npm run test:screens`.
// Runs the built files under the production security headers with fictional data.
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { after, before, test } from 'node:test'
import { words as refusals } from '../../web/src/staff/parts/lang.ts'
import { gtinCheckDigit } from '../../web/src/staff/store/scan.ts'
import { serve } from '../server.ts'

const require = createRequire(import.meta.url), people = {}, trouble = []
let base = process.env.BASE_URL, browser, server
before(async () => {
  if (!process.env.BASE_URL) {
    server = await serve(); base = server.base
  }
  let chromium; try { ({ chromium } = require('playwright')) } catch { ({ chromium } = require('playwright-core')) }
  browser = await chromium.launch()
})
after(async () => { await browser?.close(); server?.stop() })
/** A signed-in person with their own browser window. `cashier@second` holds the role in that one place only. */
async function as(who, path, market = 'ID', width = 1280) {
  const key = who + market + width, [role, at] = who.split('@')
  if (!people[key]) {
    const c = await browser.newContext({ viewport: { width, height: 900 }, timezoneId: 'Asia/Jakarta' }); await c.addInitScript(() => { localStorage.setItem('rona.lang', '2'); window.print = () => { document.title = 'printed' } })
    const p = people[key] = await c.newPage(); p.setDefaultTimeout(8000); p.on('pageerror', e => trouble.push(`${who}: ${e.message}`)); p.on('console', m => m.type() === 'error' && /Content Security|React|Warning/.test(m.text()) && trouble.push(`${who}: ${m.text()}`))
    await p.goto(`${base}/__dev/login?as=${role}&market=${market}${at ? '&at=' + at : ''}`)
  }
  await people[key].goto(base + path); return people[key]
}
const button = (p, name) => p.getByRole('button', { name, exact: true }), dialog = p => p.locator('dialog[open]')
const see = (p, text) => p.getByText(text).first().waitFor()
async function fill(where, fields) { for (const [label, v] of Object.entries(fields)) { const f = where.getByLabel(label, { exact: false }).first(); if (await f.evaluate(e => e.tagName) === 'SELECT') await f.selectOption(typeof v === 'number' ? { index: v } : { label: v }); else await f.fill(v) } }
const scan = async (p, code) => { const f = p.getByLabel(/scan/i).first(); await f.fill(code); await f.press('Enter') }
const api = (p, path) => p.evaluate(async x => (await fetch('/api/v1/staff/' + x)).json(), path)
/** The supplier that may sell the brand of P01. */
const seller = async p => { const { house_id } = (await api(p, 'catalogue')).items.find(k => k.code === 'P01'); return (await api(p, 'purchasing')).suppliers.find(s => s.state === 'approved' && s.house === house_id) }
const review = async p => { await p.locator('main tr').filter({ hasText: 'Review' }).first().getByRole('button').first().click() }
let order = '', codes = {}

test('a cashier opens the till, scans, sells for cash and prints a marked copy', async () => {
  const p = await as('cashier', '/staff/till')
  await button(p, 'Count by note and coin').click(); await p.getByLabel(/100,000|100\.000/).first().fill('5'); await see(p, /Rp\s?500[.,]000/); await button(p, 'Open the till').click(); await see(p, 'Scan the first product.')
  for (const k of (await api(p, 'catalogue')).items) codes[k.code] = k
  const buyer = await as('buyer', '/staff/variants/' + codes.S01.id + '?part=codes'); codes.barcode = (await buyer.locator('main code').first().innerText()).trim()
  await scan(p, codes.barcode.slice(0, -1) + (Number(codes.barcode.at(-1)) + 1) % 10); await see(p, 'misread')
  await scan(p, codes.barcode); await scan(p, codes.barcode); await p.getByText('2', { exact: true }).first().waitFor()
  await button(p, 'One less Pagi 30 ml').click(); await button(p, 'Take payment').click()
  const d = dialog(p), total = (await d.locator('p').first().innerText()).replace(/\D/g, ''); await d.getByRole('radio').first().waitFor()
  await d.getByRole('radio', { name: 'Cash' }).check({ force: true }); await fill(d, { 'Cash received': String(+total + 11000) }); await see(d, /Change Rp\s?11[.,]000/); await button(d, 'Complete sale').click()
  await see(p, 'Sale complete'); order = p.url().split('/orders/')[1].split('/')[0]; await button(p, 'Print').click(); await see(p, 'Copy'); await button(p, 'Print a copy').click()
  const o = await api(p, 'order?id=' + order); assert.equal(o.tenders[0].amount, o.total); assert.equal(+total, o.total)
})
test('a large payment over the total is refused for anything but cash', async () => {
  const p = await as('cashier', '/staff/till'); await scan(p, codes.barcode); await button(p, 'Take payment').click(); const d = dialog(p)
  await d.getByRole('radio', { name: 'QRIS' }).check({ force: true }); await fill(d, { Amount: '99999999', 'Payment reference': 'QR-0001' }); await see(d, 'Only cash can be more'); assert.ok(await button(d, 'Complete sale').isDisabled())
})
test('a basket can wait and come back', async () => {
  const p = await as('cashier', '/staff/till'); await scan(p, codes.barcode); await button(p, 'Hold basket').click(); await see(p, 'Baskets on hold'); await button(p, 'Resume').click(); await see(p, 'Pagi 30 ml'); await button(p, 'Clear').click(); await see(p, 'Scan the first product.')
})
/** A busy computer saves later than a quiet one, so a check of saved data is repeated for up to 8 seconds. */
async function until(check) { for (let n = 0; ; n++) try { return await check() } catch (e) { if (n === 40) throw e; await new Promise(r => setTimeout(r, 200)) } }
test('a discount waits for the manager, then the sale goes through', async () => {
  const p = await as('cashier', '/staff/till'); await scan(p, codes.barcode); await button(p, 'Discount').click(); await fill(dialog(p), { Amount: '10000', Reason: 'Scratched box' }); await button(dialog(p), 'Apply').click(); await see(p, 'Remove discount')
  await button(p, 'Take payment').click(); const d = dialog(p); await d.getByRole('radio', { name: 'Cash' }).check({ force: true }); await button(d, 'Exact cash').click(); await see(d, 'Exact'); await button(d, 'Complete sale').click(); await see(p, 'Discount waiting for approval')
  const m = await as('manager', '/staff/approvals'); await review(m); await fill(dialog(m), { Reason: 'Seen the box' }); await button(dialog(m), 'Approve').click()
  await until(async () => assert.equal((await api(m, 'orders')).items.length, 2))
})
test('a returned bottle goes through quarantine back to stock and the refund needs a second person', async () => {
  const p = await as('cashier', '/staff/orders/' + order); await button(p, 'Start a return').click(); await fill(dialog(p), { Reason: 'Changed mind', Seal: 'Sealed' }); await button(dialog(p), 'Start a return').click(); await see(p, 'Requested')
  // The form can be opened before the list of places is here. It still knows the place of the sale.
  await p.route('**/api/v1/staff/organisation**', async r => { await new Promise(f => setTimeout(f, 2500)); await r.continue() }, { times: 1 })
  await p.goto(base + '/staff/returns'); await button(p, 'Receive goods').click(); await fill(dialog(p), { Lot: 1, Seal: 'Sealed' }); await button(dialog(p), 'Receive goods').click(); await see(p, 'Received')
  const m = await as('manager', '/staff/returns'); await button(m, 'Decide the goods').click(); await fill(dialog(m), { 'What happens': 'Back to stock', Reason: 'Seal intact' }); await button(dialog(m), 'Decide the goods').click(); await see(m, 'No returns.')
  await p.goto(base + '/staff/orders/' + order); await button(p, 'Request refund').click(); const d = dialog(p); await fill(d, { Return: 1, Amount: '100000', Reason: 'Returned' }); await button(d, 'Request refund').click(); await see(p, 'Waiting for approval'); await button(d, 'Close').last().click()
  await m.goto(base + '/staff/approvals'); await review(m); await fill(dialog(m), { Reason: 'Goods are back' }); await button(dialog(m), 'Approve').click()
  await until(async () => assert.notEqual((await api(p, 'order?id=' + order)).refunds[0].state, 'requested'))
  await p.goto(base + '/staff/orders/' + order); await button(p, 'Pay back cash').first().click(); await dialog(p).getByRole('button', { name: /handed over/ }).click()
  await until(async () => assert.equal((await api(p, 'order?id=' + order)).refunds[0].state, 'confirmed'))
})
test('the till closes blind and someone else accepts the difference', async () => {
  const p = await as('cashier', '/staff/till'); await button(p, 'Close the till').click(); const d = dialog(p); assert.ok(!/expected.*Rp/i.test(await d.innerText())); await fill(d, { 'Cash in the drawer now': '1000' }); await button(d, 'Close the till').click(); await see(p, 'review a difference')
  const m = await as('manager', '/staff/shifts'); await button(m, 'Accept difference').click(); await fill(dialog(m), { Reason: 'Counted together' }); await button(dialog(m), 'Accept difference').click(); await see(m, 'Sealed')
})
test('goods arrive against a purchase order, wait in quarantine and stay unsellable', async () => {
  const b = await as('buyer', '/staff/partners'); await button(b, 'New purchase order').click(); let d = dialog(b); await fill(d, { Supplier: 'Atelier Example Ltd (fictional)', SKU: 'Ember 04 50 ml · P01', Ordered: '6', 'Unit cost': '250000' }); await button(d, 'Place order').click(); await see(b, '6 to come')
  const w = await as('warehouse', '/staff/receive', 'ID', 375); await place(w, 'Senopati'); await tick(w, /6 × Ember 04 50 ml/); await tick(w, 'Bought'); await fill(w, { Lot: 'P01-NEW', Expiry: '2029-01-31', 'Good units': '7' }); await see(w, 'expects only 6'); await w.getByText('Damaged units or a note').click(); await fill(w, { 'Good units': '5', 'Damaged units': '1' }); await button(w, 'Receive into quarantine').click(); await see(w, /Received 6 units/)
  await w.getByRole('link', { name: 'Go on to the lot check' }).click(); await see(w, 'Authenticity check: not added yet.'); assert.ok(await w.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
  assert.equal(await button(w, 'Release for sale').count(), 0)
})
test('a buyer changes a purchase order, sees its versions, then closes it', async () => {
  const b = await as('buyer', '/staff/partners'); await button(b, 'New purchase order').click(); let d = dialog(b); await fill(d, { Supplier: 'Atelier Example Ltd (fictional)', SKU: 'Ember 04 50 ml · P01', Ordered: '9', 'Unit cost': '250000' }); await d.getByText('Delivery dates and minimum').click(); await fill(d, { 'Minimum units': '3' })
  const plan = () => dialog(b).getByRole('group', { name: 'Delivery schedule' }); await button(plan(), 'Add').click(); await fill(plan(), { Date: '2030-01-10', Units: '9' }); await button(d, 'Place order').click(); await see(b, '9 of 9 still to come')
  const change = b.getByRole('button', { name: 'Change order' }).first(); await change.click(); d = dialog(b); assert.equal(await d.getByLabel('Ordered').inputValue(), '9'); await fill(d, { Ordered: '7', Reason: 'Smaller budget' }); await button(d, 'Save').click(); await see(d, 'do not add up'); await fill(plan(), { Units: '7' }); await button(d, 'Save').click(); await see(b, 'now version 2')
  await b.setViewportSize({ width: 375, height: 800 }); assert.ok(await b.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'the page scrolls sideways on a phone')
  await b.getByRole('button', { name: 'Close order' }).first().click(); await fill(dialog(b), { Reason: 'Supplier stopped' }); await button(dialog(b), 'Close order').click(); await b.locator('summary').filter({ hasText: 'Closed orders' }).click(); await see(b, /Cancelled/i)
})
test('a count shows no system figure and another person approves the difference', async () => {
  const w = await as('warehouse', '/staff/transfers'); await button(w, 'Record a count').click(); const d = dialog(w); await fill(d, { Location: 'Senopati', Counted: '17' }); await d.getByLabel('Lot', { exact: true }).selectOption({ label: 'S02-A2 · Sela' }); await button(d, 'Record a count').click(); await w.waitForTimeout(400)
  const m = await as('manager', '/staff/transfers?part=counts'); await see(m, 'S02-A2'); await button(m, 'Approve').click(); await see(dialog(m), 'by -1 units'); await fill(dialog(m), { Reason: 'Counted twice' }); await button(dialog(m), 'Approve').click(); await see(m, 'No differences to check.')
})
test('a range of 260 products is drawn in steps, and a count offers every lot', async () => {
  const o = await as('owner', '/staff'); await o.route(/api\/v1\/staff\/prices(\?|$)/, async r => { const res = await r.fetch(), j = await res.json(), one = j.items[0]; j.items = Array.from({ length: 260 }, (_, i) => ({ ...one, id: 'x' + i, code: 'X-' + i })); await r.fulfill({ response: res, json: j }) })
  await o.goto(base + '/staff/prices'); await see(o, '200 of 260 rows are shown.'); assert.equal(await o.locator('main tbody tr').count(), 200)
  await button(o, 'Show more').click(); await o.waitForTimeout(100); assert.equal(await o.locator('main tbody tr').count(), 260); assert.equal(await button(o, 'Show more').count(), 0)
  const w = await as('warehouse', '/staff/transfers'), d = dialog(w), old = 'OLD-LOT-1'; await w.route(/api\/v1\/staff\/lots\?/, async r => { const res = await r.fetch(), j = await res.json(); if (new URL(r.request().url()).searchParams.get('q') === old) j.items = [{ ...(await api(w, 'lots')).items[0], id: 'lt_old', code: old }]; await r.fulfill({ response: res, json: j }) })
  await button(w, 'Record a count').click(); await d.getByLabel('Find a lot').fill(old); await see(d, '1 found. Choose below.'); await d.getByLabel('Lot', { exact: true }).selectOption('lt_old')
})
test('a store with 260 lots is counted in steps, by search or by scan, and nothing typed is lost', async () => {
  const w = await as('warehouse', '/staff', 'MY', 390); await w.route(/api\/v1\/staff\/sheet/, async r => { const res = await r.fetch(), j = await res.json(), one = j.items[0]; j.items = Array.from({ length: 260 }, (_, i) => ({ ...one, id: 'x' + i, code: 'LOT-' + String(i).padStart(3, '0') })); await r.fulfill({ response: res, json: j }) })
  await w.goto(base + '/staff/transfers?part=sheet'); await place(w, 'Bangsar'); const f = w.locator('main ul input'); await f.first().waitFor(); await see(w, '100 of 260 rows are shown.'); assert.equal(await f.count(), 100)
  await f.nth(0).fill('3'); const find = w.getByLabel('Lot, name or SKU'); await find.fill('lot-259'); await w.waitForTimeout(100); assert.equal(await f.count(), 1); await f.first().fill('7'); await see(w, 'Send counts (2)')
  await find.press('Enter'); await find.fill(''); await w.waitForTimeout(100); assert.equal(await f.nth(0).inputValue(), '3'); await button(w, 'Show more').click(); await see(w, '200 of 260 rows are shown.'); await see(w, 'Send counts (2)'); await f.nth(0).fill('')
  assert.ok(await w.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'the page scrolls sideways')
})
test('one sample per visitor, and a new code for the next', async () => {
  const p = await as('adviser', '/staff/discovery?part=give'); if (await p.getByLabel('Location').count()) await fill(p, { Location: 'Senopati' }); const vial = n => p.getByRole('checkbox', { name: n }); await vial(/Pagi/).check(); await vial(/Sela/).check(); await button(p, 'Give 2 samples').click(); await see(p, 'Sample recorded.')
  assert.ok(await vial(/Pagi/).isDisabled()); assert.ok(await button(p, 'Give a sample').isDisabled()); assert.equal((await api(p, 'discovery')).given.reduce((n, g) => n + g.units, 0), 2)
  await button(p, 'Next visitor').click(); await vial(/Pagi/).check(); assert.ok(await button(p, 'Give a sample').isEnabled())
})
test('an adviser opens a slot', async () => {
  const p = await as('adviser', '/staff/visits'); await button(p, 'Open a slot').click(); const d = dialog(p), at = new Date(Date.now() + 3 * 86400000).toISOString().slice(0, 10) + 'T14:00'; await fill(d, { Service: 'Consultation', Location: 'Senopati', Starts: at, 'Staff member': 1 }); await d.getByLabel('English').check(); await button(d, 'Open a slot').click(); await see(p, /14[:.]00/)
})
test('unknown money is kept aside, then sent back by two people; bank lines never double', async () => {
  const f = await as('finance', '/staff/payments'); await button(f, 'Record unknown money').click(); let d = dialog(f); await fill(d, { Kind: 'Bank transfer', Amount: '75000', Reference: 'TRF-LOST-1', Location: 1 }); await button(d, 'Record unknown money').click(); await see(f, 'Sender unknown')
  await button(f, 'Send back').click(); d = dialog(f); await fill(d, { Reference: 'OUT-1', Reason: 'No order found' }); await button(d, 'Send back').click(); await see(f, 'Waiting for approval')
  await f.goto(base + '/staff/payments?part=bank')
  for (let i = 0; i < 2; i++) { await button(f, 'Add bank lines').click(); d = dialog(f); await fill(d, { Account: 'main', Lines: '2026-12-24; BNK-77; 75.000' }); await see(d, /1 lines/); await button(d, 'Add bank lines').click(); await d.waitFor({ state: 'detached' }); await f.locator('main').getByText('BNK-77').first().waitFor() }
  assert.equal((await api(f, 'settlements')).bank.filter(b => b.reference === 'BNK-77').length, 1)
})
test('a recall blocks the lot, lists what it touched and closes only when all is decided', async () => {
  const p = await as('safety', '/staff/lots'); await p.getByRole('link', { name: /^S01-A/ }).first().click(); await button(p, 'Start a recall').click(); await fill(dialog(p), { Reason: 'Pump leak reports' }); await button(dialog(p), 'Start a recall').click(); await see(p, 'People who have it'); await see(p, 'Still undecided')
  assert.equal(await button(p, 'Close recall').count(), 0)
  // A walk-in buyer cannot be reached, but someone still has to write down that decision.
  for (const rows = p.locator('main tr').filter({ has: button(p, 'Decide') }); await p.getByText('Still undecided').count();) { const left = await rows.count(); await rows.first().getByRole('button', { name: 'Decide' }).click(); const d = dialog(p); await fill(d, { Status: 'Resolved', Decision: 'Isolated and counted' }); await button(d, 'Decide').click(); await d.waitFor({ state: 'detached' }); for (let i = 0; i < 50 && await rows.count() >= left; i++) await p.waitForTimeout(100) }
  await button(p, 'Close recall').click(); await fill(dialog(p), { 'Preventive action': 'Pump supplier audit' }); await button(dialog(p), 'Close recall').click(); await see(p, 'Waiting for approval')
  const c = await as('cashier2', '/staff/till'); assert.ok(c)
})
const post = (p, path, body) => p.evaluate(async ([path, body]) => { const r = await fetch('/api/v1/' + path, { method: 'POST', headers: { 'content-type': 'application/json', 'x-rona': '1', 'idempotency-key': crypto.randomUUID() }, body: JSON.stringify(body) }), j = await r.json(); if (!r.ok) throw Error(path + ' ' + JSON.stringify(j)); return j }, [path, body])
/** An order placed the way the shop places it. */
async function shopOrder(p, fulfil, extra = {}, place = {}) {
  const c = await api(p, 'catalogue'), store = (await api(p, 'organisation')).locations.find(l => l.kind === 'store'), q = await post(p, 'shop/quote', { market: 'MY', location: store.id, lines: [{ sku: c.items.find(k => k.code === 'S02').id, qty: 1 }], fulfil, ...extra }), secret = 'ab'.repeat(24)
  const o = await post(p, 'shop/order', { quote: q.id, secret: secret + fulfil, total: q.total, lang: 2, gift: { wrap: true, message: 'Selamat hari jadi', recipient: 'Aina' }, ...place }); return { ...o, total: q.total, secret: secret + fulfil }
}
test('a bank file is loaded as the bank gives it, and the columns are remembered', async () => {
  const f = await as('finance', '/staff/payments?part=bank'), csv = 'Account No,:,000111\n\nDate,Description,Amount,,Balance\n24/12/2026,FILE ONE,"75,000.00",CR,"175,000.00"\n25/12/2026,FILE FEE,"5,000.00",DB,"170,000.00"\nOpening balance,:,"100,000.00"\n', file = { name: 'bank.csv', mimeType: 'text/csv', buffer: Buffer.from(csv) }
  for (let i = 0; i < 2; i++) {
    await button(f, 'Add bank lines').click(); const d = dialog(f); await fill(d, { Account: 'main' }); await d.locator('input[type=file]').setInputFiles(file)
    assert.equal(await d.getByLabel('Date', { exact: true }).inputValue(), '0'); assert.equal(await d.getByLabel('Bank description', { exact: true }).inputValue(), '1')
    // The bank left the head of its CR and DB column empty, so a person says what it is. The next time it is known.
    if (i) assert.equal(await d.getByLabel('Column that says CR or DB').inputValue(), '3'); else await d.getByLabel('Column that says CR or DB').selectOption('3')
    await see(d, /2 lines\. In Rp\s?75\.000, out Rp\s?5\.000/); await see(d, '1 rows cannot be used'); await d.getByLabel('I have looked. Leave these rows out.').check()
    await button(d, 'Add bank lines').click(); await d.waitFor({ state: 'detached' }); await f.locator('main').getByText('FILE ONE').first().waitFor()
  }
  assert.deepEqual((await api(f, 'settlements')).bank.filter(b => b.reference.startsWith('FILE')).map(b => b.amount).sort((a, b) => a - b), [-5000, 75000])
})
test('a payout report is booked from its own columns', async () => {
  const f = await as('finance', '/staff/settlement', 'MY', 360), csv = 'Order ID,Product price,Commission fee,Total released\nFILE-1,"1,000.00",100.00,900.00\nFILE-2,50.00,5.00,45.00\n'
  await button(f, 'Import a report').click(); const d = dialog(f); await fill(d, { Shop: 1, 'Statement number': 'FILE-PAY' }); await d.getByLabel('Net the marketplace states').fill('945.00')
  await d.locator('input[type=file]').setInputFiles({ name: 'income.csv', mimeType: 'text/csv', buffer: Buffer.from(csv) }); assert.equal(await d.getByLabel('Order number', { exact: true }).inputValue(), '0')
  await d.getByLabel('Product price').selectOption('item_gross'); await d.getByLabel('Commission fee').selectOption('commission'); await see(d, /does not|differ|1,155\.00/); await d.getByLabel('This report writes deductions without a minus sign').check(); await see(d, /4 lines.*RM\s?945\.00/)
  assert.equal(await d.evaluate(e => e.scrollWidth - e.clientWidth), 0); if (process.env.SHOTS) await f.screenshot({ path: process.env.SHOTS + '/payout.png' })
  await button(d, 'Book').click(); await see(d, 'Close'); const s = (await api(f, 'settlements')).statements.find(x => x.ext === 'FILE-PAY'); assert.equal(s.net, 94500); assert.equal(s.declared, 94500)
})
test('a marketplace order export is read from its own columns, and buyer details stay on the device', async () => {
  const p = await as('channels', '/staff/channels?tab=orders', 'MY', 360), all = await api(p, 'channels'), l = all.listings.find(x => x.state === 'mapped'), shop = all.connections.find(x => x.id === l.connection), csv = `Order ID,Order Status,Product ID,Variation ID,Quantity,Deal price,Buyer\nXF-1,To ship,${l.item},${l.variation},1,199.00,Example Buyer\nXF-2,Unpaid,${l.item},${l.variation},1,199.00,Example Buyer\nXF-3,Strange,${l.item},${l.variation},1,199.00,Example Buyer\n`
  await button(p, 'Bring in an order file').click(); const d = dialog(p); await d.getByLabel('Shop', { exact: true }).selectOption(shop.id); await d.locator('input[type=file]').setInputFiles({ name: 'orders.csv', mimeType: 'text/csv', buffer: Buffer.from(csv) })
  assert.equal(await d.getByLabel('Order number', { exact: true }).inputValue(), '0'); assert.equal(await d.getByLabel('To ship', { exact: true }).inputValue(), 'new'); assert.equal(await d.getByLabel('Unpaid', { exact: true }).inputValue(), 'skip')
  await d.getByLabel("Price after the seller's discount").selectOption('5'); await d.getByLabel('Strange', { exact: true }).selectOption('skip'); await see(d, '1 lines from 1 orders. 2 rows left out by status.')
  assert.equal(await d.evaluate(e => e.scrollWidth - e.clientWidth), 0); if (process.env.SHOTS) await p.screenshot({ path: process.env.SHOTS + '/orders.png' })
  const sent = p.waitForRequest(r => /import/.test(r.url() + r.postData()) && r.method() === 'POST'); await button(d, 'Check the file').click(); const body = (await sent).postData(); assert.match(body, /XF-1/); assert.doesNotMatch(body, /Example Buyer|XF-2/)
  await button(dialog(p), 'Accept the orders').waitFor(); assert.match(await dialog(p).innerText(), new RegExp(l.item))
})
test('a whole product list is matched by our code and the size', async () => {
  const p = await as('channels', '/staff/channels?tab=listings', 'MY', 360), all = await api(p, 'channels'), shop = all.connections[0], code = all.listings.find(x => x.own_ul === 30000).code
  await button(p, 'Bring in a product list').click(); const d = dialog(p); await d.getByLabel('Shop', { exact: true }).selectOption(shop.id)
  await d.locator('input[type=file]').setInputFiles({ name: 'products.csv', mimeType: 'text/csv', buffer: Buffer.from(`Product ID,Product Name,Seller SKU,Price\nPL-1,Pagi 30 ml,${code},199.00\nPL-2,Pagi 50 ml,${code},199.00\n`) })
  assert.equal(await d.getByLabel('Our SKU code').inputValue(), '2'); assert.equal(await d.evaluate(e => e.scrollWidth - e.clientWidth), 0); if (process.env.SHOTS) await p.screenshot({ path: process.env.SHOTS + '/goods.png' })
  await button(d, 'Bring in a product list').click(); await see(d, '1 matched, 1 to review, 0 unchanged.'); await see(d, 'The size differs from ours.')
  assert.deepEqual((await api(p, 'channels')).listings.filter(x => x.item.startsWith('PL-')).map(x => [x.item, x.state]).sort(), [['PL-1', 'mapped'], ['PL-2', 'review']])
})
test('the payments behind one bank line are ticked from the provider\'s report', async () => {
  const f = await as('finance', '/staff/payments?part=bank', 'ID', 360), two = [['tn_x1', 'QR-7001', 50000], ['tn_x2', 'QR-7002', 80000]].map(([id, reference, amount]) => ({ id, reference, amount, kind: 'qris', day: '2026-12-24' })), sum = two.reduce((a, x) => a + x.amount, 0)
  // The server side is tested with 200 payments; here the page gets two that wait.
  await f.route('**/api/v1/staff/tenders*', async r => { const x = await r.fetch(), body = await x.json(); await r.fulfill({ response: x, json: { ...body, unbanked: [...body.unbanked, ...two] } }) }); await f.reload()
  await button(f, 'Add bank lines').click(); let d = dialog(f); await fill(d, { Account: 'main', Lines: `2026-12-24; SETTLE-DAY; ${sum - 700}` }); await button(d, 'Add bank lines').click(); await d.waitFor({ state: 'detached' })
  await f.locator('main tr').filter({ hasText: 'SETTLE-DAY' }).getByRole('button').last().click(); d = dialog(f); await d.getByText("Tick them from the provider's report").click()
  await d.locator('input[type=file]').setInputFiles({ name: 'settle.csv', mimeType: 'text/csv', buffer: Buffer.from('Reference,Amount,Fee\n' + two.map(x => `${x.reference},"${x.amount}",350`).join('\n') + '\nNOT-OURS,1000,1\n') })
  await see(d, '2 payments ticked'); await see(d, 'No waiting payment has the reference: NOT-OURS'); assert.equal(await d.locator('fieldset input:checked').count(), 2); assert.equal(await d.evaluate(e => e.scrollWidth - e.clientWidth), 0); if (process.env.SHOTS) await f.screenshot({ path: process.env.SHOTS + '/paid.png' })
  await d.locator('label').filter({ hasText: /fee/i }).last().waitFor(); await f.unroute('**/api/v1/staff/tenders*')
})
test('a price list shows the largest changes before it is used', async () => {
  const f = await as('finance', '/staff/prices', 'MY', 360), k = (await api(f, 'prices')).items.find(x => x.code === 'S03'), was = k.prices.find(p => p.location === '*' && p.channel === '*').amount
  await button(f, 'Bring in a price list').click(); const d = dialog(f); await d.locator('input[type=file]').setInputFiles({ name: 'prices.csv', mimeType: 'text/csv', buffer: Buffer.from(`SKU,Harga\nS03,${((was + 1000) / 100).toFixed(2)}\n`) })
  await see(d, '1 prices change, 0 stay the same.'); assert.equal(await d.evaluate(e => e.scrollWidth - e.clientWidth), 0); if (process.env.SHOTS) await f.screenshot({ path: process.env.SHOTS + '/prices.png' })
  await fill(d, { Reason: 'January list' }); await button(d, 'Bring in a price list').click(); await see(d, '1 prices are set.'); assert.equal((await api(f, 'prices')).items.find(x => x.code === 'S03').prices[0].amount, was + 1000)
  await post(f, 'staff/do/price.set', { sku: k.id, amount: was, reason: 'Back' })
})
test('a purchase order is filled in from a sheet, and only what is missing stays open', async () => {
  const b = await as('buyer', '/staff/partners', 'MY', 360), items = (await api(b, 'catalogue')).items.filter(k => k.kind !== 'kit').slice(0, 10), x = await api(b, 'purchasing'), supplier = x.suppliers.find(s => s.state === 'approved' && s.expires > x.now).id, n = items.length, sum = items.reduce((a, _, i) => a + i + 2, 0); assert.ok(n > 8, 'a list this long is folded')
  await button(b, 'New purchase order').click(); const d = dialog(b), who = d.getByLabel('Supplier'); if (await who.count()) await who.selectOption(supplier)
  await button(d, 'Fill in from a file').click(); await d.locator('input[type=file]').setInputFiles({ name: 'order.csv', mimeType: 'text/csv', buffer: Buffer.from('SKU,Qty,Cost\n' + items.map((k, i) => `${k.code},${i + 2},${i === n - 1 ? '' : '12.50'}`).join('\n')) })
  await see(d, `${n} products, ${sum} items. 0 rows without a quantity are passed over.`); await button(d, 'Use these lines').click(); await see(d, `2 × `); assert.equal(await d.evaluate(e => e.scrollWidth - e.clientWidth), 0)
  if (process.env.SHOTS) await b.screenshot({ path: process.env.SHOTS + '/order.png' })
  const cost = d.getByLabel('Unit cost', { exact: true }); assert.equal(await cost.count(), 1, 'only the line without a cost is open'); if (!await cost.inputValue()) await cost.fill('9'); await button(d, 'Place order').click(); await d.waitFor({ state: 'detached' })
  assert.deepEqual((await api(b, 'purchasing')).orders[0].lines.map(l => l.ordered).sort((a, c) => a - c), items.map((_, i) => i + 2)); await post(b, 'staff/do/po.close', { id: (await api(b, 'purchasing')).orders[0].id, reason: 'Test' })
})
test('a delivery is received from its packing list, and the page says what the order still waits for', async () => {
  const b = await as('buyer', '/staff', 'MY'), items = (await api(b, 'catalogue')).items, k = c => items.find(x => x.code === c).id, supplier = (await seller(b)).id, po = (await post(b, 'staff/do/po.save', { supplier, lines: [{ sku: k('S01'), ordered: 12, unit_cost: 9000 }, { sku: k('P01'), ordered: 6, unit_cost: 5000 }] })).id
  const w = await as('warehouse', '/staff/receive', 'MY', 360); await place(w, 'Bangsar'); await button(w, 'Receive from a packing list').click(); const d = dialog(w), which = d.getByLabel('Purchase order'); if (po) await which.selectOption(po)
  await d.locator('input[type=file]').setInputFiles({ name: 'packing.csv', mimeType: 'text/csv', buffer: Buffer.from('SKU,Batch,Qty,Expiry\nS01,PK-1,6,2029-01-31\nS01,PK-2,4,2029-02-28\nP01,PK-3,6,2029-03-31\n') })
  await see(d, '3 lots, 16 units. The order then still waits for 2 units.'); await tick(d, 'Bought'); assert.equal(await d.evaluate(e => e.scrollWidth - e.clientWidth), 0); if (process.env.SHOTS) await w.screenshot({ path: process.env.SHOTS + '/pack.png' })
  await button(d, 'Receive into quarantine').click(); await see(d, '3 lots received, 16 units.'); const o = (await api(w, 'purchasing')).orders.find(x => x.id === po); assert.deepEqual(o.lines.map(l => l.received).sort((x, y) => x - y), [6, 10]); await post(b, 'staff/do/po.close', { id: po, reason: 'Test' })
})
test('the lots of one delivery are checked together by two people, and a lot can be left out', async () => {
  const b = await as('buyer', '/staff', 'MY'), items = (await api(b, 'catalogue')).items, sku = items.find(x => x.code === 'P01').id, supplier = (await seller(b)).id, po = (await post(b, 'staff/do/po.save', { supplier, lines: [{ sku, ordered: 9, unit_cost: 5000 }] })).id
  const w = await as('warehouse', '/staff', 'MY'), location = (await api(w, 'organisation')).locations.find(l => l.name === 'Bangsar').id; await post(w, 'staff/do/lot.load', { location, po, ownership: 'purchased', rows: [1, 2, 3].map(n => ({ sku, code: 'TG-' + n, good: 3 })) })
  await b.setViewportSize({ width: 360, height: 900 }); await b.goto(base + '/staff/lots'); await see(b, '3 lots of one delivery wait for an authenticity file'); const card = (p, words) => p.locator('main').getByText(words).locator('xpath=ancestor::*[.//button][1]').getByRole('button', { name: 'Check together' }); await card(b, '3 lots of one delivery').click()
  let d = dialog(b); await d.getByRole('checkbox', { name: /TG-3/ }).uncheck(); await see(d, '2 of 3 lots chosen'); const fields = (await api(b, 'me')).kinds.find(k => k.kind === 'authenticity').fields; assert.ok(fields.packaging); if (process.env.SHOTS) await b.screenshot({ path: process.env.SHOTS + '/together.png' })
  for (const el of await d.locator('select').all()) await el.selectOption('match'); for (const el of await d.locator('input[type=text], input:not([type]), textarea').all()) if (await el.isVisible()) await el.fill('Read on the cartons'); const yes = d.getByRole('checkbox', { name: /expiry/i }); if (await yes.count()) await yes.check()
  assert.equal(await d.evaluate(e => e.scrollWidth - e.clientWidth), 0); await button(d, 'Send the file for these lots').click(); await d.waitFor({ state: 'detached' })
  const s = await as('safety', '/staff/lots', 'MY', 360); await card(s, '2 lots with the same file').click(); d = dialog(s); await see(d, 'Read on the cartons'); if (process.env.SHOTS) await s.screenshot({ path: process.env.SHOTS + '/release.png' }); await fill(d, { Reason: 'Read' }); await button(d, 'Approve and release these lots').click(); await d.waitFor({ state: 'detached' })
  const all = (await api(s, 'lots')).items.filter(l => /^TG-/.test(l.code)).map(l => [l.code, l.state]).sort(); assert.deepEqual(all, [['TG-1', 'released'], ['TG-2', 'released'], ['TG-3', 'quarantine']])
})
test('a store is filled up in one shipment and receives it in one press', async () => {
  const w = await as('warehouse', '/staff/transfers', 'MY', 360), places = (await api(w, 'organisation')).locations, from = places.find(l => /^Gudang/.test(l.name)), to = places.find(l => l.name === 'Bangsar'), has = (await api(w, 'lots?state=released&n=1000&at=' + from.id)).items.filter(l => l.stock.some(s => s.location === from.id && s.bucket === 'available'))
  if (has.length < 2) { const back = (await api(w, 'lots?state=released&n=1000&at=' + to.id)).items.filter(l => /^[SV]0[12]$/.test(l.sku_code) && l.stock.some(s => s.location === to.id && s.bucket === 'available' && s.qty > 4)); for (const l of back.slice(0, 2)) await post(w, 'staff/do/transfer.take', { location: from.id, ids: [(await post(w, 'staff/do/transfer.send', { lot: l.id, from: to.id, to: from.id, qty: 2 })).id] }) }
  const busy = (await api(w, 'lots')).transfers.length; await button(w, 'Fill up a store').click(); const d = dialog(w); await d.getByLabel('From').selectOption({ label: from.name }); const goal = d.getByLabel('To', { exact: true }); await goal.waitFor(); await goal.selectOption({ label: 'Bangsar' })
  const f = d.getByRole('textbox', { name: /^Units: / }); await f.nth(1).waitFor(); for (let i = 0; i < await f.count(); i++) await f.nth(i).fill(i < 2 ? '1' : ''); await see(d, '2 lots, 2 units'); assert.equal(await d.evaluate(e => e.scrollWidth - e.clientWidth), 0); if (process.env.SHOTS) await w.screenshot({ path: process.env.SHOTS + '/ship.png' })
  await button(d, 'Send all of it').click(); await d.waitFor({ state: 'detached' }); await see(w, `${2 + busy} lots are on the way to Bangsar`); await button(w, 'All of it arrived').click(); await dialog(w).getByRole('button', { name: /^Receive \d+ units$/ }).click(); await dialog(w).waitFor({ state: 'detached' }); assert.equal((await api(w, 'lots')).transfers.filter(x => x.state === 'sent').length, 0)
})
/** Payment seen in the bank, then every lot scanned: pack, lot label, seal, leak. */
async function payAndPick(order) {
  const m = await as('manager', '/staff/orders/' + order.id, 'MY'); await button(m, 'Record payment').click(); await fill(dialog(m), { Kind: 'Bank transfer', Evidence: 'Seen in the bank or provider app', Reference: 'TRF-' + order.id.slice(-6) }); await button(dialog(m), 'Record payment').click(); await m.locator('header').getByText('paid', { exact: true }).waitFor()
  const w = await as('warehouse', '/staff/orders/' + order.id, 'MY', 375), h = (await api(w, 'order?id=' + order.id)).holds[0], b = await as('buyer', '/staff', 'MY'), barcode = async c => (await api(b, 'sku?id=' + (await api(b, 'catalogue')).items.find(k => k.code === c).id)).aliases.find(a => a.kind === 'barcode').value, code = await barcode('S02'), other = await barcode('S01')
  await button(w, 'Start picking').click(); const d = dialog(w); await scan(d, other); await see(d, refusals['err.WRONG_PACK'][2]); await scan(d, code); await d.getByLabel('Scan or type the lot number').waitFor(); await scan(d, 'OTHER-1'); await see(d, refusals['err.WRONG_LOT'][2]); await scan(d, h.lot_code); assert.equal(await button(d, 'Goods are ready').count(), 0, 'nothing is confirmed before the last look'); await button(d, 'Sealed, no leak. Goods are ready').click(); await d.waitFor({ state: 'detached' }); return w
}
test('a paid pickup order in Malaysia is scanned, then handed over once against its code', async () => {
  const m = await as('manager', '/staff', 'MY'), o = await shopOrder(m, 'pickup'); await payAndPick(o)
  const found = await post(m, 'shop/lookup', { secret: o.secret }), code = found.pickup; assert.ok(code)
  const c = await as('cashier', '/staff/orders', 'MY'); await button(c, 'Hand over order').click(); await fill(dialog(c), { Code: 'WRONG12345' }); await button(dialog(c), 'Hand over order').click(); await see(c, refusals['err.PICKUP_CODE'][2]); await fill(dialog(c), { Code: code }); await c.waitForURL(/orders\/or_/); await c.locator('header').getByText('done', { exact: true }).waitFor(); await see(c, 'RM'); await see(c, 'Give these goods to the customer'); await c.getByRole('link', { name: 'Hand over another' }).click(); await dialog(c).getByLabel('Code').waitFor()
})
test('a delivery order goes out only on an approved lane and leaves stock when the carrier accepts it', async () => {
  const w0 = await as('warehouse', '/staff/dispatch', 'MY', 375), day = new Date(Date.now() + 200 * 86400000).toISOString().slice(0, 10)
  const lane = await post(w0, 'staff/do/doc.save', { kind: 'lane', subject: '', data: { carrier: 'Example Road', service: 'Standard', direction: 'outward', mode: 'road', from: 'Bangsar', to: 'MY', max_ml: 500, max_units: 5, fee: 900, classification: 'UN1266 LQ', contract: 'Synthetic', accepted: true, promise_days: 3, expires: day } }), s = await as('safety', '/staff', 'MY')
  await post(w0, 'staff/do/doc.move', { id: lane.id, rev: lane.rev ?? 1, to: 'review', reason: 'Ready' }); await post(s, 'staff/do/doc.move', { id: lane.id, rev: lane.rev ?? 1, to: 'approved', reason: 'Checked' })
  const m = await as('manager', '/staff', 'MY'), o = await shopOrder(m, 'delivery', { lane: lane.id }, { address: '12 Jalan Contoh, 59000 Kuala Lumpur' })
  const w = await payAndPick(o); await see(w, 'Selamat hari jadi'); await button(w, 'Pack a parcel').click(); let d = dialog(w); await fill(d, { 'Carrier lane': 1, 'Dangerous goods papers': 'Example form 1' }); await button(d, 'Pack a parcel').click(); await d.waitFor({ state: 'detached' })
  for (const [to, x] of [['Labelled', { 'Tracking code': 'TRK-1' }], ['Accepted by carrier', {}]]) { await button(w, 'Update').click(); d = dialog(w); await fill(d, { To: to, ...x, Evidence: 'Manifest 1' }); await button(d, 'Update').click(); await d.waitFor({ state: 'detached' }) }
  await see(w, 'With the carrier'); assert.equal((await api(w, 'order?id=' + o.id)).state, 'done')
})
test('many parcels get their tracking number from a file, leave with the courier and arrive in one go each', async () => {
  const w = await as('warehouse', '/staff', 'MY'), m = await as('manager', '/staff', 'MY'), lane = (await api(w, 'dispatch')).lanes.find(l => l.carrier === 'Example Road').id, made = []
  for (const n of [1, 2]) { const o = await shopOrder(m, 'delivery', { lane }, { address: n + ' Jalan Contoh, 59000 Kuala Lumpur' }), p = await payAndPick(o), full = await api(p, 'order?id=' + o.id); await post(w, 'staff/do/parcel.pack', { order: o.id, holds: full.holds.map(h => h.id), lane, documents: 'Example form ' + n }); made.push({ id: o.id, number: full.number }) }
  const p = await as('warehouse', '/staff/dispatch?part=parcels', 'MY', 360); await p.getByRole('button', { name: /^Tracking numbers from a file/ }).click(); let d = dialog(p)
  await d.locator('input[type=file]').setInputFiles({ name: 'resi.csv', mimeType: 'text/csv', buffer: Buffer.from('Order no,Tracking number\n' + made.map((o, i) => `${o.number},EXR-10${i}`).join('\n') + '\nNOPE-1,EXR-999\n') })
  await see(d, '2 parcels get a tracking number.'); await d.getByRole('checkbox').check(); await fill(d, { Evidence: 'resi.csv' }); assert.equal(await d.evaluate(e => e.scrollWidth - e.clientWidth), 0); await button(d, 'Save 2 parcels').click(); await d.waitFor({ state: 'detached' })
  for (const [name, words] of [[/^Handed to the courier/, 'Receipt 5'], [/^Arrived/, 'Tracking page']]) {
    await p.getByRole('button', { name }).click(); d = dialog(p); for (const box of await d.getByRole('checkbox').all()) { const mine = await box.evaluate((e, ns) => ns.some(n => e.closest('label').textContent.includes(n)), made.map(o => o.number)); await box.setChecked(mine) }
    await fill(d, { Evidence: words }); if (process.env.SHOTS) await p.screenshot({ path: process.env.SHOTS + '/parcels.png' }); await button(d, 'Save 2 parcels').click(); await d.waitFor({ state: 'detached' })
  }
  for (const [i, o] of made.entries()) { const x = await api(w, 'order?id=' + o.id); assert.deepEqual([x.state, x.parcels[0].state, x.parcels[0].tracking], ['done', 'delivered', 'EXR-10' + i]) }
})
test('the start page names what is waiting for each role and every row opens the place to do it', async () => {
  const c = await as('cashier', '/staff'), sold = (await api(c, 'orders')).items.find(o => o.origin === 'pos' && o.state === 'done') ?? (await api(c, 'orders')).items.find(o => o.state === 'done'), line = (await api(c, 'order?id=' + sold.id)).lines.find(l => l.fulfilled > l.returned)
  await c.evaluate(async i => { const r = await fetch('/api/v1/staff/do/rma.open', { method: 'POST', headers: { 'content-type': 'application/json', 'x-rona': '1', 'idempotency-key': crypto.randomUUID() }, body: JSON.stringify(i) }); if (!r.ok) throw Error(await r.text()) }, { order: sold.id, line: line.id, qty: 1, reason: 'Changed mind', seal: 'sealed' })
  await c.reload(); await see(c, 'Returns to receive')
  for (const who of ['manager', 'warehouse', 'finance', 'safety', 'cashier']) {
    const p = await as(who, '/staff', 'ID', 390); await p.locator('main dl').first().waitFor(); const work = (await api(p, 'console')).work, rows = p.locator('main ul li a[href^="/staff"]:not([href^="/staff/channels?shop="])'); assert.equal(await rows.count(), work.length, who)
    for (let i = 0; i < work.length; i++) { await p.goto(new URL('/staff', p.url()).href); const row = rows.nth(i); await row.waitFor(); assert.match(await row.innerText(), new RegExp('^' + work[i].n)); await row.click(); await p.locator('main h1').first().waitFor(); assert.equal(new URL(p.url()).pathname, work[i].href.split('?')[0]); assert.doesNotMatch(await p.locator('main').innerText(), /outside your access|server had a problem/) }
  }
})
test('no screen raised a script or security-policy error', () => assert.deepEqual(trouble, []))
test('a refill needs both approvals, is entered in millilitres and uses up its lot', async () => {
  const post = (p, op, input) => p.evaluate(async ([op, input]) => { const r = await fetch('/api/v1/staff/do/' + op, { method: 'POST', headers: { 'content-type': 'application/json', 'x-rona': '1', 'idempotency-key': crypto.randomUUID() }, body: JSON.stringify(input) }), j = await r.json(); if (!r.ok) throw Error(op + ' ' + JSON.stringify(j)); return j }, [op, input])
  const w = await as('warehouse', '/staff'), c = (await api(w, 'catalogue')).items, store = (await api(w, 'organisation')).locations.find(l => l.name === 'Senopati').id, lot = await post(w, 'lot.receive', { location: store, sku: c.find(k => k.code === 'R01').id, code: 'RF-01', ownership: 'own', unit_cost: 1000, expiry: '2028-01-01', good: 500, damaged: 0 })
  const st = await as('studio', '/staff'), sf = await as('safety', '/staff'), f = await post(st, 'doc.save', { kind: 'lotfile', subject: lot.id, data: { batch: 'B', quality: 'pass', retention_sample: 'S', packaging_copy: '1', documents: ['x'] } })
  await post(st, 'doc.move', { id: f.id, rev: 1, to: 'review', reason: 'Ready' }); await post(sf, 'doc.move', { id: f.id, rev: 1, to: 'approved', reason: 'Checked' }); await post(sf, 'lot.release', { id: lot.id, reason: 'Checked' })
  const m = await as('manager', '/staff/visits?part=approvals'); await button(m, 'New record').click(); await fill(dialog(m), { About: 'Pagi 30 ml · S01', Market: 'Indonesia', Process: 'Example process', Location: 'Senopati', Evidence: 'Example letter', 'Valid until': '2027-06-01' })
  await dialog(m).getByLabel('Manufacturer allows refills').check(); await dialog(m).getByLabel('Safety assessment passed').check(); await button(dialog(m), 'Save').click()
  const move = async (p, to) => { await p.locator('main tr').filter({ hasText: 'Example process' }).first().getByRole('button').first().click(); await see(dialog(p), 'Senopati'); assert.ok(!/(lo|k|sk)_[a-z0-9]{6}/.test(await dialog(p).innerText()), 'names, not ids'); await dialog(p).getByLabel('Reason').fill('Checked'); await dialog(p).getByRole('button', { name: to }).click(); await dialog(p).waitFor({ state: 'detached' }) }
  await move(m, /review/i); const s = await as('safety', '/staff/visits?part=approvals'); await move(s, /approve/i)
  const p = await as('adviser', '/staff/visits?part=refills', 'ID', 375); await button(p, 'New record').click()
  await fill(dialog(p), { SKU: 'Pagi 30 ml · S01', 'Bottle brand': 'Rona', 'Bottle size': '30', 'Bottle condition': 'Good', 'Refill lot': 1, 'Number on the bottle': 'OLD-1', 'Measured fill': '29,8', Lost: '0.4', Inspection: 'Passed' }); await dialog(p).getByLabel('Owner agreed').check(); await button(dialog(p), 'Save').click()
  await button(p, 'Finish refill').click(); await see(dialog(p), 'Finish refill: Senopati'); await fill(dialog(p), { Reason: 'Inspected' }); await dialog(p).getByRole('checkbox').check(); await dialog(p).locator('button[type=submit]').click(); await p.waitForTimeout(800)
  const job = (await api(p, 'docs?kind=refill_job')).items[0]; assert.equal(job.state, 'ready'); assert.equal(job.data.location, store, 'the store of who wrote it'); assert.equal(job.data.measured_ul, 29800); assert.equal(job.data.loss_ul, 400)
  const left = (await api(await as('warehouse', '/staff'), 'lot?id=' + lot.id)).stock.find(x => x.bucket === 'available').qty; assert.equal(left, 469, '30.2 ml measured and lost takes 31 ml')
})
test('an adviser finds, opens and closes a tester on a phone', async () => {
  const p = await as('adviser', '/staff/discovery?part=testers', 'ID', 390); await see(p, 'No open testers.'); if (await p.getByLabel('Location').count()) await fill(p, { Location: 'Senopati' })
  await button(p, 'Open a tester').click(); let d = dialog(p); await fill(d, { Lot: 1 }); await button(d, 'Open a tester').click(); await button(p, 'Close tester').click(); d = dialog(p); await fill(d, { Outcome: 'Empty' }); await button(d, 'Close tester').click(); await see(p, 'No open testers.')
})
test('the start page opens the till and the pickup code in one tap, and card money starts at what is due', async () => {
  const p = await as('cashier', '/staff', 'ID', 390); const links = p.getByRole('navigation', { name: 'Start' }); await links.getByRole('link', { name: 'Hand over order' }).click(); await dialog(p).getByLabel('Code').waitFor()
  await p.goto(base + '/staff'); await links.getByRole('link', { name: 'Till' }).click(); if (await button(p, 'Open the till').or(p.locator('#till-find')).first().waitFor().then(() => button(p, 'Open the till').count())) { await fill(p, { 'Cash in the drawer': '500000' }); await button(p, 'Open the till').click() }
  await p.getByRole('searchbox', { name: 'Scan or find a product' }).fill('pagi'); await p.getByRole('button', { name: /Sela/ }).first().waitFor({ state: 'detached' }); await p.getByRole('button', { name: /^Pagi 30 ml/ }).click(); assert.equal(await p.locator('#till-find').inputValue(), '', 'the field is ready for the next product'); await p.getByRole('button', { name: /^Sela/ }).first().waitFor(); await button(p, 'Take payment').click(); const d = dialog(p); await d.getByRole('radio', { name: 'QRIS' }).check({ force: true }); await see(d, 'Exact'); assert.ok(await button(d, 'Complete sale').isDisabled(), 'a reference is still needed')
})

/** One answer out of a few that are all in view. */
const tick = (p, name) => p.getByRole('radio', { name }).check({ force: true }), place = tick
/** Counts taps the way a thumb makes them. Choosing from a list is two. */
const thumb = () => { let n = 0; return { get taps() { return n }, async tap(l) { await l.click(); n++ }, async type(l, v) { await l.waitFor(); if (!await l.evaluate(e => e === document.activeElement)) await this.tap(l); await l.pressSequentially(v) }, async pick(l, label) { await l.selectOption({ label }); n += 2 } } }
const start = async (p, name) => { await p.goto(base + '/staff'); return p.getByRole('navigation', { name: 'Start' }).getByRole('link', { name }) }
test('the daily jobs stay short on a phone', async () => {
  const c = await as('cashier', '/staff/till', 'MY', 390)
  await button(c, 'Open the till').or(c.getByRole('button', { name: /Pagi 30 ml/ })).first().waitFor(); if (await button(c, 'Open the till').count()) { await fill(c, { 'Cash in the drawer': '500' }); await button(c, 'Open the till').click(); await c.getByRole('button', { name: /Pagi 30 ml/ }).first().waitFor() }
  let h = thumb(); await h.tap(await start(c, 'Till')); await h.tap(c.getByRole('button', { name: /Pagi 30 ml/ }).first()); await h.tap(button(c, 'Cash, exact amount')); await h.tap(button(dialog(c), 'Complete sale')); await see(c, 'Sale complete'); assert.ok(h.taps <= 4, `sale ${h.taps}`)
  const w = await as('warehouse', '/staff/transfers?part=sheet', 'MY', 390); await place(w, 'Bangsar')
  h = thumb(); await h.tap(await start(w, 'Send stock')); let d = dialog(w); await d.getByLabel('Lot', { exact: true }).locator('option', { hasText: 'S03-A3' }).waitFor({ state: 'attached' }); await h.pick(d.getByLabel('Lot', { exact: true }), await d.getByLabel('Lot', { exact: true }).locator('option', { hasText: 'S03-A3' }).innerText()); await h.type(d.getByLabel('Units'), '4'); await h.tap(button(d, 'Send stock')); await d.waitFor({ state: 'detached' }); assert.ok(h.taps <= 5, `send ${h.taps}`)
  h = thumb(); await h.tap(button(w, 'Receive transfer')); await h.tap(button(dialog(w), 'All 4 arrived')); await dialog(w).waitFor({ state: 'detached' }); assert.ok(h.taps <= 2, `receive ${h.taps}`); await see(w, 'No transfers under way.')
  h = thumb(); await h.tap(await start(w, 'Count sheet')); const f = w.locator('main ul input'); await f.first().waitFor(); await h.type(f.nth(0), '1'); await w.keyboard.press('Enter'); assert.ok(await f.nth(1).evaluate(e => e === document.activeElement), 'Enter goes to the next line'); await w.keyboard.type('1'); assert.equal(await f.nth(1).inputValue(), '1'); await f.nth(0).fill(''); await f.nth(1).fill('')
})
test('receiving fills in what has one answer, and leaves it open to change', async () => {
  const b = await as('buyer', '/staff', 'MY'), items = (await api(b, 'catalogue')).items, supplier = (await seller(b)).id, sku = items.find(k => k.code === 'P01').id, order = n => post(b, 'staff/do/po.save', { supplier, lines: [{ sku, ordered: n, unit_cost: 9000 }] })
  const w = await as('warehouse', '/staff/receive', 'MY', 390); await order(12); await w.goto(base + '/staff/receive'); await place(w, 'Bangsar')
  await button(w, 'All 12 arrived').waitFor(); assert.ok(await w.getByRole('radio', { name: /12 × Ember 04 50 ml/ }).isChecked(), 'the only delivery is chosen'); await tick(w, 'Bought'); await fill(w, { Lot: 'P01-B7' }); await button(w, 'All 12 arrived').click(); assert.equal(await w.getByLabel('Good units').inputValue(), '12'); await button(w, 'Receive into quarantine').click(); await see(w, 'Received 12 units of lot P01-B7')
  await order(5); const h = thumb(); await h.tap(await start(w, 'Receive goods')); await button(w, 'All 5 arrived').waitFor(); assert.ok(await w.getByRole('radio', { name: 'Bought' }).isChecked(), 'owned as last time'); await h.type(w.getByLabel(/^Lot/), 'P01-B8'); await h.tap(button(w, 'All 5 arrived')); await h.tap(button(w, 'Receive into quarantine')); await see(w, 'Received 5 units of lot P01-B8'); assert.ok(h.taps <= 4, `receive ${h.taps}`)
})
test('a person limited to one store is offered only what the server accepts', async () => {
  const names = async l => (await l.locator('option').nth(1).waitFor({ state: 'attached' }), await l.locator('option').allInnerTexts()).filter(x => x !== 'Choose'), org = await api(await as('manager', '/staff'), 'organisation')
  const m = await as('manager@second', '/staff/transfers'), me = await api(m, 'me'), here = me.grants[0].location, place = org.locations.find(l => l.id === here).name
  await button(m, 'Record a count').click(); assert.deepEqual(await names(dialog(m).getByLabel('Location')), [place]); assert.equal(await dialog(m).getByLabel('Location').inputValue(), here, 'the only store is filled in')
  for (const [path, name] of [['/staff/shifts', 'New till'], ['/staff/visits', 'Open a slot'], ['/staff/prices', 'Set a price']]) { await m.goto(base + path); await button(m, name).click(); assert.deepEqual(await names(dialog(m).getByLabel('Location')), [place], path) }
  // Whatever is offered here also runs. A made-up tender elsewhere is refused.
  await post(m, 'staff/do/till.save', { location: here, name: 'Till 9' }); await assert.rejects(post(m, 'staff/do/tender.record', { kind: 'transfer', amount: 100, reference: 'TRF-X-1', evidence: 'provider_confirmed', location: org.locations.find(l => l.id !== here).id }), /LOCATION/)
  const f = await as('finance@second', '/staff/payments'); await see(f, 'Your role is limited to some stores.'); assert.equal(await f.getByRole('link', { name: 'Bank' }).count(), 0)
  const all = await as('finance', '/staff/payments'); await button(all, 'Record unknown money').waitFor(); assert.equal(await all.getByText('Your role is limited to some stores.').count(), 0)
})

test('goods sold by another store are taken back on a phone from the receipt number', async () => {
  const m = await as('manager', '/staff', 'MY'), sales = (await api(m, 'orders?state=done')).items, p = await as('cashier@warehouse', '/staff/returns', 'MY', 390); let o; for (const x of sales) if ((await api(p, 'bringback?number=' + x.number)).lines?.some(l => l.left)) { o = x; break } assert.ok(o)
  await button(p, 'Take goods back').click(); const d = dialog(p), number = d.getByLabel('Number on the receipt'); await number.fill(o.number.slice(0, -1)); await number.press('Enter'); await see(d, refusals['err.NO_RETURN'][2]); await number.fill(o.number); await number.press('Enter'); await see(d, 'makes the refund')
  const buy = (await d.innerText()); assert.ok(buy.includes(o.number)); assert.ok(!/RM/.test(buy), 'no price or payment is shown')
  await d.getByRole('radio', { name: /can come back/ }).first().check(); await d.locator('label:has(input[name=lot])').first().click(); await d.getByText('Sealed', { exact: true }).click(); await d.getByText('Changed mind', { exact: true }).click(); await button(d, 'Receive goods').click(); await see(d, 'Goods received into quarantine'); await see(d, 'makes the refund')
  assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
})
test('rupiah gets its points while it is typed, the caret stays put, and an unclear amount stays unclear', async () => {
  const p = await as('finance', '/staff/prices', 'ID', 390); await button(p, /^Change price/).first().click(); const box = dialog(p).getByLabel('Amount'), now = () => box.evaluate(e => [e.value, e.selectionStart])
  await box.fill(''); await box.pressSequentially('1500000'); assert.deepEqual(await now(), ['1.500.000', 9])
  for (const [key, want] of [['ArrowLeft', ['1.500.000', 8]], ['ArrowLeft', ['1.500.000', 7]], ['ArrowLeft', ['1.500.000', 6]], ['Backspace', ['1.500.000', 5]], ['Backspace', ['150.000', 3]], ['7', ['1.507.000', 5]], ['Home', ['1.507.000', 0]], ['ArrowRight', ['1.507.000', 1]], ['Delete', ['1.507.000', 2]], ['Delete', ['107.000', 1]]]) { await p.keyboard.press(key); assert.deepEqual(await now(), want, key) }
  await box.press('Control+a'); await box.press('Backspace'); await box.pressSequentially('12.50'); assert.equal((await now())[0], '12.50', 'a point typed by hand is kept'); await dialog(p).getByLabel('Reason').fill('Test'); await dialog(p).locator('button[type=submit]').click(); await dialog(p).getByRole('alert').first().waitFor(); assert.equal((await now())[0], '12.50', 'and it is not taken for 1.250')
  await box.fill(''); await box.pressSequentially('12.500'); await dialog(p).getByLabel('Reason').focus(); assert.equal((await now())[0], '12.500'); await p.context().close()
  const m = await as('finance', '/staff/prices', 'MY', 390); await button(m, /^Change price/).first().click(); const rm = dialog(m).getByLabel('Amount'); await rm.fill(''); await rm.pressSequentially('1250.5'); assert.equal(await rm.inputValue(), '1250.5'); await dialog(m).getByLabel('Reason').focus(); assert.equal(await rm.inputValue(), '1,250.50'); await m.context().close()
})
test('on a phone the start page of a manager keeps the waiting work in sight, and the other jobs open on a tap', async () => {
  const p = await as('manager', '/staff', 'ID', 390), links = p.getByRole('navigation', { name: 'Start' }), more = links.getByRole('button', { name: /more jobs$/ }); await more.waitFor(); const all = await links.locator('a').count(), seen = () => links.locator('a:visible').count(); assert.ok(all > 6); assert.equal(await seen(), 5)
  await more.click(); assert.equal(await seen(), all); assert.equal(await more.count(), 0); await p.waitForTimeout(100); assert.equal(await p.evaluate(() => document.activeElement === document.querySelectorAll('nav[aria-label=Start] a')[5]), true, 'the keyboard goes on at the first new job')
  await p.setViewportSize({ width: 1280, height: 800 }); await p.reload(); await links.locator('a').first().waitFor(); assert.equal(await seen(), all); assert.equal(await more.isVisible(), false);
  // The person who approves a count sees who counted.
  const k = await as('warehouse', '/staff'), lot = (await api(k, 'lots')).items.find(l => l.stock.some(s => s.bucket === 'available')), place = lot.stock.find(s => s.bucket === 'available').location; await k.evaluate(async input => { const r = await fetch('/api/v1/staff/do/count.submit', { method: 'POST', headers: { 'content-type': 'application/json', 'x-rona': '1', 'idempotency-key': crypto.randomUUID() }, body: JSON.stringify(input) }); if (!r.ok) throw Error(await r.text()) }, { location: place, lot: lot.id, counted: 0 });
  const m = await as('manager', '/staff/transfers?part=counts', 'ID', 390); await m.locator('main').getByText(/warehouse · /).first().waitFor();
})
test('one shop gets its stock for every product from one list, and the numbers typed into the seller centre are recorded together', async () => {
  const p = await as('channels', '/staff/channels?tab=stock', 'MY', 390), all = await api(p, 'channels'), shop = all.connections.find(x => x.route === 'shopee-my'), cat = (await api(p, 'catalogue')).items.find(x => x.code === 'S02'), at = '/staff/channels?shop=' + shop.id + '&tab='
  await post(p, 'staff/do/listing.save', { connection: shop.id, item: 'MANY-2', title: 'Second', sku: cat.id, volume_ul: cat.volume_ul })
  await p.goto(base + at + 'stock'); await button(p, 'Set many products').click(); const d = dialog(p), boxes = d.getByLabel(/^Quantity asked for:/); await boxes.first().waitFor(); assert.ok(await boxes.count() > 1)
  await boxes.first().fill('99999'); await d.getByText('More than can be offered').waitFor(); await fill(d, { 'At most for each product': '2' }); await button(d, 'Fill in all').click(); assert.equal(await d.getByText('More than can be offered').count(), 0)
  const n = (await boxes.evaluateAll(l => l.filter(x => x.value === '2').length)); assert.ok(n > 1); await fill(d, { Reason: 'First share' }); if (process.env.SHOTS) await p.screenshot({ path: process.env.SHOTS + '-share.png' })
  await d.getByRole('button', { name: /^Save \d+ products$/ }).click(); await see(p, /stock shares saved/)
  const asked = async () => (await api(p, 'channels')).outbox.filter(b => b.connection === shop.id && b.op === 'publishAllocation' && b.state === 'manual').length, open = await asked(); assert.ok(open > 1)
  await p.goto(base + at + 'exceptions'); await button(p, 'Record together').click(); const file = p.waitForEvent('download'); await button(d, 'Download the list').click(); assert.equal((await file).suggestedFilename(), 'rona-stock.csv')
  const ticks = d.getByRole('checkbox'); assert.equal(await ticks.count(), open); assert.equal(await d.getByRole('checkbox', { checked: true }).count(), 0, 'nothing is confirmed beforehand'); for (let i = 0; i < 2; i++) await ticks.nth(i).check({ force: true })
  await fill(d, { Evidence: 'Seller centre, 10:00' }); if (process.env.SHOTS) await p.screenshot({ path: process.env.SHOTS + '-typed.png' }); await button(d, 'Record 2 quantities').click(); await see(p, '2 quantities recorded'); await until(async () => assert.equal(await asked(), open - 2))
})
test('many orders are fetched in one walk, picked one after the other and packed together', async () => {
  const c = await as('channels', '/staff', 'MY'), all = await api(c, 'channels'), l = all.listings.find(x => x.state === 'mapped' && x.code === 'S02') ?? all.listings.find(x => x.state === 'mapped'), shop = all.connections.find(x => x.id === l.connection), names = ['WL-1', 'WL-2', 'WL-3']
  const file = await post(c, 'staff/do/import.stage', { connection: shop.id, csv: 'route,shop,order,line,listing,units,unit_amount,currency,variation,pickup_point,attribution,revision,status,deadline\n' + names.map(n => `${shop.route},${shop.shop},${n},1,${l.item},1,19900,MYR,${l.variation},,,1,new,`).join('\n') + '\n' }); while ((await post(c, 'staff/import-apply', { id: file.id })).remaining);
  const found = (await api(c, 'shoporders?connection=' + shop.id)).items, orders = names.map(n => found.find(x => x.ext_order === n)); assert.ok(orders.every(Boolean), JSON.stringify(await api(c, 'batch?id=' + file.id)))
  const w = await as('warehouse', '/staff/dispatch', 'MY', 375); await w.getByRole('link', { name: 'Walking list' }).click(); for (const o of orders) await w.getByRole('link', { name: o.number, exact: true }).first().waitFor(); assert.equal(await w.evaluate(() => document.documentElement.scrollWidth - innerWidth), 0)
  if (process.env.SHOTS) { await w.screenshot({ path: process.env.SHOTS + '-walk.png' }); await w.emulateMedia({ media: 'print' }); await w.screenshot({ path: process.env.SHOTS + '-paper.png' }); await w.emulateMedia({ media: 'screen' }) }
  const b = await as('buyer', '/staff', 'MY'), code = (await api(b, 'sku?id=' + l.sku)).aliases.find(a => a.kind === 'barcode').value, take = async id => { const d = dialog(w), h = (await api(w, 'order?id=' + id)).holds[0]; await scan(d, code); await d.getByLabel('Scan or type the lot number').waitFor(); await scan(d, h.lot_code); await button(d, 'Sealed, no leak. Goods are ready').click(); await see(w, 'Order picked') }
  await w.goto(base + `/staff/orders/${orders[0].id}?do=pick`); await take(orders[0].id); await w.getByRole('link', { name: 'Pack this order' }).waitFor(); if (process.env.SHOTS) await w.screenshot({ path: process.env.SHOTS + '-next.png' })
  // The next order of the same kind opens with its scan box ready.
  const next = w.getByRole('link', { name: /^Next: / }), to = (await next.getAttribute('href')).match(/orders\/([^?]+)/)[1]; assert.notEqual(to, orders[0].id); await next.click(); await w.waitForURL(u => u.pathname.endsWith(to)); await dialog(w).waitFor()
  for (const o of orders.slice(1)) { await w.goto(base + `/staff/orders/${o.id}?do=pick`); await take(o.id) }
  await w.goto(base + '/staff/dispatch'); await w.getByRole('button', { name: /^Pack marketplace orders \(/ }).click(); const d = dialog(w); for (const box of await d.getByRole('checkbox').all()) await box.setChecked(await box.evaluate((e, ns) => ns.some(n => e.closest('label').textContent.includes(n)), orders.map(o => o.number)))
  if (process.env.SHOTS) await w.screenshot({ path: process.env.SHOTS + '-pack.png' }); await button(d, 'Save 3 parcels').click(); await d.waitFor({ state: 'detached' }); for (const o of orders) assert.equal((await api(w, 'order?id=' + o.id)).parcels.length, 1)
})
