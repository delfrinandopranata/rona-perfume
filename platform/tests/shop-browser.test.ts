// The storefront as a customer uses it: a real browser, the built files, production headers and the real API.
import test, { after, before, describe } from 'node:test'
import assert from 'node:assert/strict'
import { mkdirSync, readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import type { Page } from 'playwright-core'
import { browserPath, site } from './site.ts'
import type { Site } from './site.ts'
import { sha } from '../server/core.ts'
import { iso } from './rig.ts'
import { copy } from '../web/src/shop/copy.ts'

const axe = readFileSync(createRequire(import.meta.url).resolve('axe-core/axe.min.js'), 'utf8'), shots = process.env.SHOTS
let x: Site; const skip = browserPath ? false : 'No Chromium on this machine'
before(async () => { if (!skip) x = await site(); if (shots) mkdirSync(shots, { recursive: true }) }); after(() => x?.close())
const say = (l: number) => (k: keyof typeof copy, v: Record<string, string | number> = {}) => copy[k][l]!.replace(/\{(\w+)\}/g, (_, n) => String(v[n] ?? ''))
async function visit(width: number, height = 900) {
  const ctx = await x.browser.newContext({ viewport: { width, height }, reducedMotion: 'reduce', deviceScaleFactor: 1 }), page = await ctx.newPage(), wrong: string[] = []; page.setDefaultTimeout(10000)
  page.on('console', m => { if (m.type() === 'error' && !/status of (4\d\d|502)|ERR_INTERNET|ERR_FAILED/.test(m.text())) wrong.push(m.text()) }); page.on('pageerror', e => wrong.push(String(e)))
  return { ctx, page, wrong }
}
async function sound(page: Page, name: string) {
  const over = await page.evaluate<number>('document.documentElement.scrollWidth - innerWidth'); assert(over <= 0, `${name}: ${over}px wider than the screen`)
  await page.evaluate(axe); const bad = await page.evaluate<string[]>("axe.run(document, { runOnly: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'] }).then(r => r.violations.map(v => v.id + ': ' + v.nodes.slice(0, 3).map(n => n.html.slice(0, 160)).join(' | ')))"); assert.deepEqual(bad, [], name)
  if (shots) await page.screenshot({ path: `${shots}/${name.replace(/\W+/g, '-')}.png`, fullPage: true })
}
const ready = (page: Page) => page.locator('main h1').first().waitFor()

// Runs first and alone, because it needs a country with no approved carrier yet.
test('delivery appears only with an approved carrier, needs an address and charges its fee', { skip }, async () => {
  const { ctx, page, wrong } = await visit(390), s = say(2), rig = x.rig; await page.goto(`${x.base}/id/en/scent/ember`); await ready(page); await page.locator('form button').first().click(); await page.goto(`${x.base}/id/en/checkout`); await page.getByText(s('no_delivery')).waitFor()
  rig.now = Date.now(); await rig.approve('ID', 'warehouse', 'safety', 'lane', 'example-road', { carrier: 'Example', service: 'Road', direction: 'outward', mode: 'road', from: 'Jakarta', to: 'Jakarta', max_ml: 100, max_units: 4, fee: 18000, classification: 'Fictional', contract: 'EXAMPLE', accepted: true, promise_days: 3, expires: iso(rig.now + 200 * 86400000) })
  await page.reload(); const way = page.getByRole('radio', { name: new RegExp(s('delivery')) }); await way.check(); await page.getByText(s('shipping'), { exact: true }).waitFor(); const place = page.locator('button[type=submit]'); await place.click(); await page.getByRole('alert').first().waitFor(); await sound(page, 'id-en-delivery@390')
  await page.getByLabel(s('address')).fill('Example street 1, Jakarta 10000'); await place.click(); await page.locator('[data-key]').waitFor(); const o = (await rig.db.one('SELECT * FROM orders WHERE lookup_hash=?', await sha((await page.locator('[data-key]').textContent())!.replaceAll('-', ''))))!
  assert.equal(o.fulfil, 'delivery'); assert.equal(o.fee, 18000); assert(!o.gift.includes('Example street'), 'the address is stored sealed'); assert.deepEqual(wrong, []); await ctx.close()
})

// Each part has its own browser session, so they can run side by side.
describe('storefront', { concurrency: 3 }, () => {
for (const [where, l] of [['id/id', 0], ['id/en', 2], ['my/ms', 1]] as const) test(`every page is readable and accessible: ${where}`, { skip }, async () => {
  const { ctx, page, wrong } = await visit(320, 700); const seen: string[] = []
  for (const w of [320, 768, 1440]) for (const p of ['', 'collection', 'scent/pagi', 'scent/trio', 'finder', 'compare', 'sets', 'bag', 'checkout', 'order', 'member', 'journal', 'journal/wear-first', 'gift', 'visit', 'scent/none']) {
    await page.setViewportSize({ width: w, height: 800 }); await page.goto(`${x.base}/${where}/${p}`); await ready(page); await sound(page, `${where}/${p || 'home'}@${w}`)
    if (w === 320) seen.push(`${await page.title()}`)
    assert.equal(await page.evaluate('document.documentElement.lang'), ['id', 'ms', 'en'][l]); assert.match((await page.locator('meta[name=robots]').getAttribute('content'))!, /noindex/)
  }
  assert.deepEqual(wrong, []); assert(new Set(seen).size >= 13, seen.join('; ')); await ctx.close()
})

for (const [m, code, l, width] of [['ID', 'id/id', 0, 390], ['MY', 'my/ms', 1, 1440], ['MY', 'my/en', 2, 390]] as const) test(`buy, collect, get the credit and join: ${code} at ${width}`, { skip }, async () => {
  const { ctx, page, wrong } = await visit(width), s = say(l), w = x.rig.w[m], at = (k: string) => `${code}-${k}@${width}`, button = (name: string) => page.getByRole('button', { name, exact: true })
  await page.goto(`${x.base}/${code}/sets`); await ready(page); await page.locator('main article button').first().click(); await page.getByRole('link', { name: s('view_bag'), exact: true }).click()
  await ready(page); await sound(page, at('bag')); await page.getByRole('link', { name: s('checkout'), exact: true }).click(); const place = page.locator('button[type=submit]'); await place.waitFor()
  await page.getByLabel(s('contact_by')).selectOption('email'); await page.getByLabel(s('email'), { exact: true }).fill('nope'); await place.click()
  assert(await page.getByRole('alert').first().evaluate(e => e === (e as any).ownerDocument.activeElement), 'the error summary takes focus'); await sound(page, at('checkout-error'))
  await page.getByLabel(s('email'), { exact: true }).fill('buyer@example.test'); await page.getByLabel(s('co_gift')).check(); await page.getByLabel(new RegExp('^' + s('message'))).fill('Salam'); await page.getByLabel(new RegExp('^' + s('recipient'))).fill('Example')
  // The order is taken but its answer is lost. Trying again must not place a second one.
  if (l === 0) { const placed = async () => (await x.rig.db.one('SELECT count(*) n FROM orders WHERE entity=?', w.entity))!.n, before = await placed(); await page.route('**/shop/order', async r => { await r.fetch(); await r.fulfill({ status: 502, body: '' }) }, { times: 1 }); await place.click(); await page.getByText(s('unknown')).waitFor(); await sound(page, at('checkout-unknown')); await place.click(); await page.locator('[data-key]').waitFor(); assert.equal(await placed(), before + 1) }
  else await place.click()
  await page.locator('[data-key]').waitFor(); await sound(page, at('order-unpaid')); const secret = (await page.locator('[data-key]').textContent())!.replaceAll('-', ''); assert.equal(secret.length, 40); assert(!page.url().includes(secret))
  const o = (await x.rig.db.one('SELECT * FROM orders WHERE lookup_hash=?', await sha(secret)))!; assert.equal(o.entity, w.entity); x.rig.now = Date.now(); await x.rig.pay(m, o.id, o.total); await x.rig.pick(m, o.id)
  await page.reload(); await page.getByRole('heading', { name: s('s_ready') }).waitFor(); await sound(page, at('order-ready')); const pickup = (await page.locator('main article code').first().textContent())!
  await page.goto(`${x.base}/${code}/gift`); await page.getByLabel(s('gf_code')).fill(pickup); await button(s('gf_open')).click(); await page.getByText('Salam').waitFor(); await sound(page, at('gift')); assert(!/Rp|RM\s?\d/.test((await page.locator('main').textContent())!))
  await x.rig.do(m, 'cashier', 'order.collect', { code: pickup }); await page.goto(`${x.base}/${code}/order`); const credit = page.locator('main li code'); await credit.waitFor(); await sound(page, at('order-done')); const c = (await credit.textContent())!
  // Membership: points, a note with its permission, then permission withdrawn.
  await page.goto(`${x.base}/${code}/member`); await button(s('notes_on')).click(); const pick = page.getByLabel(s('notes_add'), { exact: true }); await pick.selectOption('pagi'); await button(s('save')).first().click(); await page.getByLabel(s('note', { x: 'Pagi' })).fill('Bright'); await button(s('save')).first().click(); await page.getByText(s('saved')).first().waitFor()
  await page.getByLabel(s('question')).fill('Example question'); await button(s('send')).click(); await page.getByText(s('sent')).waitFor(); await sound(page, at('member')); assert(Number((await x.rig.db.one('SELECT sum(delta) n FROM points WHERE customer=?', o.customer))!.n) > 0)
  await page.getByLabel(s('pv_journal', { x: s('email') })).click(); await button(s('notes_on')).waitFor(); assert.equal((await x.rig.db.one("SELECT count(*) n FROM wear_note WHERE note<>'' AND customer=?", o.customer))!.n, 0)
  // The credit lowers the price of a bottle.
  await page.goto(`${x.base}/${code}/scent/pagi`); await page.locator('form button').first().click(); await page.goto(`${x.base}/${code}/checkout`); await page.getByLabel(new RegExp('^' + s('credit_code'))).fill(c.toLowerCase()); await button(s('apply')).click(); await page.locator('dt', { hasText: new RegExp(`^${s('credit')}$`) }).waitFor(); await sound(page, at('checkout-credit'))
  // Leaving the device clean.
  await page.goto(`${x.base}/${code}/order`); await button(s('forget')).click(); await page.getByRole('dialog').getByRole('button', { name: s('forget') }).click(); await page.getByText(s('forgot')).waitFor(); assert(!(await page.evaluate<string>('JSON.stringify([{ ...localStorage }, { ...sessionStorage }])')).includes(secret))
  assert.deepEqual(wrong, []); await ctx.close()
})

for (const [m, code, l, width] of [['ID', 'id/id', 0, 390], ['MY', 'my/ms', 1, 1440], ['MY', 'my/en', 2, 390]] as const) test(`own set, gift address and a review: ${code} at ${width}`, { skip }, async () => {
  const { ctx, page, wrong } = await visit(width), s = say(l), rig = x.rig, at = (k: string) => `${code}-${k}@${width}`, button = (name: string) => page.getByRole('button', { name, exact: true }), home = 'Example lane 9, Example town 10000'
  rig.now = Date.now(); const lane = await rig.approve(m, 'warehouse', 'safety', 'lane', 'gift-' + l, { carrier: 'Example gift ' + l, service: 'Road', direction: 'outward', mode: 'road', from: 'Store', to: 'Example town', max_ml: 100, max_units: 4, fee: 1800, classification: 'Fictional', contract: 'EXAMPLE', accepted: true, promise_days: 3, expires: iso(rig.now + 200 * 86400000) })
  await page.goto(`${x.base}/${code}/sets`); await ready(page); const own = page.locator('main section').filter({ has: page.getByRole('heading', { name: s('sets_own'), exact: true }) }), add = own.locator('ul button'); await add.nth(0).click(); await add.nth(1).click(); await add.nth(1).click(); await sound(page, at('own-set')); await button(s('sets_add3')).click()
  const set = new RegExp('^' + s('own_set', { x: '' }).trim()); await page.goto(`${x.base}/${code}/bag`); await ready(page); await page.getByRole('heading', { name: s('packed') }).waitFor(); await sound(page, at('own-set-bag'))
  await page.goto(`${x.base}/${code}/checkout`); await page.getByRole('radio', { name: new RegExp(s('delivery')) }).first().check(); await page.getByLabel(s('co_gift')).check(); await page.getByLabel(new RegExp('^' + s('message'))).fill('Salam'); await page.getByLabel(s('ask_address')).check(); await sound(page, at('gift-checkout')); await page.locator('button[type=submit]').click()
  await page.locator('[data-key]').waitFor(); const secret = (await page.locator('[data-key]').textContent())!.replaceAll('-', ''), o = (await rig.db.one('SELECT * FROM orders WHERE lookup_hash=?', await sha(secret)))!; assert.equal(JSON.parse(o.gift).sets[0].length, 3); await page.getByText(set).first().waitFor(); const gift = (await page.locator('main code', { hasText: '-R-' }).first().textContent())!
  // The recipient uses another device.
  const other = await visit(width), p = other.page; await p.goto(`${x.base}/${code}/gift`); await p.getByLabel(s('gf_code')).fill(gift.toLowerCase()); await p.getByRole('button', { name: s('gf_open'), exact: true }).click(); await p.getByText('Salam').waitFor(); await p.getByRole('button', { name: s('gf_send') }).click(); await p.getByText(s('e_ADDRESS')).waitFor(); await sound(p, at('gift-address'))
  assert(!/Rp|RM\s?\d/.test((await p.locator('main').textContent())!)); await p.locator('#gift-address').fill(home); await p.getByRole('button', { name: s('gf_send') }).click(); await p.getByText(s('gf_saved')).waitFor(); assert(!p.url().includes(gift)); assert.deepEqual(other.wrong, []); await other.ctx.close()
  await page.reload(); await page.getByText(s('gc_given')).waitFor(); assert(!(await page.locator('main').textContent())!.includes('Example lane'))
  // Received, then reviewed. Nothing shows until a person has read it.
  rig.now = Date.now(); await rig.pay(m, o.id, o.total); await rig.pick(m, o.id); const parcel = await rig.do(m, 'warehouse', 'parcel.pack', { documents: 'Example form', order: o.id, holds: (await rig.db.all('SELECT id FROM hold WHERE order_id=?', o.id)).map(h => h.id), lane }); for (const to of ['labelled', 'accepted', 'delivered']) await rig.do(m, 'warehouse', 'parcel.update', { id: parcel.id, to, tracking: 'TRACK-' + l, evidence: 'Example' })
  await page.reload(); const form = page.locator('[data-review]').first(); await form.waitFor(); const slug = (await form.getAttribute('data-review'))!, words = `Example words ${l}, bright then quiet.`; await form.getByRole('button', { name: s('rv_send') }).click(); await page.getByText(s('rv_need')).waitFor(); await form.getByLabel(s('rv_rate')).selectOption('4'); await form.getByLabel(s('rv_text')).fill(words); await form.getByRole('button', { name: s('rv_send') }).click(); await page.getByText(s('rv_review'), { exact: true }).waitFor(); await sound(page, at('review'))
  await page.goto(`${x.base}/${code}/scent/${slug}`); await ready(page); assert.equal(await page.getByText(words).count(), 0); const d = (await rig.db.one("SELECT id,rev FROM doc WHERE kind='review' AND data LIKE ?", `%${words}%`))!; await rig.do(m, 'marketing', 'doc.move', { id: d.id, rev: d.rev, to: 'approved', reason: 'Read' }); await page.reload(); await page.getByText(words).waitFor(); await sound(page, at('product-review'))
  assert.deepEqual(wrong, []); await ctx.close()
})
test('book, find and cancel a store visit in each language', { skip }, async () => {
  for (const [m, code, l, width] of [['ID', 'id/id', 0, 390], ['MY', 'my/ms', 1, 1440], ['MY', 'my/en', 2, 390]] as const) {
    const { ctx, page, wrong } = await visit(width), s = say(l), button = (name: string) => page.getByRole('button', { name, exact: true }); await page.goto(`${x.base}/${code}/visit`); await ready(page); await button(s('vi_book')).click(); await page.getByText(s('vi_need')).waitFor(); await sound(page, `${code}-visit-error@${width}`)
    await page.locator('main input[type=radio]').first().check(); await page.getByLabel(s('name'), { exact: true }).fill('Example'); await button(s('vi_book')).click(); await page.locator('[data-visit]').waitFor(); await page.getByText(s('vs_confirmed'), { exact: true }).waitFor(); await sound(page, `${code}-visit@${width}`)
    const key = (await page.locator('[data-visit]').textContent())!, b = (await x.rig.db.one('SELECT * FROM booking WHERE token_hash=?', await sha(key.replaceAll('-', ''))))!; assert.equal(b.entity, x.rig.w[m].entity); assert(!page.url().includes(key.slice(0, 4)))
    const other = await visit(width); await other.page.goto(`${x.base}/${code}/visit`); await other.page.locator('summary', { hasText: s('vi_find') }).click(); await other.page.getByLabel(s('vi_key')).fill(key); await other.page.locator('details button[type=submit]').click(); await other.page.locator('[data-visit]').waitFor(); await other.ctx.close()
    await button(s('vi_cancel')).click(); await page.getByRole('dialog').getByRole('button', { name: s('vi_cancel') }).click(); await page.getByText(s('vs_cancelled'), { exact: true }).waitFor(); assert.equal((await x.rig.db.one('SELECT state FROM booking WHERE id=?', b.id))!.state, 'cancelled'); assert.deepEqual(wrong, []); await ctx.close()
  }
})
test('bags stay with their country and the language never changes the price', { skip }, async () => {
  const { ctx, page } = await visit(1024); await page.goto(`${x.base}/id/en/scent/pagi`); await ready(page); await page.locator('form button').first().click(); const digits = async () => (await page.locator('form fieldset b').first().textContent())!.replace(/\D/g, ''), was = await digits()
  await page.getByLabel(copy.language[2]).selectOption('1'); await page.waitForURL('**/id/ms/scent/pagi'); assert.equal(await digits(), was); await page.getByLabel(copy.country[1]).selectOption('MY'); await page.waitForURL('**/my/ms/scent/pagi'); await ready(page); assert.notEqual(await digits(), was)
  await page.goto(`${x.base}/my/ms/bag`); await page.getByText(copy.bag_empty[1]).waitFor(); await page.getByText(copy.bag_other[1].replace('{x}', 'Indonesia')).waitFor(); await page.goto(`${x.base}/id/en/bag`); await page.getByRole('link', { name: 'Pagi' }).waitFor(); await ctx.close()
})
test('the finder, filters and dialogs work from the keyboard, and losing the network says so', { skip }, async () => {
  const { ctx, page, wrong } = await visit(1280); await page.goto(`${x.base}/id/en/collection`); await ready(page); await page.keyboard.press('Tab'); await page.keyboard.press('Enter'); assert.equal(await page.evaluate('document.activeElement.id'), 'main')
  await page.keyboard.press('Tab'); await page.keyboard.type('jasmin'); await page.waitForURL('**/collection?q=jasmin'); await page.locator('[data-scent=sela]').waitFor(); assert.equal(await page.locator('[data-scent]').count(), 1); await page.reload(); await page.locator('[data-scent=sela]').waitFor(); assert.equal(await page.locator('[data-scent]').count(), 1)
  await page.goto(`${x.base}/id/en/finder`); await ready(page); await page.locator('input[name=warmth]').first().focus(); await page.keyboard.press('ArrowDown'); await page.keyboard.press('ArrowDown'); await page.getByRole('heading', { name: copy.quiz_out[2] }).waitFor(); assert(!page.url().includes('?'), 'answers stay out of the address')
  await page.goto(`${x.base}/id/en/order`); await page.getByRole('button', { name: copy.forget[2] }).focus(); await page.keyboard.press('Enter'); await page.getByRole('dialog').waitFor(); await page.keyboard.press('Escape'); await page.getByRole('dialog').waitFor({ state: 'hidden' }); assert.equal(await page.evaluate('document.activeElement.textContent'), copy.forget[2])
  await ctx.setOffline(true); await page.getByLabel(copy.key[2]).fill('A'.repeat(40)); await page.getByRole('button', { name: copy.key_open[2] }).click(); await page.getByText(copy.e_OFFLINE[2]).waitFor(); assert.deepEqual(wrong, []); await ctx.close()
})
})
