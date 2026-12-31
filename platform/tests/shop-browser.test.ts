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
/** What is lower or narrower than a finger, 44 by 44. A link inside a sentence may be as high as its line. */
const small = (page: Page) => page.evaluate(() => [...(globalThis as any).document.querySelectorAll('header a, header select, main a[href], main button, main select, main input, main textarea, main summary, dialog button')].filter((e: any) => e.checkVisibility()).flatMap((e: any) => { const r = (e.closest('label') ?? e).getBoundingClientRect(); return r.width > 2 && (r.width < 43.9 || r.height < 43.9) && !(e.tagName === 'A' && ['P', 'LI'].includes(e.parentElement.tagName)) ? [`small: ${e.getAttribute('aria-label') || e.textContent || e.type} ${Math.round(r.width)}x${Math.round(r.height)}`] : [] }))
async function sound(page: Page, name: string) {
  const over = await page.evaluate<number>('document.documentElement.scrollWidth - innerWidth'); assert(over <= 0, `${name}: ${over}px wider than the screen`)
  assert.deepEqual(await small(page), [], name)
  await page.evaluate(axe); const bad = await page.evaluate<string[]>("axe.run(document, { runOnly: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'] }).then(r => r.violations.map(v => v.id + ': ' + v.nodes.slice(0, 3).map(n => n.html.slice(0, 160) + (n.any[0]?.data?.contrastRatio ? ` ${n.any[0].data.fgColor} on ${n.any[0].data.bgColor}` : '')).join(' | ')))"); assert.deepEqual(bad, [], name)
  if (shots) await page.screenshot({ path: `${shots}/${name.replace(/\W+/g, '-')}.png`, fullPage: true })
}
/** Waits for a condition in the page. Playwright's own way uses eval, which the site's script policy forbids. */
const until = async (page: Page, what: string) => { for (let i = 0; i < 150; i++) { if (await page.evaluate(what)) return; await page.waitForTimeout(100) } throw new Error('never: ' + what) }
const ready = (page: Page) => page.locator('main h1').first().waitFor()

// Runs first and alone, because it needs a country with no approved carrier yet.
test('delivery appears only with an approved carrier, needs an address and charges its fee', { skip }, async () => {
  const { ctx, page, wrong } = await visit(390), s = say(2), rig = x.rig; await page.goto(`${x.base}/id/en/scent/ember`); await ready(page); await page.locator('form button').first().click(); await page.goto(`${x.base}/id/en/checkout`); await page.getByText(s('no_delivery')).waitFor()
  rig.now = Date.now(); await rig.approve('ID', 'warehouse', 'safety', 'lane', 'example-road', { carrier: 'Example', service: 'Road', direction: 'outward', mode: 'road', from: 'Jakarta', to: 'Jakarta', max_ml: 100, max_units: 4, fee: 18000, classification: 'Fictional', contract: 'EXAMPLE', accepted: true, promise_days: 3, expires: iso(rig.now + 200 * 86400000) })
  // The option stands before the first price and nothing moves when the price comes, without one more request.
  const lists: string[] = []; page.on('request', q => { if (/\/api\/v1\/shop\//.test(q.url()) && !q.serviceWorker()) lists.push(new URL(q.url()).pathname.split('/').pop()!) }); let priced = false
  await page.addInitScript("window.moved = 0; new PerformanceObserver(l => l.getEntries().forEach(e => { if (!e.hadRecentInput) moved += e.value })).observe({ type: 'layout-shift', buffered: true })")
  await page.route('**/shop/quote', async q => { await new Promise(f => setTimeout(f, 700)); priced = true; await q.continue() }, { times: 1 }); await rig.db.batch([rig.db.q('DELETE FROM shop_page')])
  await page.reload(); const way = page.getByRole('radio', { name: new RegExp(s('delivery')) }); await way.waitFor(); assert.equal(priced, false, 'delivery stands before the price'); assert(await way.isEnabled()); const top = () => page.getByLabel(s('contact_by')).evaluate((e: any) => e.getBoundingClientRect().top + e.ownerDocument.defaultView.scrollY), was = await top()
  await page.getByRole('button', { name: s('see_sum') }).waitFor(); assert.equal(await top(), was); assert(await page.evaluate<number>('moved') < .02); assert.deepEqual([...new Set(lists)].sort(), ['catalogue', 'quote']); await way.check(); await page.getByText(s('shipping'), { exact: true }).waitFor(); await page.getByRole('link', { name: s('co_edit') }).click(); await page.waitForURL('**/bag'); await page.goBack(); await page.locator('dt', { hasText: s('shipping') }).waitFor(); assert(await way.isChecked(), 'delivery stays chosen after a look at the bag'); const place = page.locator('button[type=submit]'); await place.click(); await page.getByRole('alert').first().waitFor(); await sound(page, 'id-en-delivery@390')
  await page.getByLabel(s('address')).fill('Example street 1, Jakarta 10000'); await place.click(); await page.locator('[data-key]').waitFor(); const o = (await rig.db.one('SELECT * FROM orders WHERE lookup_hash=?', await sha((await page.locator('[data-key]').textContent())!.replaceAll('-', ''))))!
  assert.equal(o.fulfil, 'delivery'); assert.equal(o.fee, 18000); assert(!o.gift.includes('Example street'), 'the address is stored sealed')
  // A typing mistake is put right with the order key, in every language, and the page never shows an address.
  for (const [code, l] of [['id/en', 2], ['id/id', 0], ['my/ms', 1]] as const) {
    const w = say(l), before = (await rig.db.one('SELECT gift FROM orders WHERE id=?', o.id))!.gift; await page.goto(`${x.base}/${code}/order`); await ready(page); const fold = page.locator('summary', { hasText: w('gf_change') }), form = page.locator('[data-address]'), save = form.getByRole('button', { name: w('gf_send') }); await fold.waitFor(); assert(!await form.isVisible()); await fold.click(); await save.click(); await page.getByText(w('e_ADDRESS')).waitFor(); assert.equal(await page.evaluate("document.activeElement.tagName"), 'TEXTAREA')
    await form.locator('textarea').fill('Sample road 21, Jakarta 10110'); await sound(page, code.replace('/', '-') + '-readdress@390'); await save.click(); await page.getByText(w('gf_saved')).waitFor(); assert.equal(await form.locator('textarea').inputValue(), ''); const after = (await rig.db.one('SELECT gift FROM orders WHERE id=?', o.id))!.gift; assert.notEqual(after, before); assert(!after.includes('Sample road')); assert(!(await page.locator('main').textContent())!.includes('Sample road'))
  }
  assert.deepEqual(wrong, []); await ctx.close()
})

// Alone, because the missing file is missing for every visitor of this test site.
test('R013 a page that opens before its own files are there tries again by itself', { skip }, async () => {
  // The page can open again while it is being read.
  const seen = async (page: Page, what: string) => { for (let i = 0; i < 150; i++) { if (await page.evaluate(what).catch(() => false)) return; await page.waitForTimeout(50) } throw new Error('never: ' + what) }
  const html = await (await fetch(`${x.base}/id/en/scent/pagi`)).text(), entry = /<script type="module"[^>]* src="([^"]+)"/.exec(html)![1]!, sheet = /<link rel="stylesheet"[^>]* href="([^"]+)"/.exec(html)![1]!, code = [...html.matchAll(/rel="modulepreload"[^>]* href="([^"]+)"/g)].map(m => m[1]!).find(f => /shell/.test(f))!; assert(code, 'the shop has its own file')
  for (const [file, at] of [[entry, '/id/en/scent/pagi'], [code, '/my/ms/collection'], [sheet, '/id/id']] as const) {
    const { ctx, page } = await visit(390); x.late.set(file, 0)
    try { await page.goto(x.base + at); await seen(page, "sessionStorage.getItem('rona.again') === '1'"); assert(x.late.get(file)! > 0) } finally { x.late.delete(file) }
    await ready(page); await seen(page, "!sessionStorage.getItem('rona.again')"); assert(await page.evaluate("[...document.querySelectorAll('link[rel=stylesheet]')].every(l => l.sheet.cssRules.length)")); await ctx.close()
  }
  // Files that never come end the tries, so no page opens again for ever.
  for (const file of [entry, sheet]) {
    const { ctx, page } = await visit(390); x.late.set(file, 0); let opened = 0; page.on('framenavigated', () => opened++)
    try {
      await page.goto(`${x.base}/id/en`); await seen(page, "sessionStorage.getItem('rona.again') === '2'"); assert.equal(opened, 2, 'it counts on'); await page.evaluate("sessionStorage.setItem('rona.again', '5')"); for (let i = 0; i < 150 && opened < 3; i++) await page.waitForTimeout(100); assert.equal(opened, 3)
      await seen(page, "document.readyState === 'complete' && sessionStorage.getItem('rona.again') === '5'"); await page.waitForTimeout(2500); assert.equal(opened, 3, 'the last try')
    } finally { x.late.delete(file); await ctx.close() }
  }
})

// Alone, because the refusal holds for every visitor of this test site.
test('R014 a returning visitor sees the shop\'s own message when the host refuses', { skip }, async () => {
  const { ctx, page } = await visit(390), s = say(2); await page.goto(`${x.base}/id/en/scent/pagi`); await ready(page); await until(page, '!!navigator.serviceWorker.controller')
  try {
    for (const status of [429, 503]) { x.refuse.status = status; await page.goto(`${x.base}/id/en/collection`); await page.getByRole('button', { name: s('retry') }).first().waitFor(); assert.equal(await page.getByText('Error 1027').count(), 0); await sound(page, `id-en-refused-${status}@390`) }
    x.refuse.status = 0; await page.getByRole('button', { name: s('retry') }).first().click(); await page.locator('[data-scent]').first().waitFor()
    assert.equal((await page.goto(`${x.base}/id/en/scent/none`))!.status(), 404, 'a missing page keeps its own answer'); await page.getByText(s('missing_t')).first().waitFor()
  } finally { x.refuse.status = 0; await ctx.close() }
})

for (const [where, l, width] of [['id/id', 0, 390], ['my/ms', 1, 390], ['id/en', 2, 1440]] as const) test(`R011 a browser that blocks saved data can still order: ${where}`, { skip }, async () => {
  const { ctx, page, wrong } = await visit(width), s = say(l), [c, lang] = where.split('/')
  await page.addInitScript("for (const n of ['localStorage', 'sessionStorage']) Object.defineProperty(window, n, { configurable: true, get() { throw new DOMException('Access is denied for this document.', 'SecurityError') } })")
  await page.goto(`${x.base}/${c}/${lang}/scent/pagi`); await ready(page); await page.locator('form button').first().click(); await page.locator('[data-said] a').click(); await page.waitForURL('**/bag')
  await page.locator('main a[href$="/checkout"]').first().click(); await page.waitForURL('**/checkout'); const place = page.locator('main form button[type=submit]').last(); await place.filter({ hasNotText: s('see_sum') }).waitFor()
  assert.equal(await page.getByRole('checkbox', { name: new RegExp(s('keep_o').slice(0, 20)) }).count(), 0, 'no promise that it cannot keep')
  await place.click(); await page.locator('[data-key]').waitFor(); await page.getByText(s('keep_no')).waitFor(); assert.equal(await page.getByRole('button', { name: s('key_keep') }).count(), 0)
  await sound(page, `${c}-${lang}-order-unsaved@${width}`)
  await page.route('**/shop/catalogue*', async q => { const r = await q.fetch(), j: any = await r.json(); for (const i of j.items) for (const y of i.stock) y.level = 'none'; await q.fulfill({ response: r, json: j }) })
  await page.goto(`${x.base}/${c}/${lang}/scent/pagi`); await ready(page); assert.equal(await page.locator('input[name=format]').count() > 0, true); assert.equal(await page.getByRole('button', { name: s('wait_add'), exact: true }).count(), 0, 'no reminder where nothing is kept'); assert.deepEqual(wrong, []); await ctx.close()
})

// Each part has its own browser session, so they can run side by side.
describe('storefront', { concurrency: 3 }, () => {
for (const [where, l] of [['id/id', 0], ['id/en', 2], ['my/ms', 1]] as const) test(`every page is readable and accessible: ${where}`, { skip }, async () => {
  const { ctx, page, wrong } = await visit(320, 700); const seen: string[] = []
  for (const w of [320, 768, 1440]) for (const p of ['', 'collection', 'scent/pagi', 'scent/trio', 'finder', 'compare', 'sets', 'bag', 'checkout', 'order', 'member', 'journal', 'journal/wear-first', 'gift', 'visit', 'help', 'scent/none']) {
    await page.setViewportSize({ width: w, height: 800 }); await page.goto(`${x.base}/${where}/${p}`); await ready(page); await sound(page, `${where}/${p || 'home'}@${w}`)
    if (w === 320) seen.push(`${await page.title()}`)
    assert.equal(await page.evaluate('document.documentElement.lang'), ['id', 'ms', 'en'][l]); assert.match((await page.locator('meta[name=robots]').getAttribute('content'))!, /noindex/)
  }
  assert.deepEqual(wrong, []); assert(new Set(seen).size >= 13, seen.join('; ')); await ctx.close()
})

test('with reduced motion the menu changes colour together with its ground', { skip }, async () => {
  const { ctx, page, wrong } = await visit(1440, 800); await page.addInitScript("window.pairs = new Set(); const look = () => { const a = document.querySelector('header nav a:last-child'); if (a) pairs.add(getComputedStyle(a.closest('[class*=bg-]')).backgroundColor + ' ' + getComputedStyle(a).color); requestAnimationFrame(look) }; look()")
  for (const p of ['finder', 'sets', 'scent/trio']) { await page.goto(`${x.base}/my/ms/${p}`); await ready(page); await page.waitForTimeout(200); const pairs = await page.evaluate<string[]>('[...pairs]'); assert(pairs.includes('rgb(88, 25, 35) rgb(251, 247, 240)'), pairs.join()); assert(!pairs.includes('rgb(88, 25, 35) rgb(48, 38, 33)'), `${p}: dark words on the dark ground`) }
  assert.deepEqual(wrong, []); await ctx.close()
})
test('R048 a product is shared by its clean address, and the page keeps the name the server gave it', { skip }, async () => {
  const { ctx, page, wrong } = await visit(390), s = say(2); await page.addInitScript("window.sent = []; Object.defineProperty(navigator, 'share', { configurable: true, value: async x => { sent.push(x) } })")
  await page.goto(`${x.base}/id/en/scent/pagi?from=someone`); await ready(page); const go = page.getByRole('button', { name: s('share'), exact: true }); await go.click(); await until(page, 'sent.length === 1')
  assert.deepEqual(await page.evaluate('sent[0]'), { title: 'Pagi, Rona', url: `${x.base}/id/en/scent/pagi` }); assert.equal(await page.title(), 'Pagi | Rona'); assert.equal(await page.locator('link[rel=canonical]').count(), 0, 'an address with a question is not the one to list')
  await page.evaluate("Object.defineProperty(navigator, 'share', { configurable: true, value: undefined }); Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: async t => { sent.push(t) } } })"); await go.click(); await page.getByText(s('share_done')).waitFor(); assert.equal(await page.evaluate('sent[1]'), `${x.base}/id/en/scent/pagi`)
  await page.evaluate("Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: async () => { throw new Error('no') } } })"); await go.click(); await page.getByText(s('share_fail')).waitFor()
  // Every address ends with one title, one summary, one canonical link and three languages, however the visitor got there.
  for (const [to, name] of [['journal/wear-first', 'Wear it before you choose | Rona'], ['scent/none', s('missing_t') + ' | Rona'], ['journal/none', s('missing_t') + ' | Rona'], ['collection', s('col_t') + ' | Rona']] as const) {
    await page.goto(`${x.base}/id/en/${to}`); await ready(page); await until(page, `document.title === ${JSON.stringify(name)}`); assert.deepEqual(await page.evaluate("['title', 'meta[name=description]', 'meta[name=robots]'].map(q => document.head.querySelectorAll(q).length)"), [1, 1, 1], to); assert.equal(await page.locator('link[rel=alternate]').count(), 3, to)
  }
  await page.goto(`${x.base}/id/en/journal`); await ready(page); await page.locator('main article a').first().click(); await until(page, "document.title.startsWith('Wear it')"); await page.goBack(); await until(page, `document.title === ${JSON.stringify(s('jr_t') + ' | Rona')}`)
  assert.deepEqual(wrong, []); await ctx.close()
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
  await page.locator('[data-key]').waitFor(); await sound(page, at('order-unpaid')); assert.deepEqual(await page.locator('main ol h3').allTextContents(), [s('pay_1'), s('pay_2'), s('pay_3')]); assert.equal(await page.getByRole('button', { name: `${s('copy')}: ${s('number_is')}`, exact: true }).count(), 1); const secret = (await page.locator('[data-key]').textContent())!.replaceAll('-', ''); assert.equal(secret.length, 40); assert(!page.url().includes(secret))
  const o = (await x.rig.db.one('SELECT * FROM orders WHERE lookup_hash=?', await sha(secret)))!; assert.equal(o.entity, w.entity); x.rig.now = Date.now(); await x.rig.pay(m, o.id, o.total); await x.rig.pick(m, o.id)
  await page.reload(); await page.getByRole('heading', { name: s('s_ready') }).waitFor(); assert.equal(await page.getByText(s('l_open'), { exact: true }).count(), 0, 'a line says the same as the order'); await sound(page, at('order-ready')); const pickup = (await page.locator('main article code').first().textContent())!
  await page.goto(`${x.base}/${code}/gift`); await page.getByLabel(s('gf_code')).fill(pickup); await button(s('gf_open')).click(); await page.getByText('Salam').waitFor(); await sound(page, at('gift')); assert(!/Rp|RM\s?\d/.test((await page.locator('main').textContent())!))
  await x.rig.do(m, 'cashier', 'order.collect', { code: pickup }); await page.goto(`${x.base}/${code}/order`); const credit = page.locator('main li code'); await credit.waitFor(); await sound(page, at('order-done')); const c = (await credit.textContent())!
  const [ics] = await Promise.all([page.waitForEvent('download'), button(s('cr_cal')).first().click()]), cal = readFileSync(await ics.path(), 'utf8'); assert.equal(ics.suggestedFilename(), 'rona-credit.ics'); assert.match(cal, /DTSTART;VALUE=DATE:\d{8}\r\n/); assert(!cal.includes(c), 'the code stays out of the calendar'); assert(!cal.includes(o.number))
  // Membership: points, a note with its permission, then permission withdrawn.
  await page.goto(`${x.base}/${code}/member`); await button(s('notes_on')).click(); const pick = page.getByLabel(s('notes_add'), { exact: true }); await pick.selectOption('pagi'); await button(s('save')).first().click(); await page.getByLabel(s('note', { x: 'Pagi' })).fill('Bright'); await button(s('save')).first().click(); await page.getByText(s('saved')).first().waitFor()
  await page.getByLabel(s('question')).fill('Example question'); await button(s('send')).click(); await page.getByText(s('sent')).waitFor(); await sound(page, at('member'))
  const question = (await x.rig.db.one("SELECT id FROM doc WHERE kind='care' AND json_extract(data,'$.customer')=?", o.customer))!; await x.rig.do(m, 'care', 'care.answer', { id: question.id, answer: 'Example answer from the store, long enough to run over two lines on a phone.' });
  // The front page says so once. After the answer was read it is quiet again.
  await page.goto(`${x.base}/${code}`); await page.getByText(s('q_new'), { exact: true }).waitFor(); await sound(page, at('home-answer')); await page.getByRole('link', { name: s('q_read'), exact: true }).click(); await page.getByText(s('q_answer')).waitFor(); await page.getByText('Example answer from the store').waitFor(); await sound(page, at('member-answer')); assert(Number((await x.rig.db.one('SELECT sum(delta) n FROM points WHERE customer=?', o.customer))!.n) > 0)
  await page.goto(`${x.base}/${code}`); await page.getByText(/^(Kreditmu|Kredit anda|Your credit of) /).waitFor(); assert.equal(await page.getByText(s('q_new'), { exact: true }).count(), 0, 'an answer that was read is not news'); await page.goto(`${x.base}/${code}/member`)
  await page.getByLabel(s('pv_journal', { x: s('email') })).click(); await button(s('notes_on')).waitFor(); assert.equal((await x.rig.db.one("SELECT count(*) n FROM wear_note WHERE note<>'' AND customer=?", o.customer))!.n, 0)
  // The credit lowers the price of a bottle.
  if (l === 1) { await page.goto(`${x.base}/${code}/scent/pagi`); await page.locator('form button').first().click(); await page.goto(`${x.base}/${code}/checkout`); await button(s('cr_use')).waitFor(); await page.locator('summary').click(); await page.getByLabel(new RegExp('^' + s('credit_code'))).fill(c.toLowerCase()); assert.equal(await button(s('cr_use')).count(), 0, 'one way at a time'); await button(s('apply')).click() }
  else {
    // It also follows its owner without being typed: from the front page, to the scents of the set, to the order. A vial alone gets no offer.
    await page.goto(`${x.base}/${code}`); await page.getByText(/^(Kreditmu|Your credit of) /).waitFor(); assert.equal(await page.getByRole('link', { name: s('cr_pick'), exact: true }).count(), 1); await sound(page, at('home-credit'))
    await page.goto(`${x.base}/${code}/order`); const choose = page.locator('main section').filter({ has: page.getByRole('heading', { name: s('cr_t'), exact: true }) }); await choose.waitFor(); assert.deepEqual((await choose.locator('li a').allTextContents()).sort(), ['Bara', 'Pagi', 'Sela']); await sound(page, at('order-choose'))
    await choose.getByRole('button', { name: /Pagi/ }).click(); await page.goto(`${x.base}/${code}/checkout`); await button(s('cr_use')).waitFor(); await sound(page, at('checkout-offer')); await button(s('cr_use')).click(); assert.equal(await page.evaluate('document.activeElement.id'), 'co-codes'); assert(!page.url().includes(c))
  }
  await page.locator('dt', { hasText: new RegExp(`^${s('credit')}$`) }).waitFor(); await sound(page, at('checkout-credit'))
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
  await page.evaluate("navigator.share = undefined; Object.defineProperty(navigator, 'clipboard', { value: { writeText: async t => { window.passed = t } } })"); await button(s('gf_pass')).click(); await page.getByText(s('gf_copied')).waitFor(); assert.equal(await page.evaluate('window.passed'), s('gf_text', { u: `${new URL(x.base).origin}/${code}/gift`, c: gift })); assert(!page.url().includes(gift))
  // The recipient uses another device.
  const other = await visit(width), p = other.page; await p.goto(`${x.base}/${code}/gift`); await p.getByLabel(s('gf_code')).fill(gift.toLowerCase()); await p.getByRole('button', { name: s('gf_open'), exact: true }).click(); await p.getByText('Salam').waitFor(); await p.getByRole('button', { name: s('gf_send') }).click(); await p.getByText(s('e_ADDRESS')).waitFor(); await sound(p, at('gift-address'))
  assert(!/Rp|RM\s?\d/.test((await p.locator('main').textContent())!)); await p.locator('[data-address] textarea').fill(home); await p.getByRole('button', { name: s('gf_send') }).click(); await p.getByText(s('gf_saved')).waitFor(); assert(!p.url().includes(gift)); assert.deepEqual(other.wrong, []); await other.ctx.close()
  await page.reload(); await page.getByText(s('gc_given')).waitFor(); assert(!(await page.locator('main').textContent())!.includes('Example lane'))
  // Received, then reviewed. Nothing shows until a person has read it.
  rig.now = Date.now(); await rig.pay(m, o.id, o.total); await rig.pick(m, o.id); const parcel = await rig.do(m, 'warehouse', 'parcel.pack', { documents: 'Example form', order: o.id, holds: (await rig.db.all('SELECT id FROM hold WHERE order_id=?', o.id)).map(h => h.id), lane }); for (const to of ['labelled', 'accepted', 'delivered']) await rig.do(m, 'warehouse', 'parcel.update', { id: parcel.id, to, tracking: 'TRACK-' + l, evidence: 'Example' })
  const receipt = page.url(); await page.reload(); const form = page.locator('[data-review]').first(), fold = page.locator('main article summary').first(); await fold.waitFor(); assert(!await form.isVisible(), 'review forms wait folded'); await fold.click(); await form.waitFor(); const slug = (await form.getAttribute('data-review'))!, words = `Example words ${l}, bright then quiet.`; await form.getByRole('button', { name: s('rv_send') }).click(); await page.getByText(s('rv_need'), { exact: true }).waitFor(); await form.getByRole('link', { name: `${s('rv_rate')}: ${s('rt_need')}` }).click(); assert.equal(await page.evaluate('document.activeElement.id'), 'rate-' + slug); await sound(page, at('review-need')); await form.getByLabel(s('rv_rate')).selectOption('4'); await form.getByLabel(s('rv_text')).fill(words); await form.getByRole('button', { name: s('rv_send') }).click(); await page.getByText(s('rv_review'), { exact: true }).waitFor(); await page.locator('blockquote', { hasText: words }).waitFor(); assert(!await form.isVisible()); await sound(page, at('review'))
  await page.goto(`${x.base}/${code}/scent/${slug}`); await ready(page); assert.equal(await page.getByText(words).count(), 0); const d = (await rig.db.one("SELECT id,rev FROM doc WHERE kind='review' AND data LIKE ?", `%${words}%`))!; await rig.do(m, 'marketing', 'doc.move', { id: d.id, rev: d.rev, to: 'approved', reason: 'Read' }); await page.reload(); await page.getByText(words).waitFor(); await sound(page, at('product-review'))
  // The store's answer stands under the review once a second person approved it, here and on the order.
  const told = `Thank you ${l}. Sela is drier.`, reply = await rig.do(m, 'care', 'review.answer', { id: d.id, rev: d.rev, answer: told }); await page.reload(); await page.getByText(words).waitFor(); assert.equal(await page.getByText(told).count(), 0); await rig.do(m, 'marketing', 'doc.move', { id: reply.id, rev: reply.rev, to: 'approved', reason: 'Read' }); await page.reload()
  const said = page.locator('[data-said]', { hasText: told }); await said.waitFor(); await said.getByText(s('rv_answer'), { exact: true }).waitFor(); await said.scrollIntoViewIfNeeded(); await sound(page, at('product-answer'))
  // The front page says it until the order was opened.
  const foot = page.locator('[data-buy]').filter({ hasText: s('rv_new') }); await page.goto(`${x.base}/${code}`); await ready(page); await foot.waitFor(); assert((await foot.innerText()).includes(o.number)); await sound(page, at('home-answer')); await foot.getByRole('link').click(); await page.waitForURL('**/order**'); await page.locator('[data-said]', { hasText: told }).waitFor(); await page.goto(`${x.base}/${code}`); await ready(page); await page.waitForTimeout(1000); assert.equal(await foot.count(), 0)
  await page.goto(receipt); await ready(page); const own2 = page.locator('[data-said]', { hasText: told }); await own2.waitFor(); await own2.scrollIntoViewIfNeeded(); await sound(page, at('order-answer')); await page.goto(`${x.base}/${code}/scent/${slug}`); await ready(page)
  // From two reviews on, the page says how many gave each rating.
  await rig.db.batch([rig.db.q("INSERT INTO doc(id,entity,kind,subject,state,rev,live_rev,data,expires,editor,reviewer,updated) SELECT id||'x',entity,kind,subject,state,rev,live_rev,json_set(data,'$.rating',2,'$.text','Too quiet for me.'),expires,editor,reviewer,updated FROM doc WHERE id=?", d.id)]); await page.reload(); const spread = page.locator('[data-spread] li'); await spread.first().waitFor(); const gave = (await spread.allTextContents()).map(x => Number(x.at(-1))), low = gave[3]!; assert(low > 0); assert.deepEqual([gave[0], gave[2], gave[4]], [0, 0, 0]); assert([low, low + 1].includes(gave[1]!), 'both Malaysian runs may write here, and the other one can be between its two reviews'); await page.locator('[data-spread]').scrollIntoViewIfNeeded(); await sound(page, at('product-spread'))
  assert.deepEqual(wrong, []); await ctx.close()
})
for (const [code, l, width] of [['id/id', 0, 390], ['my/ms', 1, 320], ['my/en', 2, 1440]] as const) test(`ratings stand in the collection and the comparison, and the list sorts by them: ${code} at ${width}`, { skip }, async () => {
  const { ctx, page, wrong } = await visit(width), s = say(l), at = (k: string) => `${code}-${k}@${width}`, gave: Record<string, { average: number; n: number }> = { sela: { average: 4.3, n: 128 }, bara: { average: 4.8, n: 9 } }; let on = false
  await page.route('**/shop/catalogue*', async q => { const r = await q.fetch(), c: any = await r.json(); for (const i of c.items) { delete i.rated; if (on && gave[i.slug]) i.rated = gave[i.slug] } await q.fulfill({ response: r, json: c }) })
  // Without a review there is nothing to sort by.
  await page.goto(`${x.base}/${code}/collection`); await ready(page); await page.locator('[data-scent]').first().waitFor(); assert.equal(await page.locator('[data-rated]').count(), 0); assert.equal(await page.locator('option[value=rated]').count(), 0)
  on = true; await page.goto(`${x.base}/${code}/collection`); await ready(page); await page.locator('[data-scent=sela] [data-rated]').waitFor(); assert.equal(await page.locator('[data-rated]').count(), 2)
  const text = (n: string, k: string) => s('reviews_sum', { x: l === 0 ? k.replace('.', ',') : k, n }); assert.equal(await page.locator('[data-scent=sela] [data-rated]').textContent(), text('128', '4.3'))
  if (width < 768) await page.getByRole('button', { name: s('filters') }).click(); await page.getByLabel(s('sort'), { exact: true }).selectOption('rated'); await until(page, "document.querySelector('[data-scent]').dataset.scent === 'bara'"); assert.equal(await page.locator('[data-scent]').nth(1).getAttribute('data-scent'), 'sela'); assert.equal(new URL(page.url()).searchParams.get('sort'), 'rated')
  await page.locator('[data-scent=bara]').scrollIntoViewIfNeeded(); await sound(page, at('rated-list'))
  for (const n of ['bara', 'pagi']) await page.locator(`[data-scent=${n}]`).getByRole('button', { name: s('nav_compare') }).click()
  await page.goto(`${x.base}/${code}/compare`); const row = page.getByRole('row').filter({ has: page.getByRole('rowheader', { name: s('reviews'), exact: true }) }); await row.waitFor(); assert.deepEqual((await row.getByRole('cell').allTextContents()).sort(), [text('9', '4.8'), s('unrated')].sort()); await row.scrollIntoViewIfNeeded(); await sound(page, at('rated-compare'))
  assert.deepEqual(wrong, []); await ctx.close()
})
for (const [m, code, l, width] of [['ID', 'id/id', 0, 390], ['MY', 'my/ms', 1, 390], ['MY', 'my/en', 2, 1440]] as const) test(`all reviews of a perfume can be read, and one rating at a time: ${code} at ${width}`, { skip }, async () => {
  const { ctx, page, wrong } = await visit(width), s = say(l), e = x.rig.w[m].entity, scent = (await x.rig.db.one("SELECT id FROM scent WHERE entity=? AND slug='sela'", e))!.id, at = (k: string) => `${code}-${k}@${width}`
  await x.rig.db.batch(Array.from({ length: 27 }, (_, i) => x.rig.db.q("INSERT INTO doc(id,entity,kind,subject,state,rev,live_rev,data,expires,editor,reviewer,updated) VALUES(?,?,'review',?,'approved',1,1,?,NULL,'customer',NULL,?) ON CONFLICT DO NOTHING", `rv_many_${m}_${i}`, e, scent, JSON.stringify({ rating: i < 3 ? 2 : 5, text: `Example review ${i}.`, lang: 2, order: 'o' }), 1000000000000 + i * 86400000)))
  await page.goto(`${x.base}/${code}/scent/sela`); await ready(page); const list = page.locator('[data-reviews] article'), bar = (n: number) => page.locator('[data-spread]').getByRole('button', { name: s('rv_of', { n }) }), button = (n: string) => page.getByRole('button', { name: n, exact: true }); await list.first().waitFor(); assert.equal(await list.count(), 20); await page.getByText(s('rv_shown', { n: 20, of: 27 }), { exact: true }).waitFor()
  // Three low ones are the oldest, so without a choice nobody would see them at first.
  assert(await bar(3).isDisabled()); await bar(2).click(); await page.getByText(s('rv_only', { n: 2 }), { exact: true }).waitFor(); assert.equal(await list.count(), 3); assert.equal(await bar(2).getAttribute('aria-pressed'), 'true'); await page.locator('[data-spread]').scrollIntoViewIfNeeded(); await sound(page, at('reviews-one'))
  await button(s('rv_all')).click(); assert.equal(await list.count(), 20); await page.locator('section', { has: page.locator('[data-reviews]') }).getByRole('button', { name: s('more_go'), exact: true }).click(); await page.getByText(s('rv_shown', { n: 27, of: 27 }), { exact: true }).waitFor(); assert.equal(await list.count(), 27); assert.equal(await page.locator('section', { has: page.locator('[data-reviews]') }).getByRole('button', { name: s('more_go'), exact: true }).count(), 0)
  await list.last().getByText('Example review 0.').waitFor(); await sound(page, at('reviews-all'))
  // A lost answer keeps the list and says so.
  await page.route('**/shop/reviews?*from=*', r => r.abort()); await bar(5).click(); await page.locator('section', { has: page.locator('[data-reviews]') }).getByText(s('e_OFFLINE')).waitFor(); assert.equal(await list.count(), 27); assert.deepEqual(wrong.filter(w => !/ERR_FAILED/.test(w)), []); await ctx.close()
})
test('a range of 130 partner scents is drawn in steps, and Back returns to the same place', { skip }, async () => {
  const { ctx, page, wrong } = await visit(390), s = say(2); await page.route('**/catalogue?*', async r => { const res = await r.fetch(), j = await res.json() as any, one = j.items.find((k: any) => !k.own); j.items = [...j.items.filter((k: any) => k.own), ...Array.from({ length: 130 }, (_, i) => ({ ...one, id: 'z' + i, slug: 'zz-' + i, name: 'Zed ' + i, house: 'House ' + i % 4, copy: one.copy.map((c: any) => ({ ...c, opening: 'Note ' + i })) }))]; await r.fulfill({ response: res, json: j }) })
  const tiles = page.locator('article[data-scent]'), count = async (n: number) => { for (let i = 0; i < 40 && await tiles.count() !== n; i++) await page.waitForTimeout(100); assert.equal(await tiles.count(), n) }
  await page.goto(`${x.base}/my/en/collection?q=zed`); await ready(page); await count(48); await page.getByText(s('more_of', { n: 48, of: 130 })).waitFor(); await page.getByRole('button', { name: s('more_go') }).click(); await count(96)
  assert.equal(await page.evaluate("document.activeElement.closest('article').dataset.scent"), await tiles.nth(48).getAttribute('data-scent'), 'the keyboard goes on at the first new scent')
  await tiles.nth(80).scrollIntoViewIfNeeded(); await page.waitForTimeout(400); const was = Number(await page.evaluate('scrollY')); await tiles.nth(80).getByRole('link').first().click(); await page.waitForURL('**/scent/**'); await page.goBack(); await count(96); await page.waitForTimeout(600); assert(Math.abs(Number(await page.evaluate('scrollY')) - was) < 40, 'Back lands somewhere else'); await sound(page, 'collection-130@390')
  await page.getByRole('searchbox').first().fill('zed 1'); await page.waitForTimeout(500); assert(await tiles.count() <= 48, 'another search starts from the top')
  await page.goto(`${x.base}/my/en/finder`); await ready(page); await count(48); const notes = page.getByRole('checkbox'), few = await notes.count(); assert(few <= 25, `${few} notes`); await page.getByRole('button', { name: s('more_notes') }).click(); assert(await notes.count() > 100); await sound(page, 'finder-130@390')
  await page.goto(`${x.base}/my/en`); await ready(page); assert.equal(await page.locator('a[href*="/scent/zz-"]').count(), 6); assert.deepEqual(wrong, []); await ctx.close()
})
test('the finder keeps its answers on the way back, and puts the vials of the best matches in the bag', { skip }, async () => {
  const { ctx, page, wrong } = await visit(390), s = say(2), box = (name: string) => page.getByRole('checkbox', { name, exact: true })
  await page.goto(`${x.base}/id/en/finder`); await ready(page); assert.equal(await page.getByRole('heading', { name: s('try_t') }).count(), 0); await page.getByRole('radio', { name: s('fam_woody') }).check()
  // The three closest are the ready-made set, which costs less than its vials one by one.
  await page.getByRole('heading', { name: s('try_t') }).waitFor(); const set = page.getByRole('button', { name: /^Add the set, .*: Trio/ }); assert.match((await set.textContent())!, /99\.000/); await sound(page, 'finder-try@390')
  await box('Jasmine').check(); const two = page.getByRole('button', { name: /^Add 2 vials/ }); assert.match((await two.textContent())!, /84\.000/); await two.click(); await page.getByRole('link', { name: s('bag_n', { n: 2 }), exact: true }).waitFor()
  await page.getByRole('link', { name: s('home_more', { x: 'Bara' }), exact: true }).click(); await page.waitForURL('**/scent/bara'); await page.goBack(); await page.waitForURL('**/finder'); await two.waitFor(); assert(await box('Jasmine').isChecked()); assert(await page.getByRole('radio', { name: s('fam_woody') }).isChecked())
  assert(!(await page.evaluate<string>('JSON.stringify([{ ...localStorage }, { ...sessionStorage }, history.state])')).toLowerCase().includes('jasmine'), 'answers stay in the open page'); assert.deepEqual(wrong, []); await ctx.close()
})
test('an order that waits for payment leads back from the front page, and only on the device that holds its key', { skip }, async () => {
  const { ctx, page, wrong } = await visit(390), s = say(2); await page.goto(`${x.base}/id/en`); await ready(page); assert.equal(await page.getByRole('link', { name: s('or_see'), exact: true }).count(), 0)
  await page.goto(`${x.base}/id/en/sets`); await ready(page); await page.locator('main article button').first().click(); await page.goto(`${x.base}/id/en/checkout`); await page.getByRole('button', { name: /^Place order, Rp/ }).click(); await page.locator('[data-key]').waitFor()
  await page.goto(`${x.base}/id/en`); await ready(page); const see = page.getByRole('link', { name: s('or_see'), exact: true }); await see.waitFor(); await page.getByText(s('s_unpaid'), { exact: true }).waitFor(); assert((await see.boundingBox())!.y < 844, 'in view without scrolling'); await sound(page, 'home-order@390'); await see.click(); await page.locator('[data-key]').waitFor()
  await page.getByRole('button', { name: s('cancel'), exact: true }).click(); await page.getByRole('dialog').getByRole('button', { name: s('cancel'), exact: true }).click(); await page.getByRole('heading', { name: s('s_cancelled') }).waitFor(); await until(page, 'scrollY === 0'); assert.equal(await page.evaluate('document.activeElement.id'), 'main'); await page.goto(`${x.base}/id/en`); await ready(page); await page.waitForTimeout(500); assert.equal(await see.count(), 0); assert.deepEqual(wrong, []); await ctx.close()
})
test('an order stays on the device after the browser closes only when its owner says so', { skip }, async () => {
  const { ctx, page, wrong } = await visit(390), s = say(2), kept = () => page.evaluate<string>('JSON.stringify({ ...localStorage })'), place = async (keep: boolean) => {
    await page.goto(`${x.base}/id/en/sets`); await ready(page); await page.locator('main article button').first().click(); await page.goto(`${x.base}/id/en/checkout`); const box = page.getByRole('checkbox', { name: new RegExp('^' + s('keep_o')) }); await box.waitFor(); assert.equal(await box.isChecked(), false, 'never decided for the customer'); if (keep) await box.check()
    await page.locator('button[type=submit]').click(); await page.locator('[data-key]').waitFor(); return (await page.locator('[data-key]').textContent())!.replaceAll('-', '')
  }
  const one = await place(false), ask = page.getByRole('button', { name: s('key_keep'), exact: true }); assert(!(await kept()).includes(one)); assert.equal(await ask.count(), 1); await sound(page, 'order-loose@390'); await ask.click(); await page.getByText(s('key_kept')).first().waitFor(); assert((await kept()).includes(one)); assert.equal(await ask.count(), 0)
  const two = await place(true); assert((await kept()).includes(two)); assert.equal(await ask.count(), 0)
  // An order without contact details has no membership. The page says so and still leads on, to the order and to another key.
  await page.goto(`${x.base}/id/en/member`); await page.getByText(s('e_PROFILE')).waitFor(); await sound(page, 'member-none@390'); await page.locator('main summary', { hasText: s('key_open') }).click(); await page.getByLabel(s('key'), { exact: true }).waitFor(); await page.getByRole('link', { name: s('or_see'), exact: true }).click(); await page.waitForURL('**/order')
  // The next visit: a new tab knows nothing of the last one, and still finds the order.
  await page.close(); const next = await ctx.newPage(); await next.goto(`${x.base}/id/en`); await next.getByRole('link', { name: s('or_see'), exact: true }).waitFor(); assert.deepEqual(wrong, []); await ctx.close()
})
test('the same three vials become the ready-made set, while choosing and in the bag', { skip }, async () => {
  const { ctx, page, wrong } = await visit(390), s = say(2), take = page.locator('[data-same] button'), bag = () => page.evaluate<string>("localStorage.getItem('rona.bag.v1') ?? ''"), pick = async () => { await page.goto(`${x.base}/id/en/sets`); await ready(page); for (const n of ['Bara', 'Pagi', 'Sela']) { assert.equal(await take.count(), 0); await page.getByRole('button', { name: s('put', { x: n }), exact: true }).click() } }
  await pick(); await take.waitFor(); assert.match((await take.textContent())!, /99\.000/); await sound(page, 'sets-same@390'); await take.click(); await page.getByRole('link', { name: s('bag_n', { n: 1 }), exact: true }).waitFor(); assert.equal(await take.count(), 0)
  // Whoever still wants them one by one can. The bag asks once more, and the change can be taken back.
  await pick(); await page.getByRole('button', { name: s('sets_add3'), exact: true }).click(); await page.goto(`${x.base}/id/en/bag`); await take.waitFor(); const before = await bag(), rows = page.locator('main ul > li').filter({ has: page.getByRole('group') }); assert.equal(await rows.count(), 4); await sound(page, 'bag-same@390')
  await take.click(); await until(page, "document.querySelectorAll('main [role=group]').length === 1"); await page.getByRole('button', { name: s('undo'), exact: true }).click(); await until(page, "document.querySelectorAll('main [role=group]').length === 4"); const sorted = (t: string) => JSON.parse(t).ID.map((l: any) => l.sku + l.qty).sort(); assert.deepEqual(sorted(await bag()), sorted(before)); await page.getByRole('heading', { name: s('packed') }).waitFor(); assert.deepEqual(wrong, []); await ctx.close()
})
test('two open tabs hold one bag, and a chosen store survives a reload', { skip }, async () => {
  const { ctx, page, wrong } = await visit(390), s = say(2), other = await ctx.newPage(); other.setDefaultTimeout(10000)
  await page.goto(`${x.base}/id/en/scent/pagi`); await ready(page); await other.goto(`${x.base}/id/en/scent/sela`); await ready(other)
  await page.locator('form button').first().click(); await other.getByRole('link', { name: s('bag_n', { n: 1 }) }).waitFor(); await other.locator('form button').first().click(); await page.getByRole('link', { name: s('bag_n', { n: 2 }) }).waitFor()
  await page.goto(`${x.base}/id/en/bag`); const store = page.getByLabel(s('store')).first(); await store.waitFor(); const was = await store.inputValue(), ids = await store.locator('option').evaluateAll((o: any[]) => o.map(e => e.value)), next = ids.find(i => i !== was)!
  await store.selectOption(next); await page.reload(); await store.waitFor(); assert.equal(await store.inputValue(), next); assert.equal(await page.locator('main li').filter({ hasText: /Pagi|Sela/ }).count() >= 2, true)
  // Emptying it in one tab empties it in the other, so an order is not placed twice.
  await page.evaluate("localStorage.removeItem('rona.bag.v1')"); await other.getByRole('link', { name: s('bag_n', { n: 0 }) }).waitFor(); assert.deepEqual(wrong, []); await ctx.close()
})
test('checkout keeps a code after a look at the bag, and a set in the making waits while a scent is read', { skip }, async () => {
  const { ctx, page, wrong } = await visit(390), s = say(2); await page.goto(`${x.base}/id/en/scent/pagi`); await ready(page); await page.locator('form button').first().click(); await page.getByRole('link', { name: s('bag_n', { n: 1 }) }).click(); await page.goto(`${x.base}/id/en/checkout`)
  await page.locator('#co-codes').click(); await page.getByLabel(s('promo')).fill('NOSUCHCODE'); await page.getByRole('button', { name: s('apply') }).click(); await page.getByRole('button', { name: s('code_off') }).waitFor()
  await page.getByRole('link', { name: s('co_edit') }).click(); await page.waitForURL('**/bag'); await page.goBack(); await page.getByRole('button', { name: s('code_off') }).waitFor(); await page.getByRole('button', { name: s('code_off') }).click(); await page.locator('button[type=submit]').waitFor()
  await page.goto(`${x.base}/id/en/sets`); await ready(page); await page.getByRole('button', { name: s('put', { x: 'Pagi' }), exact: true }).click(); await page.locator('main ul').getByRole('link', { name: 'Sela', exact: true }).click(); await page.waitForURL('**/scent/sela'); await page.goBack()
  await page.getByRole('button', { name: s('put_out', { x: 'Pagi' }), exact: true }).waitFor(); await sound(page, 'sets-picked@390'); assert.deepEqual(wrong, []); await ctx.close()
})
test('with high contrast colours a button and a choice stay visible, and paper gets the words without the controls', { skip }, async () => {
  const { ctx, page, wrong } = await visit(1280), line = (sel: string) => page.locator(sel).first().evaluate((e: any) => { const c = e.ownerDocument.defaultView.getComputedStyle(e); return c.outlineStyle + ' ' + c.outlineWidth }); await page.emulateMedia({ forcedColors: 'active' })
  await page.goto(`${x.base}/id/en/scent/pagi`); await ready(page); assert.equal(await line('form button'), 'solid 1px'); await page.goto(`${x.base}/id/en/finder`); await ready(page); assert.equal(await line('label:has(input:checked)'), 'solid 3px')
  await page.emulateMedia({ forcedColors: 'none', media: 'print' }); assert.equal(await page.locator('button:visible, select:visible, footer:visible, header nav:visible').count(), 0); assert.equal(await page.locator('main h1').evaluate((e: any) => e.ownerDocument.defaultView.getComputedStyle(e).color), 'rgb(48, 38, 33)'); assert.deepEqual(wrong, []); await ctx.close()
})
test('an address as people type it opens its page, and a page that does not exist says so in the language of its address', { skip }, async () => {
  const { ctx, page, wrong } = await visit(1280)
  await page.goto(`${x.base}/MY/MS/scent/Pagi.`); await page.waitForURL(`${x.base}/my/ms/scent/pagi`); await ready(page); await page.goto(`${x.base}/my`); await page.waitForURL(/\/my\/(id|ms|en)$/); await ready(page)
  await page.goto(`${x.base}/id/id/nope`); await page.getByRole('heading', { name: say(0)('missing_t') }).waitFor(); assert.equal(await page.locator('html').getAttribute('lang'), 'id'); assert.deepEqual(wrong.filter(w => !/404/.test(w)), []); await ctx.close()
})
test('the size a tile sells comes along to the page of its scent, also after a reload', { skip }, async () => {
  const { ctx, page, wrong } = await visit(390), size = () => page.locator('main input[type=radio]:checked').locator('xpath=ancestor::label').innerText()
  await page.goto(`${x.base}/my/en/collection?format=vial`); await ready(page); await page.locator('main article a').first().click(); await page.waitForURL(/\/scent\/\w+\?size=vial$/); await ready(page); assert.match(await size(), /vial/i); await page.reload(); await ready(page); assert.match(await size(), /vial/i)
  await page.goto(`${x.base}/my/en/collection`); await ready(page); await page.locator('main article a').first().click(); await page.waitForURL(/\/scent\/\w+$/); await ready(page); assert.match(await size(), /bottle/i); assert.deepEqual(wrong, []); await ctx.close()
})
// The points of https://www.a11yproject.com/checklist that a page can be asked about. axe covers names, contrast and landmarks.
test('every page keeps to the checklist of the A11Y Project', { skip }, async () => {
  const { ctx, page, wrong } = await visit(390)
  for (const path of ['', '/collection', '/collection?q=oud', '/scent/pagi', '/scent/trio', '/finder', '/compare', '/sets', '/bag', '/checkout', '/order', '/member', '/journal', '/gift', '/visit']) {
    await page.goto(`${x.base}/my/en${path}`); await ready(page)
    assert.deepEqual(await page.evaluate(() => {
      const d = (globalThis as any).document, all = (q: string): any[] => [...d.querySelectorAll(q)], seen = (e: any) => e.checkVisibility(), out: string[] = [], ids = all('[id]').map(e => e.id)
      if (all('h1').filter(seen).length !== 1) out.push('one h1'); let last = 0; for (const h of all('h1,h2,h3,h4,h5,h6').filter(seen)) { const n = Number(h.tagName[1]); if (n > last + 1) out.push(`skips to ${h.tagName}: ${h.textContent}`); last = n }
      if (new Set(ids).size !== ids.length) out.push('an id twice'); if (d.querySelector('[autofocus], main [title], a[target=_blank], img:not([alt])')) out.push('autofocus, tooltip, new window or picture without words')
      for (const e of all('main input:not([type=radio],[type=checkbox],[type=search]), main textarea')) if (!e.autocomplete) out.push(`no autocomplete: ${e.id}`)
      return out
    }), [], path)
    assert.deepEqual(await small(page), [], path)
    // Turned on its side, the page keeps to the screen and what sticks to an edge leaves room to read.
    await page.setViewportSize({ width: 844, height: 390 }); await page.waitForTimeout(100)
    assert.deepEqual(await page.evaluate(() => { const g = globalThis as any, stuck = [...g.document.querySelectorAll('main *, header')].filter((e: any) => /fixed|sticky/.test(g.getComputedStyle(e).position) && e.checkVisibility()).map((e: any) => e.getBoundingClientRect()).filter((r: any) => r.width > 400 && r.height > 195 && r.top >= 0 && r.bottom <= g.innerHeight); return [g.document.documentElement.scrollWidth > g.innerWidth, stuck.length] }), [false, 0], `${path} on its side`)
    await page.setViewportSize({ width: 390, height: 844 })
  }
  assert.deepEqual(wrong, []); await ctx.close()
})
test('a visit sent without a time and a name lists both mistakes above the form, and each leads to its field', { skip }, async () => {
  const { ctx, page, wrong } = await visit(390), s = say(2); await page.goto(`${x.base}/my/en/visit`); await ready(page); await page.getByRole('button', { name: s('vi_book') }).click()
  const list = page.locator('form [role=alert]', { hasText: s('fix') }); await list.waitFor(); assert.deepEqual(await list.getByRole('link').allInnerTexts(), [s('vi_need_slot'), s('vi_need_name')]); assert(await list.evaluate((e: any) => e === e.ownerDocument.activeElement))
  await list.getByRole('link', { name: s('vi_need_name') }).click(); assert.equal(await page.evaluate(() => (globalThis as any).document.activeElement.id), 'visit-name'); await page.keyboard.type('Dewi'); assert.equal(await list.getByRole('link').count(), 1); assert.deepEqual(wrong, []); await ctx.close()
})
for (const [code, l, width] of [['id/id', 0, 390], ['my/ms', 1, 390], ['id/en', 2, 1440]] as const) test(`a scent page leads back to what was opened before, in this tab only: ${code} at ${width}`, { skip }, async () => {
  const { ctx, page, wrong } = await visit(width), s = say(l), open = async (slug: string) => { await page.goto(`${x.base}/${code}/scent/${slug}`); await ready(page) }, list = page.getByRole('navigation', { name: s('seen_t') }), names = () => list.getByRole('link').evaluateAll(a => a.map((e: any) => new URL(e.href).pathname.split('/').pop()))
  await open('pagi'); assert.equal(await list.count(), 0, 'nothing to go back to yet'); await open('sela'); assert.deepEqual(await names(), ['pagi']); await open('ember'); assert.deepEqual(await names(), ['sela', 'pagi']); await list.scrollIntoViewIfNeeded(); await until(page, "[...document.querySelectorAll('nav[aria-labelledby=seen] img')].every(i => i.complete && i.naturalWidth > 0)"); await sound(page, `${code}-seen@${width}`)
  await list.getByRole('link').last().click(); await page.waitForURL('**/scent/pagi'); await until(page, "document.querySelectorAll('nav[aria-labelledby=seen] a').length === 2"); assert.deepEqual(await names(), ['ember', 'sela'], 'the newest first, without the scent of this page')
  const tab = await ctx.newPage(); await tab.goto(`${x.base}/${code}/scent/pagi`); await ready(tab); assert.equal(await tab.getByRole('navigation', { name: s('seen_t') }).count(), 0); assert.equal(await page.evaluate("localStorage.getItem('rona.seen.v1')"), null); assert.deepEqual(wrong, []); await ctx.close()
})
test('a scent that is out everywhere leads to similar ones', { skip }, async () => {
  const { ctx, page, wrong } = await visit(390), s = say(2); await page.route('**/shop/catalogue*', async q => { const r = await q.fetch(), c: any = await r.json(); for (const i of c.items) if (i.slug === 'pagi') for (const y of i.stock) y.level = 'none'; await q.fulfill({ response: r, json: c }) })
  await page.goto(`${x.base}/id/en/scent/sela`); await ready(page); const go = page.getByRole('button', { name: s('see_near'), exact: true }); assert.equal(await go.count(), 0); await page.goto(`${x.base}/id/en/scent/pagi`); await go.click(); assert.equal(await page.evaluate('document.activeElement.id'), 'near'); await until(page, "document.getElementById('near').getBoundingClientRect().top < innerHeight"); assert.deepEqual(wrong, []); await ctx.close()
})
for (const [where, l, width] of [['id/id', 0, 390], ['my/ms', 1, 320], ['id/en', 2, 1440]] as const) test(`a returning customer reads that a sold-out size is back: ${where}`, { skip }, async () => {
  const { ctx, page, wrong } = await visit(width), s = say(l), kept = () => page.evaluate<string>("localStorage.getItem('rona.wait.v1')"), press = (n: string) => page.getByRole('button', { name: n, exact: true }).click(), bar = page.getByText(s('wait_see'), { exact: true }); let out = true, sent = 0, main: any
  page.on('request', q => { if (q.method() === 'POST') sent++ })
  await page.route('**/shop/catalogue*', async q => { const r = await q.fetch(), c: any = await r.json(); main = c.items.filter((i: any) => i.slug === 'pagi').sort((a: any, b: any) => a.ml - b.ml)[0]; if (out) for (const y of main.stock) y.level = 'none'; await q.fulfill({ response: r, json: c }) })
  await page.goto(`${x.base}/${where}/scent/pagi`); await ready(page); assert.equal(await page.getByRole('button', { name: s('wait_add'), exact: true }).count(), 0, 'another size is in stock')
  await page.locator('input[name=format]').last().check(); await press(s('wait_add')); await page.getByRole('button', { name: s('wait_on'), exact: true, pressed: true }).waitFor(); await sound(page, `wait ${where} ${width}`); assert.deepEqual(JSON.parse(await kept()), [main.id])
  await press(s('wait_on')); assert.equal(await kept(), null, 'it can be taken back'); await press(s('wait_add'))
  await page.goto(`${x.base}/${where}`); await ready(page); await page.waitForTimeout(300); assert.equal(await bar.count(), 0, 'still sold out')
  out = false; await page.goto(`${x.base}/${where}`); await ready(page); await bar.waitFor(); assert((await page.locator('[data-buy]').innerText()).includes(main.name)); await sound(page, `back ${where} ${width}`)
  // The scent opens on the size that was waited for, and the bar has done its work.
  await bar.click(); await page.locator('input[name=format]:checked').waitFor(); await until(page, "!localStorage.getItem('rona.wait.v1')"); assert(await page.locator('input[name=format]').last().isChecked()); await page.goto(`${x.base}/${where}`); await ready(page); await page.waitForTimeout(300); assert.equal(await bar.count(), 0)
  assert.equal(sent, 0, 'nothing leaves the device'); assert.deepEqual(wrong, []); await ctx.close()
})
for (const width of [390, 1280]) test(`a bag with something in it comes along down a long page at ${width}`, { skip }, async () => {
  const { ctx, page, wrong } = await visit(width), s = say(2), along = page.locator('[data-along]'), down = () => page.evaluate('scrollTo(0, 1500)'); await page.goto(`${x.base}/id/en/collection`); await ready(page); await page.locator('[data-scent]').last().waitFor()
  await down(); await page.waitForTimeout(300); assert.equal(await along.count(), 0, 'an empty bag stays in the header'); await page.evaluate('scrollTo(0, 0)'); await page.getByRole('button', { name: /^Add to bag/ }).first().click(); await down(); await along.waitFor()
  assert.equal(await along.getAttribute('aria-label'), s('bag_n', { n: 1 })); const at = (await along.boundingBox())!; assert(at.y >= 0 && at.y < 60 && at.x + at.width <= width); await sound(page, `bag-along@${width}`); await page.evaluate('scrollTo(0, 0)'); await until(page, "!document.querySelector('[data-along]')")
  await down(); await along.click(); await page.waitForURL('**/bag'); await ready(page); await until(page, "!document.querySelector('[data-along]')"); assert.deepEqual(wrong, []); await ctx.close()
})
test('a sentence finds a scent, and a search with no match leads to the finder', { skip }, async () => {
  const { ctx, page, wrong } = await visit(390), s = say(0); await page.goto(`${x.base}/id/id/collection`); await ready(page); const box = page.getByLabel(s('search')); await box.fill('parfum segar untuk siang'); await page.getByText(s('results', { n: 1 }), { exact: true }).waitFor(); assert.equal(await page.locator('[data-scent]').count(), 1)
  await box.fill('xyzzy'); await page.getByRole('heading', { name: s('none_t') }).waitFor(); await sound(page, 'search-none@390'); await page.locator('main').getByRole('link', { name: s('home_quiz'), exact: true }).click(); await page.waitForURL('**/finder'); assert.deepEqual(wrong, []); await ctx.close()
})
test('a set shows every scent inside it on a phone, and a single size is no choice', { skip }, async () => {
  const { ctx, page, wrong } = await visit(390), s = say(2); await page.goto(`${x.base}/id/en/scent/trio`); await ready(page)
  const inside = page.locator('section', { has: page.getByRole('heading', { name: s('inside'), exact: true }) }); assert.deepEqual((await inside.getByRole('heading', { level: 3 }).allTextContents()).map(n => n.trim()), ['Pagi', 'Sela', 'Bara']); assert.equal(await page.locator('main form input[type=radio]').count(), 0); await sound(page, 'set-inside@390')
  await page.goto(`${x.base}/id/en/scent/pagi`); await ready(page); assert.equal(await page.locator('main form input[type=radio]').count(), 2); assert.deepEqual(wrong, []); await ctx.close()
})
test('visit times can be narrowed to one store', { skip }, async () => {
  const { ctx, page, wrong } = await visit(390), s = say(2); await page.route('**/slots?*', r => r.fulfill({ json: { items: ['A', 'B', 'B'].map((store, i) => ({ id: 's' + i, service: 'consultation', starts: Date.now() + 86400000 * (i + 1), langs: 'en', store: 'Store ' + store, tz: 'Asia/Kuala_Lumpur', free: 1 })) } }))
  await page.goto(`${x.base}/my/en/visit`); await ready(page); const times = page.locator('main input[type=radio]'); await times.first().waitFor(); assert.equal(await times.count(), 3); await times.first().check()
  await page.getByLabel(s('store'), { exact: true }).selectOption('Store B'); assert.equal(await times.count(), 2); assert.equal(await page.locator('main input[type=radio]:checked').count(), 0); await sound(page, 'visit-stores@390'); assert.deepEqual(wrong, []); await ctx.close()
})
test('visit times stand under their day, a phone starts with three days, and the chosen time is repeated beside the button', { skip }, async () => {
  const { ctx, page, wrong } = await visit(390), s = say(2), first = Date.UTC(2031, 0, 6, 2); await page.route('**/slots?*', r => r.fulfill({ json: { items: Array.from({ length: 10 }, (_, i) => ({ id: 's' + i, service: i === 9 ? 'refill' : 'consultation', starts: first + Math.floor(i / 2) * 86400000 + i % 2 * 3600000, langs: '2', store: 'Store A', tz: 'Asia/Jakarta', free: 1 })) } }))
  await page.goto(`${x.base}/id/en/visit`); await ready(page); const times = page.locator('main input[type=radio]'), days = page.locator('#visit-times [role=group]'); await times.first().waitFor(); assert.equal(await days.count(), 3); assert.equal(await times.count(), 6)
  await page.getByRole('button', { name: s('more_go') }).click(); assert.equal(await days.count(), 5); const monday = page.getByRole('group', { name: /^Monday/ }); assert.equal(await monday.getByRole('radio').count(), 2); await monday.getByRole('radio', { name: /^10:00/ }).check(); await page.getByText(/^Monday,? 6 Jan, 10:00, Store A$/).waitFor()
  await page.keyboard.press('ArrowDown'); await page.getByText(/^Tuesday,? 7 Jan, 09:00, Store A$/).waitFor(); await sound(page, 'visit-days@390'); assert.deepEqual(wrong, []); await ctx.close()
})
test('an opened gift stands on the colour of what is inside, and a partner scent keeps a small picture', { skip }, async () => {
  const { ctx, page, wrong } = await visit(320, 640), s = say(0); let items = [{ name: 'Pagi', qty: 1 }, { name: 'Bara', qty: 2 }, { name: 'Sela', qty: 1 }]
  await page.route('**/shop/gift', r => r.fulfill({ json: { store: 'Senopati', message: 'Salam', recipient: 'Ayu', ready: false, fulfil: 'delivery', address: 'given', open: false, state: 'preparing', items } }))
  const open = async () => { await page.goto(`${x.base}/id/id/gift`); await ready(page); await page.getByLabel(s('gf_code')).fill('ABCD'); await page.getByRole('button', { name: s('gf_open'), exact: true }).click(); await page.getByText('Salam').waitFor() }, ground = () => page.locator('main section[data-field]').first().getAttribute('data-field')
  await open(); assert.equal(await ground(), 'fresh'); assert.equal(await page.locator('main li img[alt]:not([alt=""])').count(), 3); await sound(page, 'gift-three@320')
  items = [{ name: 'Ember 04', qty: 1 }]; await open(); assert.equal(await ground(), 'house'); assert.equal(await page.locator('main li img').count(), 0, 'no Rona bottle for a partner scent'); await sound(page, 'gift-partner@320'); assert.deepEqual(wrong, []); await ctx.close()
})
test('book, find and cancel a store visit in each language', { skip }, async () => {
  for (const [m, code, l, width] of [['ID', 'id/id', 0, 390], ['MY', 'my/ms', 1, 1440], ['MY', 'my/en', 2, 390]] as const) {
    const { ctx, page, wrong } = await visit(width), s = say(l), button = (name: string) => page.getByRole('button', { name, exact: true }); await page.goto(`${x.base}/${code}/visit`); await ready(page); await button(s('vi_book')).click(); await page.locator('#visit-need', { hasText: s('vi_need_slot') }).waitFor(); await page.locator('#visit-namee', { hasText: s('vi_need_name') }).waitFor(); await sound(page, `${code}-visit-error@${width}`)
    await page.locator('main input[type=radio]').first().check(); await page.getByLabel(s('name'), { exact: true }).fill('Example'); await button(s('vi_book')).click(); await page.locator('[data-visit]').waitFor(); await page.getByText(s('vs_confirmed'), { exact: true }).waitFor(); await sound(page, `${code}-visit@${width}`)
    const key = (await page.locator('[data-visit]').textContent())!, b = (await x.rig.db.one('SELECT * FROM booking WHERE token_hash=?', await sha(key.replaceAll('-', ''))))!; assert.equal(b.entity, x.rig.w[m].entity); assert(!page.url().includes(key.slice(0, 4)))
    const [file] = await Promise.all([page.waitForEvent('download'), button(s('vi_cal')).click()]), note = readFileSync(await file.path(), 'utf8'), starts = (await x.rig.db.one('SELECT s.starts FROM booking b JOIN slot s ON s.id=b.slot WHERE b.id=?', b.id))!.starts; assert.equal(file.suggestedFilename(), 'rona-visit.ics'); assert(note.includes('DTSTART:' + new Date(starts).toISOString().slice(0, 16).replace(/[-:]/g, ''))); assert(!note.replaceAll('-', '').includes(key.replaceAll('-', '').slice(0, 8)), 'the key stays out of the calendar'); assert(note.includes('DESCRIPTION:'))
    // The store moves the visit while the page is open: coming back to it shows the new time and says so.
    const slot = (await x.rig.db.one('SELECT * FROM slot WHERE id=?', b.slot))!; x.rig.now = Date.now(); const free = { id: (await x.rig.do(m, 'manager', 'slot.save', { location: slot.location, service: slot.service, starts: slot.starts + 26 * 3600000, langs: slot.langs, operator: slot.operator, capacity: 1 })).id }
    await x.rig.do(m, 'care', 'booking.move', { id: b.id, slot: free.id }); await page.evaluate("document.dispatchEvent(new Event('visibilitychange'))")
    await page.getByRole('status').getByText(s('vi_moved', { x: '|', y: '' }).split('|')[0]!).waitFor(); await sound(page, `${code}-visit-moved@${width}`)
    const other = await visit(width); await other.page.goto(`${x.base}/${code}/visit`); await other.page.locator('summary', { hasText: s('vi_find') }).click(); await other.page.getByLabel(s('vi_key')).fill(key); await other.page.locator('details button[type=submit]').click(); await other.page.locator('[data-visit]').waitFor(); await other.ctx.close()
    // The guest takes the first time back without giving up the visit, and is not told that the store did it.
    const box = page.getByRole('dialog'); await button(s('vi_go')).click(); await box.getByRole('button', { name: s('vi_go'), exact: true }).click(); await box.getByText(s('vi_need_slot'), { exact: true }).waitFor(); await box.locator(`option[value="${b.slot}"]`).waitFor({ state: 'attached' }); await sound(page, `${code}-visit-change@${width}`)
    await box.getByLabel(s('vi_new')).selectOption(b.slot); await box.getByRole('button', { name: s('vi_go'), exact: true }).click(); await box.waitFor({ state: 'detached' }); await page.getByText(s('vi_gone', { y: '|' }).split('|')[0]!).waitFor(); assert.deepEqual(await x.rig.db.one('SELECT slot,state FROM booking WHERE id=?', b.id), { slot: b.slot, state: 'confirmed' })
    await page.getByRole('status').getByText(s('vi_moved', { x: '|', y: '' }).split('|')[0]!).waitFor({ state: 'detached' }); await sound(page, `${code}-visit-changed@${width}`)
    await button(s('vi_cancel')).click(); await page.getByRole('dialog').getByRole('button', { name: s('vi_cancel') }).click(); await page.getByText(s('vs_cancelled'), { exact: true }).waitFor(); assert.equal((await x.rig.db.one('SELECT state FROM booking WHERE id=?', b.id))!.state, 'cancelled'); await x.rig.do(m, 'manager', 'slot.drop', { id: free.id, booked: 0, reason: 'Example over' }); assert.deepEqual(wrong, []); await ctx.close()
  }
})
for (const [m, code, l, width] of [['ID', 'id/id', 0, 390], ['MY', 'my/ms', 1, 390], ['ID', 'id/en', 2, 1440]] as const) test(`nothing makes a buyer stop, guess or scroll back: ${code} at ${width}`, { skip }, async () => {
  const { ctx, page, wrong } = await visit(width, 844), s = say(l), go = (p: string) => page.goto(`${x.base}/${code}/${p}`).then(() => ready(page)), at = (k: string) => `${code}-${k}@${width}`, button = (name: string) => page.getByRole('button', { name, exact: true }), y = () => page.evaluate<number>('Math.round(scrollY)'), rests = async (to: number) => { let n = -1; for (let i = 0; i < 40 && Math.abs(n - to) > 2; i++) { await page.waitForTimeout(100); n = await y() } assert(Math.abs(n - to) <= 2, `at ${n}, was at ${to}`) }
  // Back returns to the same place, also when the page has to load again from the start.
  await go('collection'); await page.evaluate('scrollTo(0, 700)'); await page.waitForTimeout(300); const was = await y(); assert(was > 300); const tile = page.locator('article[data-scent] a').nth(2); await tile.evaluate(e => (e as any).click()); await page.waitForURL('**/scent/**'); assert.equal(await y(), 0); await page.goBack(); await page.waitForURL('**/collection'); await rests(was)
  await page.reload(); await rests(was)
  // Two saved scents are compared from where they were saved, answer beside answer.
  for (const slug of ['pagi', 'sela']) { await page.locator(`article[data-scent=${slug}] button[aria-pressed]`).click(); if (slug === 'pagi') await page.getByText(s('cmp_more')).waitFor() }
  await sound(page, at('collection-saved')); await page.getByRole('link', { name: s('cmp_go', { n: 2 }), exact: true }).click(); const table = page.getByRole('table'); await table.waitFor(); assert.equal(await table.getByRole('columnheader').count(), 3); const cells = table.getByRole('row').nth(1).getByRole('cell'); assert.equal((await cells.nth(0).boundingBox())!.y, (await cells.nth(1).boundingBox())!.y); await sound(page, at('compare-two'))
  // The list goes out as a link. It opens beside the reader's own list and joins it only when they say so.
  await page.evaluate("Object.defineProperty(navigator, 'share', { configurable: true, value: async d => { window.passed = d } })"); await button(s('cmp_share')).click(); const url = await page.evaluate<string>('passed.url'); assert.equal(url, `${x.base}/${code}/compare?s=pagi,sela`)
  const friend = await visit(width, 844), f = friend.page, mine = () => f.evaluate<string>("localStorage.getItem('rona.shortlist.v1')"), press = (n: string) => f.getByRole('button', { name: n, exact: true }).click(); await f.goto(`${x.base}/${code}/scent/ember`); await ready(f); await press(s('shortlist_add')); await until(f, "localStorage.getItem('rona.shortlist.v1') === '[\"ember\"]'")
  await f.goto(url + ',no-such-scent.'); await f.getByRole('heading', { level: 1, name: s('cmp_got') }).waitFor(); assert.equal(await f.getByRole('columnheader').count(), 3); await f.getByText(s('cmp_some', { n: 1 })).waitFor(); assert.equal(await mine(), '["ember"]'); await sound(f, at('compare-shared'))
  await press(s('cmp_keep')); await f.getByRole('heading', { level: 1, name: s('cmp_t'), exact: true }).waitFor(); await f.getByText(s('cmp_kept')).waitFor(); assert.equal(await f.locator('[data-said] a, [data-said] button').count(), 0, 'a message about the list does not lead to the bag'); assert.equal(new URL(f.url()).search, ''); assert.deepEqual(JSON.parse(await mine()).sort(), ['ember', 'pagi', 'sela']); await sound(f, at('compare-kept'))
  await f.goto(`${x.base}/${code}/compare?s=no-such-scent`); await f.getByText(s('cmp_none')).waitFor(); assert.equal(await f.getByRole('columnheader').count(), 4); assert.deepEqual(friend.wrong, []); await friend.ctx.close()
  // A removed product comes back with one press.
  await go('scent/pagi'); await page.locator('form button').first().click(); await go('bag'); await page.getByRole('button', { name: new RegExp('^' + s('remove')) }).click(); await page.getByText(s('bag_empty')).waitFor(); await sound(page, at('bag-empty')); await button(s('undo')).click(); await page.getByRole('link', { name: s('checkout'), exact: true }).waitFor()
  // Pages that wait for an answer do not move when it comes. The order, member and journal pages are measured further down.
  await page.getByRole('link', { name: s('checkout'), exact: true }).click(); await page.locator('button[type=submit]').waitFor()
  // A mistake shows on leaving the field and goes once it is put right.
  await page.getByLabel(s('contact_by')).selectOption('email'); const mail = page.getByLabel(s('email'), { exact: true }); await mail.fill('nope'); await mail.press('Tab'); await page.locator('#co-contacte').waitFor(); assert.equal(await page.getByText(s('fix')).count(), 0); await mail.fill('buyer@example.test'); await page.locator('#co-contacte').waitFor({ state: 'detached' })
  // Enter in a code field checks the code and never sends the order.
  const promo = page.getByLabel(new RegExp('^' + s('promo'))), sent: string[] = []; page.on('request', r => { if (r.url().endsWith('/shop/order')) sent.push(r.url()) }); assert.equal(await promo.isVisible(), false, 'the code fields stay folded'); await page.locator('summary').click(); await promo.fill('NOSUCH'); await promo.press('Enter'); await page.locator('#co-promoe').waitFor(); await sound(page, at('checkout-code')); assert.deepEqual(sent, []); await button(s('code_off')).click(); assert.equal(await promo.inputValue(), ''); await page.locator('button[type=submit]').waitFor()
  // Going back to the bag keeps what was typed.
  await page.getByRole('link', { name: s('co_edit') }).click(); await page.waitForURL('**/bag'); await page.goBack(); await mail.waitFor(); assert.equal(await mail.inputValue(), 'buyer@example.test'); assert(!(await page.evaluate<string>('JSON.stringify([{ ...localStorage }, { ...sessionStorage }, history.state])')).includes('buyer@'))
  await page.locator('button[type=submit]').click(); await page.locator('[data-key]').waitFor(); assert.equal(await page.locator('[data-step]').getAttribute('data-step'), '1'); const secret = (await page.locator('[data-key]').textContent())!.replaceAll('-', ''), o = (await x.rig.db.one('SELECT * FROM orders WHERE lookup_hash=?', await sha(secret)))!
  // On a phone the key comes before the summary, because it is the only way back.
  assert((await page.locator('[data-key]').boundingBox())!.y < (await page.getByRole('heading', { name: s('total'), exact: true }).or(page.getByText(s('summary'), { exact: true })).first().boundingBox())!.y + (width > 1000 ? 9999 : 0))
  x.rig.now = Date.now(); await x.rig.pay(m, o.id, o.total); await x.rig.pick(m, o.id); await page.reload(); const code2 = (await page.locator('main article code').first().textContent())!; await x.rig.do(m, 'cashier', 'order.collect', { code: code2 })
  // Asking for a return: the missing answers are named, then the store has it, and nothing is refunded.
  await page.reload(); await page.locator('summary', { hasText: s('rt_open') }).click(); const form = page.locator('[data-return]'); await form.getByRole('button', { name: s('rt_send') }).click(); await page.locator('#return-reasone').waitFor(); await form.getByRole('link', { name: `${s('rt_why')}: ${s('rt_need')}` }).click(); assert.equal(await page.evaluate('document.activeElement.id'), 'return-reason'); await sound(page, at('return-error'))
  await form.getByLabel(s('rt_why')).selectOption('damaged'); await form.getByLabel(s('rt_seal')).selectOption('opened')
  await form.getByLabel(s('rt_want')).selectOption('other'); const wish = form.getByLabel(s('rt_for')), sela = await wish.locator('optgroup[label=Sela] option').first().getAttribute('value'); await wish.selectOption(sela!); await wish.scrollIntoViewIfNeeded(); await sound(page, at('return-wish'))
  await form.getByRole('button', { name: s('rt_send') }).click(); await page.getByText(s('rt_next')).waitFor(); await page.getByText(new RegExp(s('rt_asked', { x: 'Sela, \\d+ ml' }))).waitFor(); await sound(page, at('return-sent')); assert.equal((await x.rig.db.one("SELECT count(*) n FROM doc WHERE kind='care' AND json_extract(data,'$.order')=?", o.id))!.n, 1); assert.equal((await x.rig.db.one('SELECT count(*) n FROM refund WHERE order_id=?', o.id))!.n, 0)
  await button(s('rt_undo')).click(); await page.getByText(s('rt_undone')).waitFor(); await page.locator('summary', { hasText: s('rt_open') }).waitFor(); assert.equal(await button(s('rt_undo')).count(), 0)
  // The store takes it back: the page says until when it waits, then that it has it, then how much money went back.
  { const sold = (await x.rig.db.one("SELECT h.line,h.lot,h.location FROM hold h WHERE h.order_id=? AND h.state='done'", o.id))!, moved = page.locator('[data-moved]'), r = await x.rig.do(m, 'cashier', 'rma.open', { order: o.id, line: sold.line, qty: 1, reason: 'Damaged', seal: 'opened' }); await page.reload(); await moved.getByText(s('bk_waiting'), { exact: true }).waitFor(); assert((await moved.textContent())!.includes(s('bk_by', { x: '' }).trim().split(' ')[0]!)); await moved.scrollIntoViewIfNeeded(); await sound(page, at('return-waits'))
    await x.rig.do(m, 'cashier', 'rma.receive', { id: r.id, lot: sold.lot, location: sold.location, seal: 'opened' }); for (const who of ['care', 'finance']) x.rig.w[m].who[who]!.stepUp = x.rig.now + 300000; const f = await x.rig.dual(m, 'care', 'finance', 'refund.request', { order: o.id, tender: (await x.rig.db.one('SELECT id FROM tender WHERE order_id=?', o.id))!.id, amount: r.value, rma: r.id, reason: 'Damaged' }); await page.reload(); await moved.getByText(s('bk_received'), { exact: true }).waitFor(); await moved.getByText(s('bk_coming', { x: '' }).trim()).waitFor()
    await x.rig.do(m, 'finance', 'refund.confirm', { id: f.id, outcome: 'confirmed', reference: `BACK-${m}-${l}-${width}` }); const foot = page.locator('[data-buy]').filter({ hasText: s('bk_new', { x: '' }).trim() }), here = page.url(); await page.goto(`${x.base}/${code}`); await ready(page); await foot.waitFor(); assert((await foot.innerText()).includes(o.number)); await sound(page, at('home-paid')); await foot.getByRole('link').click(); await page.waitForURL('**/order**'); await moved.getByText(s('bk_paid', { x: '', y: '|' }).split('|')[0]!.trim()).waitFor(); await page.getByRole('heading', { name: s('bk_t'), exact: true }).waitFor(); await moved.scrollIntoViewIfNeeded(); await sound(page, at('return-paid')); await page.goto(`${x.base}/${code}`); await ready(page); await page.waitForTimeout(1000); assert.equal(await foot.count(), 0); await page.goto(here); await ready(page) }
  // Ordered again: a larger number in the bag stays, and a product that is gone is named.
  const line = o.id && (await x.rig.db.one('SELECT sku,qty FROM order_line WHERE order_id=?', o.id))!; await page.evaluate(`localStorage.setItem('rona.bag.v1', JSON.stringify({ ID: [], MY: [], ${m}: [{ sku: '${line.sku}', qty: ${line.qty + 2} }] }))`)
  await page.route('**/shop/lookup', async r => { const a = await r.fetch(), j = await a.json(); await r.fulfill({ response: a, json: { ...j, lines: [...j.lines, { ...j.lines[0], slug: 'no-longer-sold', name: 'Gone' }] } }) }); await page.reload()
  await button(s('again')).click(); await page.waitForURL('**/bag'); await page.getByText(`${s('sb_kept')} ${s('again_some', { n: 1 })}`).waitFor(); await page.unroute('**/shop/lookup'); assert.equal(JSON.parse(await page.evaluate("localStorage.getItem('rona.bag.v1')"))[m].find((l: any) => l.sku === line.sku).qty, line.qty + 2); await page.getByRole('link', { name: s('checkout'), exact: true }).waitFor()
  // Pages that wait for an answer stand still when it comes.
  await page.addInitScript("window.moved = 0; new PerformanceObserver(l => l.getEntries().forEach(e => { if (!e.hadRecentInput) moved += e.value })).observe({ type: 'layout-shift', buffered: true })")
  // Other tests here publish a new release and approve carriers behind the server's back. Neither is what is measured.
  await page.addInitScript("navigator.serviceWorker.register = () => new Promise(() => {})"); await x.rig.db.batch([x.rig.db.q('DELETE FROM shop_page')])
  // A slow price has to land in the room that was kept for it.
  await page.route('**/shop/quote', async r => { await new Promise(f => setTimeout(f, 300)); await r.continue() })
  for (const p of ['order', 'member', 'journal', 'gift', 'visit', 'help', 'checkout', 'compare']) { await go(p); await page.waitForTimeout(p === 'checkout' ? 900 : 400); const by = await page.evaluate<number>('moved'); assert(by < .05, `${p} moved by ${by}`) }
  assert.deepEqual(wrong, []); await ctx.close()
})
test('bags stay with their country and the language never changes the price', { skip }, async () => {
  const { ctx, page } = await visit(1024); await page.goto(`${x.base}/id/en/scent/pagi`); await ready(page); await page.locator('form button').first().click(); const digits = async () => (await page.locator('form fieldset b').first().textContent())!.replace(/\D/g, ''), was = await digits()
  await page.getByLabel(copy.language[2]).selectOption('1'); await page.waitForURL('**/id/ms/scent/pagi'); assert.equal(await digits(), was); await page.getByLabel(copy.country[1]).selectOption('MY'); await page.waitForURL('**/my/ms/scent/pagi'); await ready(page); assert.notEqual(await digits(), was)
  await page.goto(`${x.base}/my/ms/bag`); await page.getByText(copy.bag_empty[1]).waitFor(); await page.getByText(copy.bag_other[1].replace('{x}', 'Indonesia')).waitFor(); await page.goto(`${x.base}/id/en/bag`); await page.getByRole('link', { name: 'Pagi' }).waitFor(); await ctx.close()
})
test('one visit is enough to open the shop offline, and nothing private is kept', { skip }, async () => {
  const { ctx, page } = await visit(390), s = say(2); await page.goto(`${x.base}/my/en/scent/pagi`); await ready(page); await until(page, "caches.keys().then(async k => k.length === 1 && (await (await caches.open(k[0])).keys()).some(r => /shell-.*js$/.test(r.url)))")
  const held = await page.evaluate<string[]>("caches.keys().then(async k => (await (await caches.open(k[0])).keys()).map(r => new URL(r.url).pathname))"); assert(held.every(p => p === '/' || /^\/(app|assets)\//.test(p)), held.join())
  await ctx.setOffline(true); await page.getByText(s('off_b')).waitFor(); await sound(page, 'my-en-lost@390')
  // Beside an order the notice speaks of the page, not of stock.
  await page.locator('footer').getByRole('link', { name: s('nav_order') }).click(); await page.getByText(s('off_ab')).waitFor(); assert.equal(await page.getByText(s('off_t')).count(), 0); await page.goBack(); await page.getByText(s('off_b')).waitFor(); await page.reload(); await page.getByText(s('e_OFFLINE')).waitFor(); assert.equal(await page.getByText(/RM\s?\d/).count(), 0, 'no old price is shown'); await sound(page, 'my-en-offline@390')
  await ctx.setOffline(false); await page.locator('main h1', { hasText: 'Pagi' }).waitFor(); await page.goto(x.base); await page.waitForURL('**/my/en'); await ctx.close()
})
test('a new release is offered, and only the page that accepts it reloads', { skip }, async () => {
  const { ctx, page } = await visit(390), s = 'A new version is ready'; await page.goto(`${x.base}/id/en/collection`); await ready(page); await until(page, '!!navigator.serviceWorker.controller'); const other = await ctx.newPage(); await other.goto(`${x.base}/id/en/order`); await ready(other); await other.getByLabel(copy.key[2]).fill('half typed')
  await until(page, "caches.keys().then(k => k.length === 1)"); assert.equal(await page.getByText(s).count(), 0); x.swap.set('/sw.js', Buffer.from(readFileSync(import.meta.dirname + '/../web/dist/sw.js', 'utf8').replace(/rona-[0-9a-f]{12}/, 'rona-next')))
  try { await page.evaluate("navigator.serviceWorker.getRegistration().then(r => r.update()).then(() => 1)"); await page.getByText(s).waitFor(); await sound(page, 'id-en-release@390'); await Promise.all([page.waitForEvent('load'), page.getByRole('button', { name: 'Reload', exact: true }).click()]); await ready(page); await until(page, "caches.keys().then(k => k.join() === 'rona-next')"); assert.equal(await page.getByText(s).count(), 0); await other.getByText(s).waitFor(); assert.equal(await other.getByLabel(copy.key[2]).inputValue(), 'half typed') } finally { x.swap.delete('/sw.js'); await ctx.close() }
  // It opens also while the old one still waits for a file that never comes. In this same test, because the tests here run side by side and share one server.
  await held()
})
async function held() {
  const { ctx, page } = await visit(390), s = 'A new version is ready'; await page.goto(`${x.base}/id/en/collection`); await ready(page); await until(page, '!!navigator.serviceWorker.controller'); await until(page, "caches.keys().then(k => k.length === 1)"); const other = await ctx.newPage(); await other.goto(`${x.base}/id/en/order`); await ready(other)
  x.hang.path = '/assets/lost.png'; await other.evaluate("void fetch('/assets/lost.png').catch(() => {})"); x.swap.set('/sw.js', Buffer.from(readFileSync(import.meta.dirname + '/../web/dist/sw.js', 'utf8').replace(/rona-[0-9a-f]{12}/, 'rona-after')))
  try { await page.evaluate("navigator.serviceWorker.getRegistration().then(r => r.update()).then(() => 1)"); await page.getByText(s).waitFor(); await Promise.all([page.waitForEvent('load'), page.getByRole('button', { name: 'Reload', exact: true }).click()]); await ready(page); assert.equal(await page.getByText(s).count(), 0); x.hang.end(); await until(page, "caches.keys().then(k => k.join() === 'rona-after')"); assert.equal(await page.getByText(s).count(), 0, 'not offered twice') } finally { x.swap.delete('/sw.js'); x.hang.end(); await ctx.close() }
}
for (const l of [0, 1, 2]) test(`on a phone the price, the filters and the total are within reach: ${['id', 'ms', 'en'][l]}`, { skip }, async () => {
  const { ctx, page, wrong } = await visit(320, 640), s = say(l), at = `${x.base}/id/${['id', 'ms', 'en'][l]}`; await page.goto(`${at}/collection`); await ready(page); const top = (sel: string) => page.locator(sel).first().evaluate((e: any) => e.getBoundingClientRect().top); assert(await top('[data-scent]') < 640, 'a scent shows without scrolling'); assert(Math.abs(await top('header a') - await top('header a[href$="/bag"]')) < 4, 'the bag stays beside the name')
  const more = page.getByRole('button', { name: s('filters'), exact: true }); assert.equal(await page.getByLabel(s('f_house')).isVisible(), false); await more.click(); assert.equal(await page.getByLabel(s('f_house')).isVisible(), true); await page.getByRole('radio', { name: s('fam_floral'), exact: true }).check(); assert.equal(await more.getAttribute('aria-expanded'), 'true'); await page.waitForURL('**family=floral**'); await sound(page, `filters-${l}@320`)
  await page.goto(`${at}/scent/pagi`); await ready(page); const price = page.locator('[data-price]'); await price.scrollIntoViewIfNeeded(); assert.match((await price.textContent())!, /389/); await sound(page, `product-${l}@320`); await page.locator('form button').first().click(); await page.goto(`${at}/checkout`); const bar = page.getByRole('button', { name: s('see_sum') }); await bar.waitFor(); const box = (await bar.boundingBox())!; assert(box.y + box.height <= 640, 'the total is in view'); await sound(page, `total-${l}@320`)
  // Whatever takes the focus is on the screen.
  await page.locator('summary').click();
  for (const f of await page.locator('form :is(input,select,textarea):enabled').all()) { await f.focus(); const b = (await f.boundingBox())!; assert(b.y >= 0 && b.y + b.height <= 641, `hidden field at ${b.y}`) }
  await bar.click(); assert.equal(await page.evaluate('document.activeElement.id'), 'sum'); await page.locator('button[type=submit]').waitFor(); assert.deepEqual(wrong, []); await ctx.close()
})
test('the finder shows the closest scent while the questions are answered, on a phone and beside them on a computer', { skip }, async () => {
  for (const l of [0, 1, 2]) for (const width of [320, 1280]) {
    const { ctx, page, wrong } = await visit(width, 800), s = say(l); await page.goto(`${x.base}/id/${['id', 'ms', 'en'][l]}/finder`); await ready(page); const all = await page.locator('[data-scent]').count(), bar = page.locator('[data-buy]'), match = page.locator('section[data-scent]'); assert.equal(await bar.count(), 0); await sound(page, `finder-${l}@${width}`)
    await page.getByRole('radio', { name: s('fam_fresh'), exact: true }).check(); await match.getByRole('heading', { name: new RegExp('Pagi$', 'i') }).waitFor(); assert.equal(await match.getAttribute('data-scent'), 'pagi'); assert.equal(await page.locator('[data-scent]').count(), all, 'every scent is still offered once')
    if (width < 1024) { const b = (await bar.boundingBox())!; assert(b.y > 0 && b.y + b.height <= 801, 'the answer is on the screen'); await bar.getByRole('button', { name: s('quiz_see'), exact: true }).click(); assert.equal(await page.evaluate('document.activeElement.id'), 'match'); await until(page, "document.querySelector('#match').getBoundingClientRect().top < 400") } else { assert.equal(await bar.isVisible(), false); assert((await match.boundingBox())!.y < 300) }
    await sound(page, `finder-match-${l}@${width}`)
    // One disliked note takes the scent off the first place. Two scents that fit equally well are both named.
    await page.getByRole('checkbox').nth(0).focus(); const first = ['Teh hijau', 'Teh hijau', 'Green tea'][l]!; await page.getByRole('checkbox', { name: first, exact: true }).check(); await until(page, "document.querySelector('section[data-scent]').dataset.scent !== 'pagi'"); await match.getByText(s('quiz_tie').slice(0, 8)).waitFor()
    await page.getByRole('button', { name: s('reset') }).click(); assert.equal(await match.count(), 0); assert.deepEqual(wrong, []); await ctx.close()
  }
})
test('the buying bar waits until the real button has gone off the top, and covers no choice', { skip }, async () => {
  for (const [width, slug] of [[390, 'pagi'], [390, 'ember'], [768, 'pagi']] as const) {
    const { ctx, page, wrong } = await visit(width, 844); await page.goto(`${x.base}/id/en/scent/${slug}`); await ready(page); const bar = page.locator('[data-buy] button'), add = page.locator('form').getByRole('button', { name: /^Add to bag/ })
    // `at` is where the bottom edge of the real button stands on the screen.
    const at = (y: number) => add.evaluate((e: any, to: number) => { const w = e.ownerDocument.defaultView; w.scrollTo({ top: w.scrollY + e.getBoundingClientRect().bottom - to, behavior: 'instant' }) }, y), shown = async (want: boolean, why: string) => { await until(page, `!!document.querySelector('[data-buy]') === ${want}`); await page.waitForTimeout(250); assert.equal(await bar.count() > 0 && await bar.isVisible(), want, why) }
    await shown(false, 'not at the top'); await at(1000); await shown(false, 'not while the button is still below'); await at(400); await shown(false, 'not while the button is on screen'); await at(-20); await shown(true, 'once it has gone')
    const at0 = (await page.locator('[data-buy]').boundingBox())!; assert(at0.y > 0 && at0.y + at0.height <= 845, 'the bar is on the screen'); await page.evaluate('scrollTo(0, document.body.scrollHeight)'); await shown(true, 'still at the end')
    assert.deepEqual(await page.evaluate(`(() => { const b = document.querySelector('[data-buy]').getBoundingClientRect(); return [...document.querySelectorAll('main :is(a,button,input,select)')].filter(e => !e.closest('[data-buy]')).filter(e => { const r = e.getBoundingClientRect(); return r.height && r.bottom > b.top && r.top < b.bottom }).map(e => e.textContent) })()`), [])
    await page.evaluate('scrollTo(0, 0)'); await shown(false, 'gone again after a jump to the top'); assert.deepEqual(wrong, []); await ctx.close()
  }
})
test('the opening scent changes by key, tab and swipe, and never by itself', { skip }, async () => {
  const { ctx, page, wrong } = await visit(390); await page.goto(`${x.base}/id/en`); await ready(page); const tab = (n: string) => page.getByRole('tab', { name: n, exact: true }), chosen = () => page.locator('[role=tab][aria-selected=true]').textContent(), ground = () => page.locator('main section[data-field]').first().getAttribute('data-field')
  assert.equal(await chosen(), 'Pagi'); await tab('Pagi').focus(); await page.keyboard.press('ArrowRight'); assert.equal(await chosen(), 'Sela'); assert.equal(await page.evaluate('document.activeElement.id'), 'tab-sela'); assert.equal(await ground(), 'floral'); await sound(page, 'home-sela@390')
  await tab('Bara').click(); assert.equal(await ground(), 'woody'); await page.getByRole('button', { name: /^Add to bag: Bara/ }).waitFor(); await sound(page, 'home-bara@390'); const box = (await page.locator('main section > div').first().boundingBox())!
  await page.mouse.move(box.x + 100, box.y + 100); await page.mouse.down(); await page.mouse.move(box.x + 220, box.y + 100); await page.mouse.up(); assert.equal(await chosen(), 'Sela'); await page.waitForTimeout(1500); assert.equal(await chosen(), 'Sela'); assert.deepEqual(wrong, []); await ctx.close()
})
test('the first picture starts, on its own colour, before a slow catalogue answers', { skip }, async () => {
  for (const [path, file, ground] of [['', 'bottle-fresh', 'rgb(230, 198, 92)'], ['my/ms/scent/bara', 'bottle-woody', 'rgb(63, 18, 16)']] as const) {
    const { ctx, page, wrong } = await visit(390); let answered = 0, picture = 0; page.on('request', r => { if (r.url().includes(file)) picture ||= Date.now() })
    await page.addInitScript("window.moved = 0; window.what = []; new PerformanceObserver(l => l.getEntries().forEach(e => { moved += e.value; what.push(Math.round(e.startTime) + ' ' + e.value.toFixed(3) + ' ' + e.sources.map(s => (s.node?.outerHTML ?? s.node?.data ?? '').slice(0, 80) + ' ' + [s.previousRect.y, s.previousRect.height, s.currentRect.y, s.currentRect.height].map(Math.round)).join(' | ')) })).observe({ type: 'layout-shift', buffered: true })")
    await page.route('**/shop/catalogue**', async r => { await new Promise(f => setTimeout(f, 1500)); answered = Date.now(); await r.continue() }); await page.goto(`${x.base}/${path}`, { waitUntil: 'commit' }); await page.getByRole('status').first().waitFor()
    assert.equal(answered, 0, 'still waiting for the catalogue'); assert.equal(await page.evaluate('getComputedStyle(document.documentElement).backgroundColor'), ground); await sound(page, `waiting-${file}@390`)
    if (shots) { await page.waitForTimeout(200); await page.evaluate('window.moved = 0; window.what = []') } // Taking a picture of the whole page shrinks the window for a moment, which counts as a jump.
    await ready(page); assert(picture > 0 && picture < answered - 500, `picture ${picture}, catalogue ${answered}`); assert.equal(await page.evaluate('document.documentElement.dataset.field ?? ""'), ''); assert(await page.evaluate<number>('window.moved') < 0.02, 'jumped: ' + await page.evaluate('what.join()')); assert.deepEqual(wrong, []); await ctx.close()
  }
})
for (const [code, width] of [['id/id', 390], ['my/ms', 390], ['id/en', 390], ['id/en', 360], ['my/ms', 360], ['id/en', 820], ['my/en', 1440]] as const) test(`the bottle stands before the catalogue answers and the page takes over in the same place: ${code} at ${width}`, { skip }, async () => {
  for (const path of ['', ...(width < 1024 ? ['/scent/sela'] : [])]) {
    const { ctx, page, wrong } = await visit(width, 844); let answered = false; await page.addInitScript("window.moved = 0; window.what = []; new PerformanceObserver(l => l.getEntries().forEach(e => { moved += e.value; what.push(Math.round(e.startTime), e.value, ...e.sources.map(s => [(s.node?.outerHTML ?? s.node?.data ?? '').slice(0, 60), s.previousRect.y, s.previousRect.height, s.currentRect.y, s.currentRect.height].join())) })).observe({ type: 'layout-shift', buffered: true })")
    await page.route('**/shop/catalogue**', async r => { await new Promise(f => setTimeout(f, 1800)); answered = true; await r.continue() }); await page.goto(`${x.base}/${code}${path}`, { waitUntil: 'commit' })
    const box = (sel: string) => page.evaluate<number[]>(`[...document.querySelectorAll('${sel}')].slice(0, 1).flatMap(e => { const r = e.getBoundingClientRect(); return [r.x, r.y, r.width, r.height].map(Math.round) })`)
    await page.locator('#early img').evaluate(async (i: any) => { await i.decode(); await Promise.all(i.ownerDocument.getAnimations().map((a: any) => a.finished)) }); const bottle = await box('#early img'), word = await box('#early p'), stage = await box('#early'); assert.equal(answered, false); assert.equal(await page.locator('#early').getAttribute('aria-hidden'), 'true')
    await ready(page); await page.locator('#early').waitFor({ state: 'detached' }); const near = (a: number[], b: number[], what: string) => assert(a.length === 4 && a.every((v, i) => Math.abs(v - b[i]!) <= 1), `${what} ${a} then ${b}`)
    near(bottle, await box('main section img'), 'bottle'); near(word, await box(path ? 'main h1' : 'main section p[aria-hidden]'), 'word'); near(stage.slice(0, 2).concat(0, 0), (await box('main section')).slice(0, 2).concat(0, 0), 'stage')
    assert(await page.evaluate<number>('moved') < .02, await page.evaluate<string>('what.join(" | ")')); assert.deepEqual(wrong, []); await ctx.close()
  }
})
test('an early picture leaves when the page shows something else or is touched', { skip }, async () => {
  const { ctx, page } = await visit(390); await page.goto(`${x.base}/id/en/scent/pagi`); await ready(page); await page.locator('#early').waitFor({ state: 'detached' })
  await page.route('**/shop/catalogue**', async r => { const a = await r.fetch(), b = await a.json(); await r.fulfill({ response: a, json: { ...b, items: b.items.filter((i: any) => i.slug !== 'pagi') } }) })
  await page.goto(`${x.base}/id/en`); await ready(page); assert.equal(await page.locator('#early').count(), 0); assert.equal(await page.locator('main section[data-field]').first().getAttribute('data-field'), 'floral'); await page.goto(`${x.base}/id/en/scent/pagi`); await ready(page); assert.equal(await page.locator('#early').count(), 0); await ctx.close()
  // A tab opened in the background gets no frames until it is looked at. The drawing must not arrive on top of a finished page.
  const later = await visit(390); await later.page.addInitScript("window.held = []; const raf = requestAnimationFrame.bind(window); window.requestAnimationFrame = f => held ? held.push(f) : raf(f); window.show = () => { const all = held; held = null; all.forEach(f => raf(f)) }"); await later.page.goto(`${x.base}/id/en`); await ready(later.page); await later.page.evaluate('show()'); await later.page.waitForTimeout(300); assert.equal(await later.page.locator('#early').count(), 0); await later.ctx.close()
})
test('the first picture is asked for early and loaded once', { skip }, async () => {
  for (const [path, file] of [['id/en', 'bottle-fresh'], ['my/ms/scent/sela', 'bottle-floral']] as const) {
    const { ctx, page, wrong } = await visit(390), seen: string[] = []; page.on('request', r => { if (r.serviceWorker()) return; seen.push(new URL(r.url()).pathname) }); await page.goto(`${x.base}/${path}`); await ready(page); await page.locator('main img').first().evaluate(async (i: any) => i.decode())
    // The page's own picture may ask again once the service worker is in charge. The browser then answers from its cache.
    assert(seen.some(u => u.includes(file))); assert.equal(await page.evaluate(`performance.getEntriesByType('resource').filter(r => r.name.includes('${file}') && r.transferSize > 0).length`), 1, seen.join(' ')); assert.equal(seen.filter(u => u.endsWith('/shop/catalogue')).length, 1); assert.deepEqual(wrong, []); await ctx.close()
  }
})
test('the home screen button appears only when the browser offers it', { skip }, async () => {
  const { ctx, page } = await visit(390); await page.goto(`${x.base}/id/id`); await ready(page); const add = page.getByRole('button', { name: copy.home_add[0] }); assert.equal(await add.count(), 0)
  await page.evaluate("dispatchEvent(Object.assign(new Event('beforeinstallprompt', { cancelable: true }), { prompt: async () => { window.asked = true; return { outcome: 'accepted' } } }))"); await add.click(); assert.equal(await page.evaluate('window.asked'), true); await add.waitFor({ state: 'detached' }); await ctx.close()
})
test('the finder, filters and dialogs work from the keyboard, and losing the network says so', { skip }, async () => {
  const { ctx, page, wrong } = await visit(1280); await page.goto(`${x.base}/id/en/collection`); await ready(page); await page.keyboard.press('Tab'); await page.keyboard.press('Enter'); assert.equal(await page.evaluate('document.activeElement.id'), 'main')
  await page.keyboard.press('Tab'); await page.keyboard.press('Tab'); await page.keyboard.type('jasmin'); await page.waitForURL('**/collection?q=jasmin'); await page.locator('[data-scent=sela]').waitFor(); await until(page, "document.querySelectorAll('[data-scent]').length === 1"); assert.equal(await page.locator('[data-scent]').count(), 1); await page.reload(); await page.locator('[data-scent=sela]').waitFor(); assert.equal(await page.locator('[data-scent]').count(), 1)
  await page.goto(`${x.base}/id/en/finder`); await ready(page); await page.locator('input[name=warmth]').first().focus(); await page.keyboard.press('ArrowDown'); await page.getByRole('heading', { name: copy.quiz_out[2] }).waitFor(); assert(!page.url().includes('?'), 'answers stay out of the address')
  await page.goto(`${x.base}/id/en/order`); await page.getByRole('button', { name: copy.forget[2] }).focus(); await page.keyboard.press('Enter'); await page.getByRole('dialog').waitFor(); await page.keyboard.press('Escape'); await page.getByRole('dialog').waitFor({ state: 'hidden' }); assert.equal(await page.evaluate('document.activeElement.textContent'), copy.forget[2])
  await ctx.setOffline(true); await page.getByLabel(copy.key[2]).fill('A'.repeat(40)); await page.getByRole('button', { name: copy.key_open[2] }).click(); await page.getByText(copy.e_OFFLINE[2]).waitFor(); assert.deepEqual(wrong, []); await ctx.close()
})
})
for (const [l, where, width] of [[0, 'id/id', 390], [1, 'my/ms', 390], [2, 'id/en', 768], [2, 'id/en', 1024], [1, 'my/ms', 1280], [0, 'id/id', 1280]] as const) test(`the collection by occasion, ${where} at ${width}`, { skip }, async () => {
  const { ctx, page, wrong } = await visit(width), s = say(l)
  // With a review there is one more way to sort, and it has to fit too.
  await page.route('**/shop/catalogue*', async q => { const r = await q.fetch(), c: any = await r.json(); c.items[0].rated = { average: 4.5, n: 2 }; await q.fulfill({ response: r, json: c }) })
  await page.goto(`${x.base}/${where}/collection`); await ready(page); await page.locator('option[value=rated]').waitFor({ state: 'attached' }); const found = page.locator('main p[role=status]').first(), all = await found.innerText()
  if (width < 768) await page.getByRole('button', { name: s('filters') }).click()
  // A brand can have a name of any length. Every other choice is read in full.
  await page.getByLabel(s('occasion'), { exact: true }).selectOption({ label: s('occ_evening') }); await page.waitForURL('**/collection?occasion=evening'); const off = page.getByRole('button', { name: s('drop', { x: s('occ_evening') }) }); await off.waitFor()
  await page.locator('main p[role=status]').filter({ hasNotText: all }).first().waitFor(); const some = await found.innerText(), n = (x: string) => Number(x.match(/\d+/)![0]); assert(n(some) > 0 && n(some) < n(all), `${some} of ${all}`); const cut = await page.evaluate<string[]>(`[...document.querySelectorAll('#filters select')].slice(1).flatMap(e => { const has = e.offsetWidth; e.style.width = 'max-content'; const wants = e.offsetWidth; e.style.width = ''; return has < wants - 8 ? [e.options[1].text + ': ' + has + ' of ' + wants] : [] })`); assert.deepEqual(cut, [], 'a choice is cut off');
  await page.evaluate('scrollTo(0, 0)'); await sound(page, `occasion-${where}-${width}`)
  await page.reload(); await ready(page); await page.getByText(some, { exact: true }).first().waitFor(); await off.click(); await page.waitForURL(/collection$/); await page.getByText(all, { exact: true }).first().waitFor(); assert.deepEqual(wrong, []); await ctx.close()
})

for (const [where, l, width] of [['id/id', 0, 390], ['my/ms', 1, 320], ['id/en', 2, 1440]] as const) test(`R049 a bag goes out as a link and joins another bag only when asked: ${where}`, { skip }, async () => {
  const { ctx, page, wrong } = await visit(width), s = say(l), at = (n: string) => `${where.replace('/', '-')}-${n}@${width}`, m = where.startsWith('id') ? 'ID' : 'MY', sku = x.rig.w[m].sku, bag = (p: Page) => p.evaluate<string>("localStorage.getItem('rona.bag.v1')")
  const fill = (p: Page, lines: object[]) => p.addInitScript(`if (!sessionStorage.filled) { sessionStorage.filled = 1; localStorage.setItem('rona.bag.v1', ${JSON.stringify(JSON.stringify({ ID: [], MY: [], [m]: lines }))}) }`)
  await fill(page, [{ sku: sku.S01, qty: 2 }, { sku: sku.S02, qty: 1 }]); await page.goto(`${x.base}/${where}/bag`); await ready(page)
  await page.evaluate("Object.defineProperty(navigator, 'share', { configurable: true, value: async d => { window.passed = d } })"); await page.getByRole('button', { name: s('sb_send'), exact: true }).click(); const url = await page.evaluate<string>('passed.url'); assert.equal(url, `${x.base}/${where}/bag?b=${sku.S01}.2,${sku.S02}.1`); await sound(page, at('bag-send'))
  const friend = await visit(width), f = friend.page; await fill(f, [{ sku: sku.S02, qty: 3 }]); await f.goto(url + ',sk_gone.1.'); await f.getByRole('heading', { level: 1, name: s('sb_t') }).waitFor(); await f.getByText(s('sb_some', { n: 1 })).waitFor(); assert.equal(await f.getByRole('list', { name: s('sb_t') }).getByRole('listitem').count(), 2); assert.deepEqual(JSON.parse(await bag(f))[m], [{ sku: sku.S02, qty: 3 }], 'nothing is added by looking'); await sound(f, at('bag-sent'))
  await f.getByRole('button', { name: s('sb_keep'), exact: true }).click(); await f.getByRole('heading', { level: 1, name: s('bag_t'), exact: true }).waitFor(); await f.getByText(s('sb_kept')).waitFor(); assert.equal(new URL(f.url()).search, ''); assert.deepEqual(JSON.parse(await bag(f))[m], [{ sku: sku.S02, qty: 3 }, { sku: sku.S01, qty: 2 }])
  await f.getByRole('button', { name: s('undo'), exact: true }).click(); await until(f, `JSON.parse(localStorage.getItem('rona.bag.v1')).${m}.length === 1`)
  await f.goto(`${x.base}/${where}/bag?b=sk_gone.1`); await f.getByText(s('sb_none')).waitFor(); await f.getByRole('link', { name: s('sb_mine'), exact: true }).click(); await f.getByRole('heading', { level: 1, name: s('bag_t'), exact: true }).waitFor(); assert.deepEqual([...wrong, ...friend.wrong], []); await ctx.close(); await friend.ctx.close()
})
test('with two orders on the device the front page opens the one it names', { skip }, async () => {
  const { ctx, page, wrong } = await visit(390), s = say(2), w = x.rig.w.MY, keys: string[] = [], numbers: string[] = []; x.rig.now = Date.now()
  for (const k of ['A', 'B']) { const key = k.repeat(40), b = await x.rig.web('MY', [{ sku: w.sku.S01, qty: 1 }], {}, { secret: key, name: 'Dewi', contact: `two${k}@example.com`, contact_kind: 'email' }); keys.push(key); numbers.push((await x.rig.db.one('SELECT number FROM orders WHERE id=?', b.o.id))!.number) }
  await page.goto(`${x.base}/my/en`); await page.evaluate(v => (globalThis as any).localStorage.setItem('rona.keys.v1', v), JSON.stringify(keys.map((key, i) => ({ key, market: 'MY', at: 1000 + i })))); const post = (path: string, body: Record<string, unknown>) => page.evaluate(async ([to, b]) => (await fetch('/api/v1/shop/' + to, { method: 'POST', headers: { 'content-type': 'application/json', 'x-rona': '1' }, body: b })).ok, [path, JSON.stringify(body)] as const)
  // The older order has an answer, the newer one still has to be paid.
  assert(await post('profile', { secret: keys[0], action: 'ask', topic: 'order', note: 'When is it ready?' })); const ask = (await x.rig.db.one("SELECT d.id FROM doc d JOIN orders o ON o.customer=json_extract(d.data,'$.customer') WHERE d.kind='care' AND o.number=? AND o.entity=?", numbers[0], w.entity))!.id; await x.rig.do('MY', 'care', 'care.answer', { id: ask, answer: 'Ready at noon.' })
  await page.reload(); await page.getByText(`${s('or_wait')} ${numbers[0]}`).waitFor(); await page.getByRole('link', { name: s('q_read'), exact: true }).click(); await page.getByText('Ready at noon.').waitFor(); assert.equal(new URL(page.url()).search, '?n=2')
  // Once read, the unpaid order takes its place. When that one is cancelled, the older one is meant again.
  await page.goto(`${x.base}/my/en`); await page.getByText(new RegExp(`${s('or_wait')} ${numbers[1]}`)).waitFor(); await page.getByRole('link', { name: s('or_see'), exact: true }).click(); await page.getByText(new RegExp(numbers[1]!)).first().waitFor(); assert(await post('cancel', { secret: keys[1] }))
  await page.goto(`${x.base}/my/en`); await page.getByText(new RegExp(`${s('or_wait')} ${numbers[0]}`)).waitFor(); await page.getByRole('link', { name: s('or_see'), exact: true }).click(); await page.locator('[data-key]').waitFor(); assert.equal((await page.locator('[data-key]').textContent())!.replaceAll('-', ''), keys[0]); assert.deepEqual(wrong, []); await ctx.close()
})
for (const [m, l, width] of [['ID', 0, 390], ['MY', 1, 1440], ['MY', 2, 390], ['ID', 0, 320], ['MY', 1, 320]] as const) test(`${m} ${l} ${width}: a visitor asks about a perfume, reads the answer and deletes both`, { skip }, async () => {
  const { ctx, page, wrong } = await visit(width), s = say(l), code = `${m.toLowerCase()}/${['id', 'ms', 'en'][l]}`, words = `Example question ${m}${l}${width}`, at = (name: string) => `${m.toLowerCase()}-${['id', 'ms', 'en'][l]}-${name}-${width}`
  // All tests come from one address, which can ask ten times in ten minutes.
  await x.rig.db.batch([x.rig.db.q("DELETE FROM throttle WHERE k LIKE 'ask:%'")])
  await page.goto(`${x.base}/${code}/scent/pagi`); await ready(page); const send = page.getByRole('button', { name: s('send'), exact: true }), field = page.getByLabel(s('question'), { exact: true }); assert(await send.isDisabled())
  await field.fill('a@b.example'); await send.click(); await page.getByText(s('e_ASK_CONTACT')).waitFor(); assert.equal(await field.inputValue(), 'a@b.example', 'the words stay in the field'); await field.fill(words); await send.click(); await page.locator('li').getByText(words, { exact: true }).waitFor(); assert.equal(await field.inputValue(), ''); await sound(page, at('ask'))
  assert(!page.url().includes('?')); const id = (await x.rig.db.one("SELECT id FROM doc WHERE json_extract(data,'$.note')=?", `Pagi: ${words}`))!.id; x.rig.now = Date.now(); await x.rig.do(m, 'care', 'care.answer', { id, answer: 'Example answer from the store, long enough to run over two lines on a phone.' })
  // The front page says so once and leads to the answer.
  await page.goto(`${x.base}/${code}`); await page.getByText(s('qa_about', { x: 'Pagi' }), { exact: true }).waitFor(); await page.getByRole('link', { name: s('q_read'), exact: true }).click(); await page.getByText('Example answer from the store').waitFor()
  await until(page, `document.activeElement.textContent === ${JSON.stringify(s('qa_t', { x: 'Pagi' }))}`); assert(await page.getByText('Example answer from the store').isVisible()); await sound(page, at('ask-answer')); await page.goto(`${x.base}/${code}`); await ready(page); await page.waitForTimeout(500); assert.equal(await page.getByText(s('q_new'), { exact: true }).count(), 0)
  // Another perfume does not show it, and once deleted it is gone here and in the store.
  await page.goto(`${x.base}/${code}/scent/sela`); await field.waitFor(); await page.waitForTimeout(300); assert.equal(await page.locator('li').getByText(words, { exact: true }).count(), 0)
  await page.goto(`${x.base}/${code}/scent/pagi`); await page.getByRole('button', { name: s('qa_drop'), exact: true }).click(); await page.getByText(s('qa_gone')).waitFor(); assert.equal(await page.locator('li').getByText(words, { exact: true }).count(), 0); assert.equal(await page.evaluate("localStorage.getItem('rona.asks.v1')"), null); assert.equal(JSON.parse((await x.rig.db.one('SELECT data FROM doc WHERE id=?', id))!.data).note, '-'); assert.deepEqual(wrong, []); await ctx.close()
})
test('ten questions fill the device, and one that the store no longer keeps gives its place back', { skip }, async () => {
  const { ctx, page, wrong } = await visit(390), s = say(2), keys = [...'23456789AB'].map(c => c.repeat(40)); x.rig.now = Date.now()
  await page.goto(`${x.base}/my/en`); await ready(page); await page.evaluate(v => (globalThis as any).localStorage.setItem('rona.asks.v1', v), JSON.stringify(keys.map((key, i) => ({ key, market: 'MY', slug: i ? 'sela' : 'pagi' }))))
  const pub = await import('../server/public.ts'); for (const [i, secret] of keys.entries()) if (i !== 9) await pub.ask(x.rig.env, { market: 'MY', location: x.rig.w.MY.store, slug: i ? 'sela' : 'pagi', note: 'Question ' + i, lang: 2, secret }, '8.8.8.' + i, x.rig.now)
  await page.goto(`${x.base}/my/en/scent/pagi`); await page.getByText(s('qa_full')).waitFor(); await page.getByText('Question 0', { exact: true }).waitFor(); assert.equal(await page.getByRole('button', { name: s('send'), exact: true }).count(), 0); await sound(page, 'my-en-ask-full-390')
  await page.getByRole('listitem').getByRole('link', { name: 'Sela', exact: true }).first().click(); await page.getByText('Question 8', { exact: true }).waitFor(); await page.getByLabel(s('question'), { exact: true }).waitFor(); assert.equal(JSON.parse(await page.evaluate<string>("localStorage.getItem('rona.asks.v1')")).length, 9); assert.equal(await page.getByRole('button', { name: s('qa_drop'), exact: true }).count(), 8); assert.deepEqual(wrong, []); await ctx.close()
})
for (const [m, l, width] of [['ID', 0, 320], ['MY', 1, 390], ['MY', 2, 1440]] as const) test(`${m} ${l} ${width}: a common question opens on the page of a perfume`, { skip }, async () => {
  const { ctx, page, wrong } = await visit(width), s = say(l), scent = (await x.rig.db.one("SELECT id FROM scent WHERE entity=? AND slug='sela'", x.rig.w[m].entity))!.id, last = `${m}${l}`, q = [`Contoh pertanyaan yang cukup panjang untuk dua baris, ${last}?`, `Contoh soalan yang cukup panjang untuk dua baris, ${last}?`, `An example question that is long enough for two lines, ${last}?`], a = [`Contoh jawaban ${last}.`, `Contoh jawapan ${last}.`, `An example answer ${last}.`]
  x.rig.now = Date.now(); for (const [subject, tail] of [[scent, ''], ['', ' (2)']] as const) { const d = await x.rig.do(m, 'care', 'doc.save', { kind: 'common', subject, data: { question_id: q[0] + tail, question_ms: q[1] + tail, question_en: q[2] + tail, answer_id: a[0] + tail, answer_ms: a[1] + tail, answer_en: a[2] + tail } }); await x.rig.do(m, 'care', 'doc.move', { id: d.id, rev: 1, to: 'review', reason: 'Please read' }); await x.rig.do(m, 'manager', 'doc.move', { id: d.id, rev: 1, to: 'approved', reason: 'Read' }) }
  const code = `${m.toLowerCase()}/${['id', 'ms', 'en'][l]}`; await page.goto(`${x.base}/${code}/scent/sela`); await page.getByRole('heading', { name: s('common_t'), exact: true }).waitFor(); const row = page.locator('summary').getByText(q[l]!, { exact: true }), answer = page.getByText(a[l]!, { exact: true }).first(); assert(!await answer.isVisible())
  await page.locator('summary', { hasText: q[l]! }).first().focus(); await page.keyboard.press('Enter'); await answer.waitFor(); assert.equal(await row.count(), 1); await sound(page, `${m.toLowerCase()}-${['id', 'ms', 'en'][l]}-common-${width}`)
  await page.goto(`${x.base}/${code}/scent/pagi`); await page.locator('summary', { hasText: q[l]! + ' (2)' }).waitFor(); assert.equal(await row.count(), 0); assert.deepEqual(wrong, []); await ctx.close()
})
for (const [m, l, width] of [['ID', 0, 320], ['MY', 1, 390], ['MY', 2, 1440]] as const) test(`${m} ${l} ${width}: the help page says how goods arrive and answers common questions`, { skip }, async () => {
  const { ctx, page, wrong } = await visit(width), s = say(l), code = `${m.toLowerCase()}/${['id', 'ms', 'en'][l]}`, q = ['Contoh soal bantuan?', 'Contoh soalan bantuan?', 'An example help question?']; x.rig.now = Date.now()
  const d = await x.rig.do(m, 'care', 'doc.save', { kind: 'common', subject: '', data: { question_id: `${q[0]} ${m}${l}`, question_ms: `${q[1]} ${m}${l}`, question_en: `${q[2]} ${m}${l}`, answer_id: 'Contoh jawaban bantuan.', answer_ms: 'Contoh jawapan bantuan.', answer_en: 'An example help answer.' } }); await x.rig.do(m, 'care', 'doc.move', { id: d.id, rev: 1, to: 'review', reason: 'Please read' }); await x.rig.do(m, 'manager', 'doc.move', { id: d.id, rev: 1, to: 'approved', reason: 'Read' })
  await page.goto(`${x.base}/${code}`); await ready(page); await page.locator('footer').getByRole('link', { name: s('help_t'), exact: true }).click(); await page.waitForURL(`**/${code}/help`); await page.getByRole('heading', { level: 1, name: s('help_t'), exact: true }).waitFor()
  // Delivery reads as in checkout: only what is approved, with its price.
  const list = JSON.parse(await (await ctx.request.get(`${x.base}/api/v1/shop/catalogue?market=${m}`)).text()); assert.equal(await page.locator('main li b', { hasText: s('delivery') }).count(), list.lanes.length); assert.equal(await page.getByText(s('help_none'), { exact: true }).count(), list.lanes.length ? 0 : 1); for (const at of list.stores) assert(await page.locator('main li', { hasText: at.name }).count())
  await page.locator('summary', { hasText: `${q[l]} ${m}${l}` }).click(); await page.getByText(['Contoh jawaban bantuan.', 'Contoh jawapan bantuan.', 'An example help answer.'][l]!, { exact: true }).first().waitFor({ state: 'attached' }); await sound(page, `${m.toLowerCase()}-${['id', 'ms', 'en'][l]}-help-${width}`); assert.deepEqual(wrong, []); await ctx.close()
})
for (const [m, l, width] of [['ID', 0, 320], ['MY', 1, 390], ['MY', 2, 1440]] as const) test(`${m} ${l} ${width}: a product leaves the bag for later and comes back`, { skip }, async () => {
  const { ctx, page, wrong } = await visit(width), s = say(l), w = x.rig.w[m], code = `${m.toLowerCase()}/${['id', 'ms', 'en'][l]}`, at = (n: string) => `${m.toLowerCase()}-${['id', 'ms', 'en'][l]}-${n}-${width}`, bag = async () => JSON.parse(await page.evaluate<string>("JSON.stringify([localStorage.getItem('rona.bag.v1'), localStorage.getItem('rona.later.v1')])")).map((v: string | null) => (v ? JSON.parse(v)[m] : []).map((r: any) => [r.sku, r.qty]))
  await page.goto(`${x.base}/${code}`); await ready(page); await page.evaluate(v => (globalThis as any).localStorage.setItem('rona.bag.v1', v), JSON.stringify({ ID: [], MY: [], [m]: [{ sku: w.sku.S01, qty: 2 }, { sku: w.sku.S02, qty: 1 }] })); await page.goto(`${x.base}/${code}/bag`)
  const put = page.getByRole('button', { name: s('la_put') }), later = page.getByRole('region', { name: s('la_t'), exact: true }); await put.first().waitFor(); assert.equal(await later.count(), 0); await put.first().click(); await later.waitFor(); assert.deepEqual(await bag(), [[[w.sku.S02, 1]], [[w.sku.S01, 2]]]); assert.equal(await page.evaluate('document.activeElement.id'), 'main'); await sound(page, at('later'))
  // Undo puts both sides back, and what is kept stays after a reload without going to checkout.
  await page.getByRole('button', { name: s('undo'), exact: true }).click(); await later.waitFor({ state: 'detached' }); assert.deepEqual((await bag())[1], []); await put.first().click(); await later.waitFor(); await put.first().click(); await until(page, "!localStorage.getItem('rona.bag.v1')"); await page.reload(); await later.getByRole('listitem').nth(1).waitFor(); assert.equal(await page.getByRole('link', { name: s('checkout'), exact: true }).count(), 0); await sound(page, at('later-only'))
  // Both products changed in price since: one is said to cost less, the other more.
  const kept = JSON.parse(await page.evaluate<string>("localStorage.getItem('rona.was.v1')")), by = m === 'ID' ? 10000 : 1000; assert.deepEqual(Object.keys(kept).sort(), [w.sku.S01, w.sku.S02].sort()); assert.equal(await later.getByText(/sejak|when you saved/).count(), 0)
  await page.evaluate(v => (globalThis as any).localStorage.setItem('rona.was.v1', v), JSON.stringify({ [w.sku.S01]: kept[w.sku.S01] + by, [w.sku.S02]: kept[w.sku.S02] - by })); 
  // The front page says it once, and only for the one that costs less.
  await page.goto(`${x.base}/${code}`); await ready(page); const foot = page.locator('[data-buy]').filter({ hasText: s('la_low_b') }); await foot.waitFor(); assert(!(await foot.innerText()).includes(s('la_low_n', { n: 1 }))); await sound(page, at('later-home')); await foot.getByRole('link').click(); await page.waitForURL('**/bag');
  await later.getByText(/sejak|when you saved/).nth(1).waitFor(); await until(page, "!!localStorage.getItem('rona.low.v1')"); const told = await later.getByText(/sejak|when you saved/).allInnerTexts(); assert(told.some(v => v.startsWith(l < 2 ? 'Turun' : 'RM')) && new Set(told).size === 2, told.join()); await sound(page, at('later-price')); await page.goto(`${x.base}/${code}`); await ready(page); await page.waitForTimeout(300); assert.equal(await foot.count(), 0, 'read once'); await page.goto(`${x.base}/${code}/bag`); await later.waitFor()
  await later.getByRole('button', { name: s('la_back') }).first().click(); await until(page, "!!localStorage.getItem('rona.bag.v1')"); await later.getByRole('button', { name: s('remove') }).click(); await later.waitFor({ state: 'detached' }); assert.deepEqual((await bag()).map((v: any[]) => v.length), [1, 0]); assert.deepEqual(wrong, []); await ctx.close()
})
for (const [where, l, width, q, bad] of [['id/id', 0, 320, 'tanpa melati dan alkohol', 'alkohol'], ['my/ms', 1, 390, 'tanpa melur dan alkohol', 'alkohol'], ['id/en', 2, 1440, 'without jasmine or alcohol', 'alcohol']] as const) test(`R048 a search leaves out what is not wanted: ${where}`, { skip }, async () => {
  const { ctx, page, wrong } = await visit(width), s = say(l); await page.goto(`${x.base}/${where}/collection`); await ready(page); await page.locator('[data-scent=sela]').waitFor(); await page.getByLabel(s('search')).fill(q); await page.locator('[data-scent=sela]').waitFor({ state: 'detached' }); await page.locator('[data-scent=pagi]').waitFor()
  const said = page.getByText(s('no_out', { x: q.split(' ')[1] })); await said.waitFor(); const text = await said.innerText(); assert(text.includes(s('no_none', { x: bad })) && text.includes(s('no_note')), text); await sound(page, `without-${where.replace('/', '-')}-${width}`); assert.deepEqual(wrong, []); await ctx.close()
})
