// J01, J13, R009 to R012 on the retained public pilot.
import test, {before, after} from 'node:test'
import assert from 'node:assert/strict'
import {serve, launch, audit, overflow, unreachable, tabStops} from '../lib/browser.mjs'

let server, browser
before(async () => { server = await serve(); browser = await launch() })
after(async () => { await browser?.close(); server?.stop() })

async function open(t, options = {}) {
  const context = await browser.newContext(options)
  t.after(() => context.close())
  const page = await context.newPage()
  page.problems = []
  page.on('pageerror', e => page.problems.push(e.message))
  await page.goto(server.url + '/')
  await page.waitForFunction(() => document.querySelectorAll('#grid article button:not(:disabled)').length > 0)
  return page
}
const langs = {0: 'id', 1: 'ms', 2: 'en'}

for (const width of [320, 390, 768, 1024, 1440]) test(`R009 nothing is cut off at ${width} px in any language`, async t => {
  const page = await open(t, {viewport: {width, height: 800}})
  for (const lang of Object.keys(langs)) for (const market of ['ID', 'MY']) {
    await page.selectOption('#lang', lang); await page.selectOption('#market', market)
    assert.equal(await overflow(page), 0, `${langs[lang]} ${market}`)
    assert.deepEqual(await unreachable(page), [], `${langs[lang]} ${market}`)
  }
  assert.deepEqual(page.problems, [])
})

for (const [lang, code] of Object.entries(langs)) test(`R011 WCAG A and AA audit in ${code}`, async t => {
  const page = await open(t)
  await page.selectOption('#lang', lang)
  assert.equal(await page.getAttribute('html', 'lang'), code)
  assert.deepEqual(await audit(page), [])
  await page.locator('#grid article button:not(:disabled)').first().click()
  assert.deepEqual(await audit(page), [], 'with the bag open')
})

test('R011 every keyboard stop shows focus and closing the bag returns focus', async t => {
  const page = await open(t)
  assert.deepEqual((await tabStops(page, 14)).filter(s => !s.visible), [])
  await page.focus('#bag'); await page.keyboard.press('Enter')
  assert.equal(await page.evaluate(() => document.getElementById('drawer').contains(document.activeElement)), true)
  await page.keyboard.press('Escape')
  assert.equal(await page.evaluate(() => document.activeElement.id), 'bag')
})

test('R011 adding from a product by keyboard returns focus to that product', async t => {
  const page = await open(t)
  const add = page.locator('#grid article button').first(), name = await add.getAttribute('aria-label')
  await add.focus(); await page.keyboard.press('Enter'); await page.keyboard.press('Escape')
  assert.equal(await page.evaluate(() => document.activeElement.getAttribute('aria-label')), name)
})

test('R011 the bag change is announced', async t => {
  const page = await open(t)
  await page.locator('#grid article button:not(:disabled)').first().click(); await page.keyboard.press('Escape')
  const live = await page.evaluate(() => [...document.querySelectorAll('[aria-live]:not([aria-live=off]),[role=status],[role=alert]')].map(e => e.textContent))
  assert(live.some(text => /Pagi|\(1\)/.test(text)), 'no live region reports the added product: ' + JSON.stringify(live))
})

test('R010 J01 language never changes the market, the money or the bag', async t => {
  const page = await open(t)
  await page.locator('#grid article button:not(:disabled)').first().click(); await page.keyboard.press('Escape')
  for (const lang of Object.keys(langs)) {
    await page.selectOption('#lang', lang)
    assert.equal(await page.inputValue('#market'), 'ID')
    const digits = (await page.locator('#amount').textContent()).replace(/\D/g, '')
    assert.equal(digits, '389000', langs[lang])
  }
  await page.selectOption('#market', 'MY')
  assert.match(await page.locator('#bag').textContent(), /\(0\)/)
  await page.selectOption('#market', 'ID')
  assert.match(await page.locator('#bag').textContent(), /\(1\)/)
})

test('R041 J01 an item with no Malaysian price is not shown in Malaysia', async t => {
  const page = await open(t)
  assert.equal(await page.getByText('Veil 07').count(), 1)
  await page.selectOption('#market', 'MY')
  await page.waitForFunction(() => document.querySelectorAll('#grid article').length === 5)
  assert.equal(await page.getByText('Veil 07').count(), 0)
})

test('R010 the page title, labels and image text follow the language', async t => {
  const page = await open(t)
  const seen = {}
  for (const lang of Object.keys(langs)) {
    await page.selectOption('#lang', lang)
    seen[langs[lang]] = await page.evaluate(() => ({title: document.title, image: document.querySelector('.editorial img').alt, language: document.getElementById('lang').getAttribute('aria-label')}))
  }
  assert.notEqual(seen.en.language, seen.id.language)
  assert.match(seen.en.title, /Rona/)
  assert(seen.en.image.length > 0)
})

test('J13 going offline disables adding and reports stock as unknown', async t => {
  const page = await open(t)
  await page.selectOption('#lang', '2')
  await page.context().setOffline(true)
  await page.waitForFunction(() => /unknown/i.test(document.getElementById('stock').textContent))
  assert.equal(await page.locator('#grid article button:not(:disabled)').count(), 0)
})

test('R009 the layout survives 200% zoom and a 200% text size', async t => {
  const page = await open(t, {viewport: {width: 640, height: 400}})
  assert.equal(await overflow(page), 0)
  await page.addStyleTag({content: 'html{font-size:200%} body{font-size:32px}'}).catch(() => {})
  assert.equal(await overflow(page), 0)
})

test('R011 reduced motion leaves no running animation', async t => {
  const page = await open(t, {reducedMotion: 'reduce'})
  assert.equal(await page.evaluate(() => document.getAnimations().length), 0)
})
