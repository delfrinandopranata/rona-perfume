// The checkout page offers carriers before the first price. The bag decides which ones, and nothing is ordered on the price of another choice.
import test, { after, before } from 'node:test'
import assert from 'node:assert/strict'
import { site, sound } from '../lib/screens.ts'
import type { Site } from '../lib/screens.ts'

let x: Site
before(async () => { x = await site(5383) }); after(() => x?.close())
const card = (id: string, more = {}) => ({ id, carrier: 'Carrier ' + id, service: 'Road', fee: 1000, days: 2, max_ml: 200, max_units: 9, ...more }), pause = (ms: number) => new Promise(r => setTimeout(r, ms))
async function until(what: string, f: () => Promise<boolean>) { for (let i = 0; i < 80; i++) { if (await f()) return; await pause(100) } assert.fail(what) }
/** A bag with one bottle, and a product list that names these carriers. The seeded server has none, so it refuses each of them. */
async function bag(m: string, lanes: unknown[]) {
  const p = await x.page({ viewport: { width: 390, height: 844 } }), orders: string[] = []; p.on('request', (r: any) => { if (r.method() === 'POST' && r.url().endsWith('/shop/order')) orders.push(r.postData()) })
  await p.route('**/shop/catalogue*', async (r: any) => { const a = await r.fetch(); await r.fulfill({ response: a, json: { ...await a.json(), lanes } }) })
  await p.goto(`${x.base}/${m}/en/scent/pagi`); await p.locator('main h1').first().waitFor(); const stores = p.locator('main select').first(), add = p.getByRole('button', { name: 'Add to bag' }).first(); for (const o of await stores.locator('option').allInnerTexts()) { await stores.selectOption({ label: o }); if (await add.isEnabled()) break } await add.click(); return { p, orders }
}
/** The page takes the order button away while there is no price. */
const place = (p: any) => p.locator('main form button[type=submit]').last(), usable = async (p: any) => await place(p).count() > 0 && await place(p).isEnabled()

for (const m of ['id', 'my']) {
  test(`[R061.1] before the first price only carriers that may take the bag are offered: ${m}`, async () => {
    const { p, orders } = await bag(m, [card('A'), card('B', { max_ml: 5 }), card('C', { max_units: 0 })]); let go = () => {}; const held = new Promise<void>(r => { go = r }); await p.route('**/shop/quote', async (r: any) => { await held; await r.continue() })
    await p.goto(`${x.base}/${m}/en/checkout`); await p.locator('main form').waitFor(); await pause(500); const t = await p.locator('main form').innerText(); assert.match(t, /Carrier A/); assert.doesNotMatch(t, /Carrier [BC]/)
    // Chosen from the old list, then refused by the server: the page says so and sends no order.
    await p.getByRole('radio', { name: /Carrier A/ }).check(); if (await usable(p)) await place(p).click(); go(); await p.getByRole('alert').first().waitFor(); const said = await p.locator('main').innerText(); assert.match(said, /deliver|carrier|send/i); assert.deepEqual(await sound(p, 'refused carrier'), [])
    const home = p.locator('main form textarea, main form input[autocomplete*=address]').first(); if (await home.count()) await home.fill('Example lane 9, Example town'); if (await usable(p)) await place(p).click(); await pause(1000); assert.deepEqual(orders, [], 'an order was sent for a carrier that may not take the bag')
    // Pickup is still open to the buyer.
    await p.getByRole('radio', { name: /pick ?up|collect/i }).first().check(); await until('the price never came back', async () => await usable(p)); await place(p).click(); await p.waitForURL(/\/order/); assert.equal(orders.length, 1)
  })
  test(`[R049.2 R061.1] an order is never sent on the price of the earlier choice: ${m}`, async () => {
    const { p, orders } = await bag(m, [card('A')]); let slow = false, go = () => {}; const held = new Promise<void>(r => { go = r })
    await p.route('**/shop/quote', async (r: any) => { if (slow) await held; const a = await r.fetch(), j = await a.json(); if (j.options) j.options.lanes = [card('A')]; await r.fulfill({ response: a, json: j }) })
    await p.goto(`${x.base}/${m}/en/checkout`); await until('no first price', async () => await usable(p)); slow = true; await p.getByRole('radio', { name: /Carrier A/ }).check(); const home = p.locator('main form textarea, main form input[autocomplete*=address]').first(); await home.fill('Example lane 9, Example town')
    if (await usable(p)) await place(p).click(); await home.press('Enter').catch(() => {}); await pause(800); assert.deepEqual(orders, [], 'delivery was chosen, and an order with the pickup price went out'); go(); await p.getByRole('alert').first().waitFor(); await pause(500); assert.deepEqual(orders, [])
  })
}
