// Staff screens, from the requirements.
import test, { after, before } from 'node:test'
import assert from 'node:assert/strict'
import { site, sound, tabTo } from '../lib/screens.ts'
import type { Site } from '../lib/screens.ts'

let x: Site
before(async () => { x = await site(5321) }); after(() => x?.close())
const small = { viewport: { width: 320, height: 640 } }
const setLang = (p: any, l: number) => p.evaluate((l: number) => localStorage.setItem('rona.lang', String(l)), l)

for (const [lang, code] of ['id', 'ms', 'en'].entries()) test(`[R009.1] every staff page works at 320 px: ${code}`, async () => {
  const p = await x.staff('owner', 'ID', '/staff', small), bad: string[] = []; await setLang(p, lang); await p.reload(); await p.locator('main h1').first().waitFor()
  const menu = p.locator('header button').first(); await menu.click(); const links: string[] = await p.locator('dialog a[href^="/staff"], [role=dialog] a[href^="/staff"]').evaluateAll((e: any[]) => [...new Set(e.map(a => a.getAttribute('href')))]); assert(links.length > 0); bad.push(...await sound(p, 'menu'))
  for (const to of links) { await p.goto(x.base + to); await p.locator('main h1').first().waitFor(); await p.waitForTimeout(300); assert.equal(await p.evaluate(() => document.documentElement.lang), code); bad.push(...await sound(p, to))
    for (const part of await p.locator('main a[href*="?part="]').evaluateAll((e: any[]) => e.map(a => a.getAttribute('href')))) { await p.goto(x.base + part); await p.locator('main h1').first().waitFor(); await p.waitForTimeout(300); bad.push(...await sound(p, part)) }
    for (const tab of await p.locator('main [role=tab][data-state=inactive]').all()) { await tab.click(); await p.waitForTimeout(300); bad.push(...await sound(p, `${to} ${await tab.innerText()}`)) } }
  assert.deepEqual([...new Set(bad)], [])
})
test('[R011.3] focus returns to the control that opened a dialog', async () => { const p = await x.staff('manager', 'ID', '/staff', small), b = p.locator('header button').first(); await b.focus(); await p.keyboard.press('Enter'); await p.locator('dialog[open], [role=dialog]').first().waitFor(); assert(await p.evaluate(() => !!document.activeElement!.closest('dialog,[role=dialog]')), 'focus moves into the dialog'); await p.keyboard.press('Escape'); await p.waitForTimeout(300); assert(await b.evaluate((e: any) => e === document.activeElement)) })
test('[R012.1] after sign-out and loss of network nothing of the workspace can be read', async () => {
  const p = await x.staff('manager', 'ID'), ctx = p.context(), name = (await p.locator('aside b').first().innerText()).trim(); await p.goto(x.base + '/staff/records'); await p.locator('main h1').first().waitFor(); await p.waitForTimeout(1500)
  await p.locator('aside button').last().click(); await p.waitForFunction(() => !document.querySelector('aside')); await ctx.setOffline(true)
  const kept: string[] = await p.evaluate(async () => { const out: string[] = []; for (const k of await caches.keys()) for (const r of await (await caches.open(k)).keys()) out.push(new URL(r.url).pathname); return out }); assert.deepEqual(kept.filter(u => /^\/(api|__dev)/.test(u)), [])
  const store: string = await p.evaluate(() => JSON.stringify({ ...localStorage }) + JSON.stringify({ ...sessionStorage })); assert(!store.includes(name))
  for (const step of [() => p.goBack(), () => p.goto(x.base + '/staff'), () => p.goto(x.base + '/staff/records')]) { await step().catch(() => {}); await p.waitForTimeout(500); const t = await p.locator('body').innerText().catch(() => ''); assert(!t.includes(name), 'the name of the last person is still shown'); assert.equal(await p.locator('main table, main li').count(), 0) }
})
test('[R014.2] the stop-sale checklist opens while the server is unreachable', async () => {
  const p = await x.staff('cashier', 'MY'); await setLang(p, 2); await p.reload(); await p.locator('main h1').first().waitFor(); await p.waitForTimeout(2000); await p.context().route('**/api/**', r => r.abort()); await p.locator('aside a[href="/staff/approvals"]').click(); const b = p.getByRole('button', { name: /step|checklist/i }).first(); await b.waitFor({ timeout: 20000 }); await b.click()
  const d = p.locator('dialog[open], [role=dialog]').first(); assert.match(await d.innerText(), /Do not sell/i); assert((await d.locator('li').count()) >= 3); assert.deepEqual(await sound(p, 'checklist'), [])
})

const heading = (p: any) => p.locator('main h1').first().waitFor(), dialog = (p: any) => p.locator('dialog[open], [role=dialog]').first()
async function english(who: string, market: string, to: string) { const p = await x.staff(who, market); await setLang(p, 2); await p.goto(x.base + to); await heading(p); return p }
async function onTill(market: string) { const p = await english('cashier', market, '/staff/till'), open = p.getByRole('button', { name: 'Open the till' }); if (await open.isVisible()) { const till = p.getByLabel('Till', { exact: true }); if (await till.count() && !await till.inputValue()) await till.selectOption({ index: 1 }); await p.getByLabel('Cash in the drawer').fill('0'); await open.click() } await p.getByRole('button', { name: 'Find a product' }).waitFor(); return p }
async function addPagi(p: any) { await p.getByRole('button', { name: 'Find a product' }).click(); await p.getByRole('searchbox').fill('Pagi'); await p.getByRole('button', { name: /Pagi.*30/ }).first().click(); await p.getByRole('button', { name: 'Take payment' }).waitFor() }

test('[R054.2] a sale that loses its connection gives no receipt', async () => {
  const p = await onTill('MY'); await addPagi(p); await p.getByRole('button', { name: 'Take payment' }).click(); const d = dialog(p); await d.getByRole('button', { name: 'Fill in the rest' }).click(); await p.context().route('**/api/**', (r: any) => r.abort()); await d.getByRole('button', { name: 'Complete sale' }).click(); await p.waitForTimeout(1500)
  assert.doesNotMatch(p.url(), /receipt/); assert.doesNotMatch(await p.locator('body').innerText(), /receipt (no|number)|sale complete|paid in full/i); assert(await d.getByRole('button', { name: 'Complete sale' }).isVisible(), 'the sale stays open')
})
test('[R009.2] scanning by keyboard has a labelled touch alternative', async () => { const p = await onTill('MY'); assert(await p.getByRole('button', { name: 'Find a product' }).isVisible()); assert((await p.getByRole('textbox').count()) + (await p.getByRole('searchbox').count()) > 0); assert.equal(await p.locator('[accesskey],[aria-keyshortcuts]').count(), 0) })
test('[R011.1] a return from the order page to received, by keyboard alone', async () => {
  const p = await onTill('ID'); await addPagi(p); await p.getByRole('button', { name: 'Take payment' }).click(); await dialog(p).getByLabel('Paid by').selectOption({ label: 'Cash' }); await dialog(p).getByRole('button', { name: 'Fill in the rest' }).click(); await dialog(p).getByRole('button', { name: 'Complete sale' }).click(); await p.waitForURL(/receipt/); const order = p.url().match(/orders\/([^/]+)/)![1]
  const choose = async (label: RegExp, letter: string) => { await tabTo(p, label); await p.keyboard.type(letter) }
  await p.goto(`${x.base}/staff/orders/${order}`); await heading(p); await tabTo(p, /Start a return/); await p.keyboard.press('Enter'); await dialog(p).waitFor(); await tabTo(p, /\|Reason/); await p.keyboard.type('Wrong scent'); await choose(/\|Seal/, 'Sealed'); assert.deepEqual(await sound(p, 'start'), []); await tabTo(p, /Start a return/); await p.keyboard.press('Enter'); await dialog(p).waitFor({ state: 'detached' })
  await p.goto(x.base + '/staff/returns'); await heading(p); await tabTo(p, /Receive goods/); await p.keyboard.press('Enter'); await dialog(p).waitFor(); await tabTo(p, /\|Lot/); await p.keyboard.press('ArrowDown'); await choose(/\|Seal/, 'Sealed'); assert.deepEqual(await sound(p, 'receive'), []); await tabTo(p, /Receive goods/); await p.keyboard.press('Enter'); await dialog(p).waitFor({ state: 'detached' }); await p.getByText('Received').first().waitFor()
})
test('[R118.2] a new cashier can practise in all three languages', async () => {
  const p = await x.staff('cashier', 'ID'), seen: string[] = []
  for (const l of [0, 1, 2]) { await setLang(p, l); await p.goto(x.base + '/staff/practice'); await heading(p); await p.locator('main li button').first().click(); await p.locator('main h2').first().waitFor(); const scene = await p.locator('main section').first().innerText(); assert(scene.length > 200); assert.doesNotMatch(scene, /\b(pr|nav|f)\.[a-z]+/); assert.deepEqual(await sound(p, 'practice'), []); seen.push(scene) }
  assert.equal(new Set(seen).size, 3)
})
