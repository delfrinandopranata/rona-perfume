// Digital gift value, from the approval record to a sale paid with a code.
import test, { after, before } from 'node:test'
import assert from 'node:assert/strict'
import { setLang, site, sound } from '../lib/screens.ts'
import type { Site } from '../lib/screens.ts'

let x: Site
before(async () => { x = await site(5327) }); after(() => x?.close())
const dialog = (p: any) => p.locator('dialog[open], [role=dialog]').first(), heading = (p: any) => p.locator('main h1').first().waitFor()
async function on(who: string, to: string) { const p = await x.staff(who, 'ID'); await setLang(p, 2); await p.goto(x.base + to); await heading(p); return p }
async function move(p: any, to: RegExp) { const d = dialog(p); await d.getByLabel('Reason').fill('Checked'); await d.getByRole('button', { name: to }).first().click(); await d.waitFor({ state: 'detached' }) }

test('[R099.3] gift value appears at the till only after finance and the owner signed, and then pays for a sale', async () => {
  const till = await on('cashier', '/staff/till'); if (await till.getByRole('button', { name: 'Open the till' }).isVisible()) { await till.getByLabel('Cash in the drawer').fill('0'); await till.getByRole('button', { name: 'Open the till' }).click() }
  await till.getByRole('button', { name: 'Find a product' }).waitFor(); assert.equal(await till.getByRole('button', { name: 'Gift value' }).count(), 0)
  const f = await on('finance', '/staff/membership'); await f.getByText('Not approved. Nothing can be sold').waitFor(); await f.getByRole('link', { name: 'Open the approval record' }).click(); await f.getByRole('heading', { level: 1, name: 'Digital gift value' }).waitFor()
  await f.locator('main button').first().click(); const d = dialog(f); await d.getByLabel('Legal treatment').fill('Example legal treatment'); await d.getByLabel('Accounting treatment').fill('Liability until used'); await d.getByLabel('Refund rule').fill('Unused value goes back')
  await d.locator('fieldset', { hasText: 'Values on sale' }).getByRole('button').first().click(); await d.getByLabel('Amount').fill('500000'); await d.getByLabel(/Days it can be used/).fill('365'); await d.getByLabel(/Evidence/).fill('Example memo'); await d.locator('input[type=date]').fill('2027-06-01'); assert.deepEqual(await sound(f, 'record'), [])
  await d.getByRole('button', { name: /Save/ }).click(); await d.waitFor({ state: 'detached' }); const row = (p: any) => p.locator('main table tbody tr').first().locator('button, a').first(); await row(f).click(); await dialog(f).waitFor(); await move(f, /review/i)
  const o = await on('owner', '/staff/records/digital_value'); await row(o).click(); await dialog(o).waitFor(); await move(o, /^Approve/i)
  await till.reload(); await heading(till); await till.getByRole('button', { name: 'Gift value' }).click(); const g = dialog(till); await g.getByLabel('Amount').selectOption({ index: 1 }); await g.getByLabel('Paid by').selectOption({ label: 'Cash' }); assert.deepEqual(await sound(till, 'gift dialog'), []); await g.getByRole('button', { name: 'Sell gift value' }).click()
  await till.waitForURL(/gift-value/); const code = (await till.locator('[data-code]').innerText()).trim(); assert.match(code, /^([0-9A-F]{4} ){4}[0-9A-F]{4}$/); assert(!till.url().includes(code.slice(0, 4))); assert.deepEqual(await sound(till, 'slip'), [])
  await till.getByRole('link', { name: /sale/i }).first().click(); await till.getByRole('button', { name: 'Find a product' }).click(); await till.getByRole('searchbox').fill('Pagi'); await till.getByRole('button', { name: /Pagi.*30/ }).first().click(); await till.getByRole('button', { name: 'Take payment' }).click()
  const pay = dialog(till); await pay.getByLabel('Paid by').selectOption({ label: 'Gift value' }); await pay.getByRole('button', { name: 'Fill in the rest' }).click(); await pay.getByLabel('Gift code').fill(code); await pay.getByRole('button', { name: 'Complete sale' }).click(); await till.waitForURL(/receipt/); await till.getByText('Gift value', { exact: false }).first().waitFor()
  await till.goto(x.base + '/staff/till'); await till.getByRole('button', { name: 'Gift value' }).click(); await dialog(till).getByLabel('Gift code').fill(code); await dialog(till).getByRole('button', { name: 'Check a code' }).click(); await dialog(till).getByText('Left to use').waitFor(); assert.equal(await dialog(till).getByRole('button', { name: 'Give the money back' }).count(), 0)
  for (const l of [0, 1, 2]) { await setLang(till, l); await till.goto(x.base + '/staff/till'); await heading(till); await till.getByRole('button', { name: ['Saldo hadiah', 'Nilai hadiah', 'Gift value'][l], exact: true }).click(); await dialog(till).waitFor(); assert.doesNotMatch(await dialog(till).innerText(), /\b(gv|f|pay|v)\.[a-z]+/); assert.deepEqual(await sound(till, 'gift ' + l), []) }
  await till.screenshot({ path: '/tmp/gift.png' })
})
