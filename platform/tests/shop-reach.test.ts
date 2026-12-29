// The shop for people who use a keyboard, listen to the page or need large text.
import test, { after, before, describe } from 'node:test'
import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'
import type { Page } from 'playwright-core'
import { browserPath, site } from './site.ts'
import type { Site } from './site.ts'
import { sha } from '../server/core.ts'
import { copy } from '../web/src/shop/copy.ts'

let x: Site; const skip = browserPath ? false : 'No Chromium on this machine'
before(async () => { if (!skip) x = await site() }); after(() => x?.close())
const say = (l: number) => (k: keyof typeof copy, v: Record<string, string | number> = {}) => copy[k][l]!.replace(/\{(\w+)\}/g, (_, n) => String(v[n] ?? ''))
const ready = (page: Page) => page.locator('main h1').first().waitFor()

/** A visitor without a mouse. `to` presses Tab until the control with that name has the focus, and checks on the way that every stop can be seen. */
async function hands(width: number, code: string) {
  const ctx = await x.browser.newContext({ viewport: { width, height: 844 }, reducedMotion: 'reduce' }), page = await ctx.newPage(), key = (k: string) => page.keyboard.press(k); page.setDefaultTimeout(10000)
  // Everything that a live part of the page says is written down.
  await page.addInitScript(`window.heard = []; new MutationObserver(all => { for (const m of all) { const e = (m.target.nodeType === 1 ? m.target : m.target.parentElement)?.closest?.('[role=status],[role=alert],[aria-live],output'); if (e?.textContent) heard.push(e.textContent); for (const n of m.addedNodes) if (n.nodeType === 1) for (const a of [n, ...n.querySelectorAll('*')]) if (a.matches('[role=alert]')) heard.push(a.textContent) } }).observe(document, { childList: true, subtree: true, characterData: true })`)
  const now = () => page.evaluate<{ name: string; tag: string; fault: string }>(`new Promise(f => requestAnimationFrame(() => requestAnimationFrame(f))).then(() => { const e = document.activeElement, r = e.getBoundingClientRect(), label = e.closest('label'), under = document.elementFromPoint(r.left + r.width / 2, (Math.max(0, r.top) + Math.min(innerHeight, r.bottom)) / 2), ring = [e, label, e.parentElement].some(n => n && getComputedStyle(n).outlineStyle !== 'none' && parseFloat(getComputedStyle(n).outlineWidth) >= 2)
    return { tag: e.tagName, name: (e.getAttribute('aria-label') || e.labels?.[0]?.textContent || e.textContent || '').trim(), fault: e === document.body ? 'the focus is lost' : r.top > innerHeight - Math.min(20, r.height) || r.bottom < Math.min(20, r.height) ? 'outside the screen' : !under || !(e.contains(under) || under.contains(e) || label?.contains(under) || e.parentElement.contains(under)) ? 'covered' : !ring ? 'no visible focus' : '' } })`)
  async function to(name: string | RegExp) {
    const seen: string[] = []
    for (let i = 0; i < 90; i++) { await key('Tab'); const at = await now(); seen.push(at.name.slice(0, 40)); if (at.tag === 'BODY') continue; assert.equal(at.fault, '', `${at.name}: ${at.fault}`); if (typeof name === 'string' ? at.name === name : name.test(at.name)) return }
    assert.fail(`${name} is never reached: ${seen.join(' | ')}`)
  }
  const kept = async (why: string) => { await page.waitForTimeout(250); assert.notEqual((await now()).tag, 'BODY', `${why}: the focus is lost`) }
  const heard = async (want: string | RegExp) => { for (let i = 0; i < 60; i++) { const all = await page.evaluate<string[]>('heard'); if (all.some(t => typeof want === 'string' ? t.includes(want) : want.test(t))) return; await page.waitForTimeout(100) } assert.fail(`never said: ${want}. Said: ${[...new Set(await page.evaluate<string[]>('heard'))].join(' | ')}`) }
  const open = async (path: string) => { await page.goto(`${x.base}/${code}/${path}`); await ready(page) }
  return { ctx, page, key, to, kept, heard, open, now }
}
const starts = (t: string) => new RegExp('^' + t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))

describe('without a mouse, by ear and in large type', { concurrency: 3 }, () => {
for (const [m, code, l, width] of [['ID', 'id/id', 0, 390], ['MY', 'my/ms', 1, 1280], ['MY', 'my/en', 2, 390]] as const) test(`buy, give, cancel and return with the keyboard alone: ${code} at ${width}`, { skip }, async () => {
  const s = say(l), { ctx, page, key, to, kept, heard, open } = await hands(width, code)
  await open('collection'); await key('Tab'); assert.equal(await page.evaluate('document.activeElement.textContent'), s('skip')); await key('Enter'); assert.equal(await page.evaluate('document.activeElement.id'), 'main')
  if (m === 'ID') { await to(s('store')); const last = await page.evaluate<boolean>('document.activeElement.selectedIndex > 0'); await key(last ? 'ArrowUp' : 'ArrowDown'); await heard(/\d+ (dari|daripada|of) \d+/); await key(last ? 'ArrowDown' : 'ArrowUp') }
  await to('Pagi'); await key('Enter'); await page.waitForURL('**/scent/pagi'); await kept('a new page'); await ready(page)
  await to(new RegExp(s('kind_bottle', { n: '\\d+' }))); await to(starts(s('add'))); await key('Enter'); await heard(s('added', { x: 'Pagi' }).split('Pagi')[1]!.trim()); await kept('added'); await to(s('view_bag')); await key('Enter'); await page.waitForURL('**/bag'); await ready(page)
  // At its limit a button keeps the focus.
  await to(starts(s('more', { x: 'Pagi' }))); await key('Enter'); await key('Shift+Tab'); await key('Enter'); await kept('one less'); await key('Enter'); await kept('no less than one'); assert.equal((await page.locator('output').textContent()), '1')
  await to(starts(s('remove'))); await key('Enter'); await heard(s('removed', { x: 'Pagi' }).split('Pagi')[1]!.trim()); await kept('removed'); await to(s('undo')); await key('Enter'); await page.locator('output').waitFor(); await kept('undone')
  await to(s('checkout')); await key('Enter'); await page.waitForURL('**/checkout'); await heard(new RegExp(`^${s('total')} .*\\d`))
  // Contact by arrow keys, a mistake, then a gift.
  await to(starts(s('contact_by'))); await key('ArrowDown'); await to(s('email')); await page.keyboard.type('nope'); await to(starts(s('co_gift'))); await heard(s('e_CONTACT')); await key('Space'); await to(starts(s('message'))); await page.keyboard.type('Salam'); await to(starts(s('place', { x: '' }))); await key('Enter'); await kept('the list of mistakes')
  await key('Tab'); await key('Enter'); assert.equal(await page.evaluate('document.activeElement.id'), 'co-contact'); await key('Control+A'); await page.keyboard.type('keys@example.test'); await to(starts(s('place', { x: '' }))); await key('Enter'); await page.locator('[data-key]').waitFor(); await kept('the order')
  const secret = (await page.locator('[data-key]').textContent())!.replaceAll('-', '')
  // The question before cancelling closes with Escape and gives the focus back.
  await to(s('cancel')); await key('Enter'); await page.getByRole('dialog').waitFor(); assert(await page.evaluate("!!document.activeElement.closest('dialog')"), 'the focus moves into the dialog'); for (let i = 0; i < 6; i++) { await key('Tab'); assert(await page.evaluate("document.activeElement === document.body || !!document.activeElement.closest('dialog')"), 'and stays there') }
  await key('Escape'); assert.equal(await page.evaluate('document.activeElement.textContent'), s('cancel'))
  const o = (await x.rig.db.one('SELECT * FROM orders WHERE lookup_hash=?', await sha(secret)))!; x.rig.now = Date.now(); await x.rig.pay(m, o.id, o.total); await x.rig.pick(m, o.id); await page.reload(); await page.getByRole('heading', { name: s('s_ready') }).waitFor(); const pickup = (await page.locator('main article code').first().textContent())!
  await open('gift'); await to(s('gf_code')); await page.keyboard.type('NOPE'); await key('Enter'); await heard(s('gf_bad')); await kept('a wrong code'); await key('Control+A'); await page.keyboard.type(pickup); await key('Enter'); await page.getByText('Salam').waitFor(); await kept('the gift')
  await x.rig.do(m, 'cashier', 'order.collect', { code: pickup }); await open('order'); await to(s('rt_open')); await key('Enter'); await to(s('rt_send')); await key('Enter'); await heard(s('rt_need')); await to(`${s('rt_why')}: ${s('rt_need')}`); await key('Enter'); assert.equal(await page.evaluate('document.activeElement.id'), 'return-reason'); await key('ArrowDown'); await to(s('rt_seal')); await key('ArrowDown'); await to(s('rt_send')); await key('Enter'); await page.getByText(s('rt_next')).waitFor(); await kept('the return is sent')
  // Clearing the device takes the whole page away.
  await to(s('forget')); await key('Enter'); await page.getByRole('dialog').waitFor(); await to(s('forget')); await key('Enter'); await heard(s('forgot')); await kept('cleared'); await ctx.close()
})
test('an unpaid order is cancelled and a visit is booked and called off with the keyboard alone', { skip }, async () => {
  const s = say(2), { ctx, page, key, to, kept, heard, open } = await hands(390, 'my/en')
  await open('scent/pagi'); await to(starts(s('add'))); await key('Enter'); await open('checkout'); await to(starts(s('place', { x: '' }))); await key('Enter'); await page.locator('[data-key]').waitFor(); await to(s('cancel')); await key('Enter'); await page.getByRole('dialog').waitFor(); await to(s('cancel')); await key('Enter'); await heard(s('s_cancelled')); await kept('cancelled')
  await open('visit'); await to(s('vi_book')); await key('Enter'); await kept('no time chosen'); await to(s('vi_need_slot')); await key('Enter'); await key('Tab'); await key('Space'); await to(s('name')); await page.keyboard.type('Example'); await key('Enter'); await page.getByRole('heading', { name: s('vi_mine') }).waitFor(); await kept('booked'); await ctx.close()
})
test('on a phone the keyboard follows what is seen, and Back starts the page before from its top', { skip }, async () => {
  const { ctx, page, key, to, open, kept } = await hands(390, 'id/en'), s = say(2); await open('')
  const order = async () => page.evaluate<number[]>("[...document.querySelectorAll('main section:first-of-type :is(a,button):not([tabindex=\"-1\"])')].map(e => Math.round(e.getBoundingClientRect().top))"); const tops = await order(); assert.deepEqual(tops, [...tops].sort((a, b) => a - b))
  await to(s('home_cta')); await key('Enter'); await page.waitForURL('**/sets'); await ready(page); await page.goBack(); await ready(page); await kept('Back'); await ctx.close()
})
test('checkout keeps the total in its own place', { skip }, async () => {
  const { ctx, page, open } = await hands(390, 'id/en'), s = say(2); await open('scent/pagi'); await page.locator('form').getByRole('button', { name: starts(s('add')) }).click(); await open('checkout'); await page.locator('button[type=submit]').waitFor()
  assert.deepEqual(await page.evaluate("[...document.querySelectorAll('main *')].filter(e => ['fixed', 'sticky'].includes(getComputedStyle(e).position) && getComputedStyle(e).display !== 'none' && e.offsetHeight > 1).map(e => e.className)"), []); await ctx.close()
})
for (const [code, width, l] of [['id/id', 320, 0], ['my/ms', 320, 1], ['id/en', 390, 2]] as const) test(`text at twice the size stays on the screen: ${code} at ${width}`, { skip }, async () => {
  const big = await chromium.launch({ executablePath: browserPath!, args: ['--blink-settings=defaultFontSize=32'] }), page = await (await big.newContext({ viewport: { width, height: 800 }, reducedMotion: 'reduce' })).newPage(), s = say(l), faults: string[] = []; page.setDefaultTimeout(10000)
  const look = async (name: string) => { await page.waitForTimeout(300); faults.push(...(await page.evaluate<string[]>(`(() => { const w = document.documentElement.clientWidth, out = []; if (document.documentElement.scrollWidth > w) out.push('the page is ' + document.documentElement.scrollWidth + ' wide')
    for (const e of document.querySelectorAll('body *')) { if (![...e.childNodes].some(n => n.nodeType === 3 && n.data.trim()) || e.closest('select,.sr-only,[role=table],script,style,noscript') || !e.checkVisibility({ visibilityProperty: true, opacityProperty: true })) continue; const g = document.createRange(); g.selectNodeContents(e); const r = g.getBoundingClientRect(); if (r.width > 1 && (r.left < -1 || r.right > w + 1)) out.push(e.textContent.trim().slice(0, 40)) } return out })()`)).map(f => `${name}: ${f}`)) }
  try {
    for (const p of ['', 'collection', 'scent/pagi', 'scent/ember', 'finder', 'sets', 'bag', 'journal', 'journal/wear-first', 'visit', 'order', 'member', 'gift', 'help']) { await page.goto(`${x.base}/${code}/${p}`); await ready(page); await look(p || 'home') }
    assert.equal(await page.evaluate('getComputedStyle(document.documentElement).fontSize'), '32px'); await page.goto(`${x.base}/${code}/scent/pagi`); await page.locator('form').getByRole('button', { name: starts(s('add')) }).click(); await page.getByRole('button', { name: s('shortlist_add'), exact: true }).click()
    for (const p of ['compare', 'bag', 'checkout']) { await page.goto(`${x.base}/${code}/${p}`); await ready(page); if (p === 'checkout') await page.locator('button[type=submit]:not([aria-busy])').waitFor(); await look(p) }
    await page.locator('button[type=submit]').click(); await page.locator('[data-key]').waitFor(); await look('order placed'); assert.deepEqual(faults, [])
  } finally { await big.close() }
})
// WCAG 1.4.12: a person may widen letters, words and lines. Nothing leaves the screen and no text runs into another.
const roomy = '*{line-height:1.5!important;letter-spacing:.12em!important;word-spacing:.16em!important}p{margin-bottom:2em!important}'
// Letters are taken as .72 of their size around the middle of the line, since a font's own box is far taller than what it draws.
const crowded = `(() => { const w = document.documentElement.clientWidth, out = [], all = []; if (document.documentElement.scrollWidth > w) out.push('the page is ' + document.documentElement.scrollWidth + ' wide')
  for (const e of document.querySelectorAll('header *, main *')) { if (![...e.childNodes].some(n => n.nodeType === 3 && n.data.trim()) || e.closest('select,.sr-only,[data-buy],[class*=line-clamp]') || !e.checkVisibility({ visibilityProperty: true, opacityProperty: true })) continue
    for (const n of e.childNodes) if (n.nodeType === 3 && n.data.trim()) { const g = document.createRange(); g.selectNodeContents(n); for (const r of g.getClientRects()) if (r.width > 4) { if (r.left < -1 || r.right > w + 1) out.push('off: ' + n.data.trim().slice(0, 40)); const mid = (r.top + r.bottom) / 2, half = parseFloat(getComputedStyle(e).fontSize) * .36; all.push([{ left: r.left, right: r.right, top: mid - half, bottom: mid + half, height: half * 2 }, n.data.trim().slice(0, 25)]) } } }
  for (let i = 0; i < all.length; i++) for (let j = i + 1; j < all.length; j++) { const [a, x] = all[i], [b, y] = all[j]; if (Math.min(a.right, b.right) - Math.max(a.left, b.left) > 4 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > Math.min(a.height, b.height) * .1) out.push(x + ' over ' + y) } return [...new Set(out)] })()`
for (const code of ['id/id', 'my/ms', 'my/en']) test(`wider letters, words and lines fit: ${code}`, { skip }, async () => {
  const ctx = await x.browser.newContext({ bypassCSP: true, reducedMotion: 'reduce' }), page = await ctx.newPage(), faults: string[] = []; page.setDefaultTimeout(10000)
  try {
    for (const width of [320, 390, 768, 1280]) { await page.setViewportSize({ width, height: 800 }); for (const p of ['', 'scent/pagi', 'scent/trio', 'collection', 'finder', 'sets', 'bag', 'journal', 'visit', 'order', 'member', 'gift', 'help']) {
      await page.goto(`${x.base}/${code}/${p}`); await ready(page); await page.addStyleTag({ content: roomy }); faults.push(...(await page.evaluate<string[]>(crowded)).map(f => `${p || 'home'} at ${width}: ${f}`)) } }
    assert.deepEqual(faults, [])
  } finally { await ctx.close() }
})
test('the big name stays clear of the headline and the choice of scent', { skip }, async () => {
  const ctx = await x.browser.newContext({ reducedMotion: 'reduce' }), page = await ctx.newPage(), faults: string[] = []; page.setDefaultTimeout(10000)
  for (const [width, height] of [[1024, 768], [1280, 600], [1280, 720], [1366, 650], [1440, 700], [1440, 900], [1920, 940]] as const) for (const code of ['id/id', 'my/ms', 'my/en']) {
    await page.setViewportSize({ width, height }); await page.goto(`${x.base}/${code}`); await ready(page)
    faults.push(...(await page.evaluate<string[]>(crowded)).map(f => `${code} at ${width} by ${height}: ${f}`))
  }
  assert.deepEqual(faults, []); await ctx.close()
})
})
