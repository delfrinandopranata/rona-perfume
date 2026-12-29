// The staff menu: the finder, the waiting counts and the missing page.
import test, { after, before } from 'node:test'
import assert from 'node:assert/strict'
import { setLang, site, small, sound } from '../lib/screens.ts'
import type { Site } from '../lib/screens.ts'

let x: Site
before(async () => { x = await site() }); after(() => x?.close())
async function open(who: string, to = '/staff', o?: Record<string, unknown>, lang = 2) { const p = await x.staff(who, 'ID', to, o); await setLang(p, lang); await p.reload(); await p.locator('main h1').first().waitFor(); return p }
const box = (p: any) => p.getByRole('combobox', { name: /Find a page/ })

test('[R009.1] Ctrl K finds a page by keyboard and opens it', async () => {
  const p = await open('manager'); await p.keyboard.press('Control+k'); await box(p).waitFor(); assert(await box(p).evaluate((e: Element) => e === document.activeElement))
  await box(p).fill('retur'); await p.getByRole('option', { name: /Returns/ }).first().waitFor(); assert.deepEqual(await sound(p, 'finder'), []); await p.keyboard.press('Enter')
  await p.waitForURL('**/staff/returns'); assert.equal(await p.locator('dialog[open]').count(), 0); await p.waitForFunction(() => document.activeElement?.id === 'main')
})
test('[R009.1] products and orders are asked for once, after a pause', async () => {
  const p = await open('manager'), asked: string[] = []; p.on('request', r => { if (/staff\/(orders|catalogue)\?/.test(r.url())) asked.push(new URL(r.url()).pathname.split('/').pop() + new URL(r.url()).search) })
  await p.keyboard.press('Control+k'); await box(p).pressSequentially('pagi', { delay: 40 }); await p.getByRole('option', { name: /Pagi/ }).first().waitFor(); assert.deepEqual(asked, ['catalogue?q=pagi'], 'a word without digits never searches the orders')
  await p.getByRole('option', { name: /Pagi/ }).first().click(); await p.waitForURL('**/staff/variants/*')
  asked.length = 0; await p.keyboard.press('Control+k'); await box(p).waitFor()
  // Every text the finder shows is kept, so one that stands for a single frame counts too. The page behind it may still be filling, which is no new text.
  await p.evaluate(() => { const w = window as any; w.said = []; new MutationObserver(() => { const t = document.querySelector('dialog[open] [role=status]')?.textContent; if (t !== w.said.at(-1)) w.said.push(t) }).observe(document.body, { subtree: true, childList: true, characterData: true }) })
  await box(p).fill('zz9'); await p.getByText('Nothing matches').waitFor(); assert.deepEqual(asked.sort(), ['catalogue?q=zz9', 'orders?q=zz9'])
  assert.equal((await p.evaluate(() => (window as any).said as string[])).filter(x => x?.startsWith('Nothing matches')).length, 1, 'it says so once, after the answer')
})
test('[R009.1] the finder opened again at once stays open', async () => {
  const p = await open('manager'); await p.keyboard.press('Control+k'); await box(p).fill('retur'); await p.getByRole('option', { name: /Returns/ }).first().waitFor()
  // The shortcut arrives after the finder has shut and before the browser has reported it.
  await p.evaluate(() => { const push = history.pushState.bind(history); history.pushState = (...a) => { push(...a); queueMicrotask(() => dispatchEvent(new KeyboardEvent('keydown', { key: 'k', ctrlKey: true }))) } })
  await p.keyboard.press('Enter'); await p.waitForURL('**/staff/returns'); await p.waitForTimeout(500); await box(p).waitFor()
})
test('[R009.1] the finder never says that nothing matches before it has asked', async () => {
  const p = await open('manager'); await p.keyboard.press('Control+k'); await box(p).waitFor()
  await p.evaluate(() => { const w = window as any, s = document.querySelector('dialog[open] [role=status]')!; w.said = []; new MutationObserver(() => w.said.push(s.textContent)).observe(s, { childList: true, characterData: true, subtree: true }) })
  await box(p).fill('zz9'); await p.getByText('Nothing matches').waitFor(); await p.waitForTimeout(700)
  const said = await p.evaluate(() => (window as any).said as string[]); assert.equal(said.filter(x => /Nothing matches/.test(x)).length, 1, said.join(' | ')); assert.match(said.at(-1)!, /Nothing matches/)
})
test('[R003.1] the finder offers only pages the person may open', async () => {
  const p = await open('cashier'); await p.keyboard.press('Control+k'); await box(p).fill('staff'); await p.getByText('Nothing matches').waitFor(); assert.equal(await p.getByRole('option', { name: /Staff access/ }).count(), 0)
  await box(p).fill('books'); await p.getByText('Nothing matches “books”').waitFor()
})
test('[R014.2] pages are still found when the server does not answer', async () => {
  const p = await open('manager'); await p.context().route('**/api/**', r => r.abort()); await p.keyboard.press('Control+k'); await box(p).fill('dispatch'); await p.getByText(/cannot be searched right now/).waitFor(); await box(p).fill('returns'); await p.getByRole('option', { name: /Returns/ }).first().waitFor()
})
test('[R009.1] a phone has a visible button for it in every language', async () => {
  for (const l of [0, 1, 2]) { const p = await open('manager', '/staff', small, l), b = p.locator('header button').nth(1); assert(await b.isVisible()); assert.deepEqual(await sound(p, 'header'), []); await b.click(); await p.getByRole('combobox').waitFor(); assert.deepEqual(await sound(p, 'finder ' + l), []); await p.keyboard.press('Escape'); await p.waitForFunction(() => !document.querySelector('dialog[open]')); assert(await b.evaluate((e: Element) => e === document.activeElement), 'focus returns'); await p.context().close() }
})
test('[R009.1] a menu item shows what waits behind it, also after a change on another page', async () => {
  const p = await open('manager', '/staff/operations'), item = p.locator('aside a[href="/staff/operations"]'), n = async () => parseInt(await item.innerText().then((t: string) => /(\d+) waiting/.exec(t)?.[1] ?? '0'))
  const add = async (topic: string) => { await p.getByRole('button', { name: 'New review' }).click(); const d = p.locator('dialog[open]'); await d.getByLabel('Topic').fill(topic); await d.getByLabel(/^Due/).fill('2020-01-01'); await d.locator('button[type=submit]').click(); await p.locator('dialog[open]').getByText('Shelf').first().waitFor(); await p.keyboard.press('Escape') }
  await p.waitForTimeout(800); const was = await n(); await add('Shelf'); await item.getByText(new RegExp(`${was + 1} waiting, \\d+ late`)).waitFor(); assert.deepEqual(await sound(p, 'menu'), [])
  await p.goto(x.base + '/staff'); await item.getByText(`${was + 1} waiting`).waitFor()
})
test('[R014.2] a page that does not exist says so and leads back', async () => {
  for (const to of ['/staff/nowhere', '/staff/books']) { const p = await open('cashier', to); assert.equal(await p.locator('main h1').innerText(), 'Page not found'); assert.deepEqual(await sound(p, to), []); await p.getByRole('link', { name: 'Back to Today' }).click(); await p.locator('main h1', { hasText: 'Today' }).waitFor() }
})
test('[R009.1] on a phone the menu opens at its top, not at the language field below it', async () => {
  const p = await open('cashier', '/staff', small); await p.getByRole('button', { name: 'Menu' }).click(); const menu = p.locator('dialog[open]'); await menu.getByRole('link', { name: /Till/ }).waitFor()
  await p.waitForTimeout(300); assert.equal(await menu.evaluate((e: Element) => e.scrollTop), 0); assert.notEqual(await p.evaluate(() => document.activeElement?.tagName), 'SELECT')
})
