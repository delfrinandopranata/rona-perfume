// A shopper who comes back on a phone: the size they chose, its price and stock in their country, and a way on when it can no longer be had. Whatever happens, one wish makes one order.
// Everything here is made up: a fresh local shop with example goods, on a database that is thrown away.
import test, { after, before, describe } from 'node:test'
import assert from 'node:assert/strict'
import { mkdirSync, readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import type { BrowserContext, Page } from 'playwright-core'
import { browserPath, site } from './site.ts'
import type { Site } from './site.ts'
import { copy } from '../web/src/shop/copy.ts'

const skip = browserPath ? false : 'No Chromium on this machine', shots = process.env.SHOTS, axe = readFileSync(createRequire(import.meta.url).resolve('axe-core/axe.min.js'), 'utf8')
const money = { ID: (n: number) => 'Rp ' + String(n).replace(/\B(?=(\d{3})+$)/g, '.'), MY: (n: number) => 'RM ' + (n / 100).toFixed(2) }, plain = (t: string | null) => (t ?? '').replace(/\s/g, ' ')
const size = { vial: copy.kind_vial.map(t => t.replace('{n}', '2')), bottle: copy.kind_bottle.map(t => t.replace('{n}', '30')) }

for (const [m, code, l] of [['ID', 'id/id', 0], ['MY', 'my/ms', 1], ['MY', 'my/en', 2]] as const) describe(`a returning shopper on a phone: ${code}`, { skip }, () => {
  // Each language gets a shop of its own, because these shoppers buy it empty.
  let x: Site; before(async () => { x = await site(); if (shots) mkdirSync(shots, { recursive: true }) }); after(() => x?.close())
  const s = (k: keyof typeof copy, v: Record<string, string | number> = {}) => copy[k][l]!.replace(/\{(\w+)\}/g, (_, n) => String(v[n] ?? '')), n = async (sql: string, ...p: unknown[]) => (await x.rig.db.one(sql, ...p))!.n as number
  const goods = async (slug: string, kind: string) => (await x.rig.db.one("SELECT k.id,p.amount FROM sku k JOIN scent c ON c.id=k.scent JOIN price p ON p.sku=k.id AND p.entity=k.entity AND p.state='approved' WHERE k.entity=? AND c.slug=? AND k.kind=?", x.rig.w[m].entity, slug, kind))! as { id: string; amount: number }
  const orders = () => n('SELECT count(*) n FROM orders WHERE entity=?', x.rig.w[m].entity), free = (sku: string) => n('SELECT COALESCE(sum(qty),0) n FROM free_stock WHERE sku=? AND location=?', sku, x.rig.w[m].store)
  /** Another customer orders until `left` remain. */
  const others = async (sku: string, left: number) => { x.rig.now = Date.now(); for (let k = await free(sku) - left; k > 0; k -= 9) await x.rig.web(m, [{ sku, qty: Math.min(9, k) }]); assert.equal(await free(sku), left) }
  /** The shop's list of products can be ten minutes behind. This lets that time pass for the list alone. With `all`, the list is made anew, as after a change of the stores. */
  const later = async (all = false) => { await x.rig.db.batch([x.rig.db.q(all ? 'DELETE FROM shop_page' : 'UPDATE shop_page SET at=at-600001')]) }
  const phone = () => x.browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, reducedMotion: 'reduce' })
  const show = async (c: BrowserContext, path: string): Promise<Page> => { for (const p of c.pages()) await p.close(); const p = await c.newPage(); p.setDefaultTimeout(10000); await p.goto(`${x.base}/${code}/${path}`); await p.locator('main h1').first().waitFor(); return p }
  const here = async (p: Page) => { const store = p.getByLabel(s('store')).first(); if (await store.count()) await store.selectOption(x.rig.w[m].store) }
  const place = (p: Page) => p.locator('button[type=submit]'), total = async (p: Page, sum: number) => { await p.getByRole('button', { name: s('place', { x: money[m](sum) }) }).waitFor() }
  /** Every state on the way is also checked for accessibility, for buttons too small for a finger and for a page wider than the phone. */
  const seen = async (p: Page, name: string) => {
    await p.evaluate(axe); assert.deepEqual(await p.evaluate("axe.run(document, { runOnly: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'] }).then(r => r.violations.map(v => v.id + ': ' + v.nodes[0].html))"), [], name)
    assert.deepEqual(await p.evaluate("[...document.querySelectorAll('main button')].filter(b => b.offsetHeight && b.offsetHeight < 44).map(b => b.textContent)"), [], name + ': a finger needs 44 px'); assert(await p.evaluate('document.documentElement.scrollWidth <= innerWidth'), name + ' is too wide')
    if (shots) await p.screenshot({ path: `${shots}/${code.replace('/', '-')}-${name}.png`, fullPage: true })
  }
  const button = (p: Page, name: string) => p.getByRole('button', { name, exact: true })
  const put = async (p: Page, kind: 'vial' | 'bottle') => { await p.getByRole('radio', { name: new RegExp(size[kind][l]!) }).check(); await p.locator('form').getByRole('button', { name: new RegExp('^' + s('add')) }).click() }

  test('sample and full size each show their own price and stock, and the bag is right on the next visit', async () => {
    const c = await phone(); let p = await show(c, 'scent/sela'); await here(p)
    for (const kind of ['vial', 'bottle'] as const) {
      const g = await goods('sela', kind); await p.getByRole('radio', { name: new RegExp(size[kind][l]!) }).check(); assert.equal(plain(await p.locator('[data-price]').textContent()), money[m](g.amount)); await p.locator('form').getByText(s('stock_ready', { x: await name() })).waitFor()
    }
    const vial = await goods('sela', 'vial'), bottle = await goods('sela', 'bottle'); await put(p, 'vial'); await others(vial.id, 2)
    await later(); p = await show(c, 'bag'); const row = () => p.locator('main li').filter({ hasText: size.vial[l]! }); await row().getByText(s('stock_low', { x: await name() })).waitFor(); assert(plain(await row().textContent()).includes(money[m](vial.amount))); await seen(p, 'bag-low')
    // While they were away the last samples went. The bag says so, and one press changes to the full size.
    await others(vial.id, 0); await later(); p = await show(c, 'bag'); await row().getByText(s('stock_none', { x: await name() })).waitFor(); assert(await button(p, s('checkout')).isDisabled()); await seen(p, 'bag-none')
    await p.getByRole('button', { name: s('swap', { x: size.bottle[l]!, y: '' }).replace(/, *$/, '') }).click(); const full = p.locator('main li').filter({ hasText: size.bottle[l]! }); await full.getByText(s('stock_ready', { x: await name() })).waitFor(); assert(plain(await full.textContent()).includes(money[m](bottle.amount)))
    p = await show(c, 'checkout'); await total(p, bottle.amount); await c.close()
  })
  const name = async () => (await x.rig.db.one('SELECT name FROM location WHERE id=?', x.rig.w[m].store))!.name as string

  test('a size that sells out at the last moment is named, nothing is ordered, and the other size makes one order', async () => {
    const c = await phone(), vial = await goods('pagi', 'vial'), bottle = await goods('pagi', 'bottle'); let p = await show(c, 'scent/pagi'); await here(p); await put(p, 'bottle'); p = await show(c, 'checkout'); await total(p, bottle.amount)
    await others(bottle.id, 0); const before = await orders(); await place(p).click()
    await p.getByRole('alert').getByText(s('out_t', { x: `Pagi, ${size.bottle[l]}`, y: await name() })).waitFor(); assert.equal(await orders(), before, 'nothing was ordered'); await seen(p, 'sold-out')
    // The bag knows it too, instead of still offering what is gone.
    await p.getByRole('link', { name: s('co_edit') }).click(); await p.locator('main li').getByText(s('stock_none', { x: await name() })).waitFor(); await p.goBack()
    await p.getByRole('button', { name: s('swap', { x: size.vial[l]!, y: '' }).replace(/, *$/, '') }).click(); await total(p, vial.amount); assert.equal(await orders(), before, 'changing the size orders nothing'); assert.equal(await p.evaluate('document.activeElement.id'), 'sum')
    await place(p).click(); await p.locator('[data-key]').waitFor(); assert.equal(await orders(), before + 1)
    const o = (await x.rig.db.one("SELECT o.total,l.sku,l.qty,(SELECT count(*) FROM order_line WHERE order_id=o.id) lines FROM orders o JOIN order_line l ON l.order_id=o.id WHERE o.entity=? ORDER BY o.at DESC LIMIT 1", x.rig.w[m].entity))!; assert.deepEqual([o.total, o.sku, o.qty, o.lines], [vial.amount, vial.id, 1, 1]); await c.close()
  })

  test('a store that closes is replaced by an open one, at checkout and on the next visit, and the shop says so', async () => {
    const c = await phone(), g = await goods('sela', 'bottle'), was = x.rig.w[m].store, keep = await name(); x.rig.now = Date.now()
    const open = async (label: string) => (await x.rig.do(m, 'owner', 'location.save', { name: label, kind: 'store', tz: m === 'ID' ? 'Asia/Jakarta' : 'Asia/Kuala_Lumpur' })).id as string, shut = (id: string) => x.rig.do(m, 'owner', 'location.close', { id, reason: 'The lease ends' })
    // The shopper's phone still lists the store, because it was open when the page was loaded.
    const first = await open('Closing one'); await later(true); let p = await show(c, 'scent/sela'); await here(p); await put(p, 'bottle'); await p.goto(`${x.base}/${code}/checkout`); await total(p, g.amount); await shut(first); await later(true)
    await p.getByLabel(s('store')).first().selectOption(first); await p.getByText(s('store_shut', { x: keep })).waitFor(); await total(p, g.amount); await p.getByText(s('pickup') + ', ' + keep).waitFor(); await seen(p, 'store-closed')
    const second = await open('Closing two'); await later(true); p = await show(c, 'bag'); await p.getByLabel(s('store')).first().selectOption(second); await shut(second); await later(true)
    p = await show(c, 'bag'); await p.getByText(s('store_shut', { x: keep })).waitFor(); assert.equal(await p.evaluate("JSON.parse(localStorage.getItem('rona.store.v1'))." + m), was); await c.close()
  })

  test('after a reload without an answer no second order can be sent, and the first one is found', async () => {
    const c = await phone(), g = await goods('bara', 'vial'); let p = await show(c, 'scent/bara'); await here(p); await put(p, 'vial'); await p.goto(`${x.base}/${code}/checkout`); await total(p, g.amount); const before = await orders()
    // The order is taken, its answer is lost, and then the shop cannot be asked either.
    await p.route('**/shop/order', async r => { await r.fetch(); await r.abort() }); await p.route('**/shop/lookup', r => r.abort()); await place(p).click(); await p.getByText(s('unknown')).waitFor(); assert.equal(await orders(), before + 1)
    await p.reload(); await p.getByText(s('sent_lost')).waitFor(); assert(await place(p).isDisabled(), 'a second order cannot be sent'); await seen(p, 'no-answer')
    // The notice at the top offers the same when the list of goods was answered first. The one about the order stands below it.
    await p.unroute('**/shop/lookup'); await button(p, s('retry')).last().click(); await p.locator('[data-key]').waitFor(); assert.equal(await orders(), before + 1); assert.equal(await p.evaluate("localStorage.getItem('rona.bag.v1')"), null); await c.close()
  })

  test('an order that reaches the shop only after the reload is waited for', async () => {
    const c = await phone(), g = await goods('bara', 'vial'), p = await show(c, 'scent/bara'); await here(p); await put(p, 'vial'); await p.goto(`${x.base}/${code}/checkout`); await total(p, g.amount); const before = await orders()
    let late: Promise<unknown> = Promise.resolve(); await p.route('**/shop/order', r => { const q = r.request(), body = q.postData()!, headers = q.headers(); late = new Promise(ok => setTimeout(ok, 4000)).then(() => fetch(q.url(), { method: 'POST', headers: { 'content-type': 'application/json', 'x-rona': '1', origin: headers.origin ?? x.base }, body })) })
    await place(p).click(); await p.getByText(s('placing')).waitFor(); await p.reload(); await p.getByText(s('sent_ask')).waitFor(); assert(await place(p).isDisabled()); await late; await p.locator('[data-key]').waitFor(); assert.equal(await orders(), before + 1); await c.close()
  })

  test('an order that never reached the shop frees the button, and the next press makes one order', async () => {
    const c = await phone(), g = await goods('bara', 'vial'), p = await show(c, 'scent/bara'); await here(p); await put(p, 'vial'); await p.goto(`${x.base}/${code}/checkout`); await total(p, g.amount); const before = await orders()
    await p.route('**/shop/order', r => r.abort(), { times: 1 }); await place(p).click(); await p.getByText(s('unknown')).waitFor(); await p.reload(); await p.getByText(s('sent_ask')).waitFor(); await p.getByText(s('sent_ask')).waitFor({ state: 'hidden', timeout: 25000 }); await total(p, g.amount); assert.equal(await orders(), before)
    await place(p).click(); await p.locator('[data-key]').waitFor(); assert.equal(await orders(), before + 1); await c.close()
  })
})
