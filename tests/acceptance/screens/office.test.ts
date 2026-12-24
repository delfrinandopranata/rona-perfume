// The care, trade and administration screens: one figure first, and as few presses as the rules allow.
import test, { after, before } from 'node:test'
import assert from 'node:assert/strict'
import { setLang, site, small, sound } from '../lib/screens.ts'
import type { Site } from '../lib/screens.ts'

let x: Site
before(async () => { x = await site(5348) }); after(() => x?.close())
const dialog = (p: any) => p.locator('dialog[open]').first(), day = (n: number) => new Date(Date.now() + n * 86400000).toISOString().slice(0, 10)

for (const [market, size] of [['ID', undefined], ['MY', small]] as const) test(`${market}: an overdue care request is taken on with one press and started without a reason`, async () => {
  const p = await x.staff('manager', market, '/staff', size); await setLang(p, 2); await p.goto(x.base + '/staff/care'); await p.locator('main h1').first().waitFor()
  await p.getByRole('button', { name: 'New request' }).click(); const d = dialog(p); await d.getByLabel('Topic').fill('Example pump'); await d.getByLabel(/^Note/).fill('Example note'); await d.getByLabel('Due').fill(day(-2)); await d.getByLabel(/^Owner/).selectOption({ index: 0 })
  await d.getByRole('button', { name: 'Save' }).click(); await dialog(p).getByRole('button', { name: 'Take this on' }).click(); await p.waitForFunction(() => ![...document.querySelectorAll('dialog[open] button')].some(b => b.textContent === 'Take this on'))
  assert.equal(await dialog(p).getByRole('button', { name: 'Mark as closed' }).isDisabled(), true, 'closing still needs a reason')
  await dialog(p).getByRole('button', { name: 'Start work' }).click(); await dialog(p).getByRole('button', { name: 'Wait for a reply' }).waitFor(); await p.keyboard.press('Escape')
  const focus = p.locator('main section', { has: p.getByRole('heading', { name: 'Past due' }) }); assert.equal((await focus.locator('p').first().innerText()).trim(), '1'); assert.deepEqual(await sound(p, 'care'), [])
})
test('the menu brings the page you are on into view', async () => {
  const p = await x.staff('owner', 'ID', '/staff/launch'), at = p.locator('aside [aria-current]'); await at.waitFor(); const b = (await at.boundingBox())!; assert(b.y >= 0 && b.y + b.height <= p.viewportSize()!.height)
})
