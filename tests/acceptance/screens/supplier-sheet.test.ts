// A sheet of suppliers on the screen: checked, turned into drafts, and found among the supplier records, on a laptop and a phone.
import test, { after, before } from 'node:test'
import assert from 'node:assert/strict'
import { setLang, site, small, sound } from '../lib/screens.ts'
import type { Site } from '../lib/screens.ts'

let x: Site
before(async () => { x = await site() }); after(() => x?.close())
const shot = async (p: any, name: string) => { if (process.env.SHOTS) await p.screenshot({ path: `${process.env.SHOTS}${name}.png`, fullPage: true }) }

for (const [market, size] of [['ID', undefined], ['MY', small]] as const) test(`[R117 R025] ${market}: a sheet of suppliers becomes drafts to complete`, async () => {
  const p = await x.staff('buyer', market, '/staff', size); await setLang(p, 2); await p.goto(x.base + '/staff/onboarding'); await p.getByLabel('What it holds').selectOption('supplier'); await p.getByText('May be added: house, contact, channels, expires').waitFor()
  await p.locator('main textarea').fill('key,legal_name,rights,contact,channels,expires\nV1,Sheet Trading,Agreement 7,Fictional desk,"web, store",2031-05-31\nV2,Sheet Second,Agreement 8,,,'); await p.getByRole('button', { name: /^Check/ }).click()
  await p.getByRole('button', { name: 'Create supplier drafts (1)' }).waitFor(); await p.getByText('Add a contact, channels and the end date').first().waitFor(); assert.deepEqual(await sound(p, 'the checked sheet'), []); await shot(p, market + '-sheet')
  await p.getByRole('button', { name: 'Create supplier drafts (1)' }).click(); const d = p.locator('dialog[open]').last(); await d.getByText('Each row becomes a draft for this country').waitFor(); await d.locator('button[type=submit]').click(); await p.getByRole('link', { name: 'Open the supplier records' }).click()
  await p.getByText('Sheet Trading').first().waitFor(); assert.deepEqual(await sound(p, 'the supplier records'), []); await shot(p, market + '-records')
  // Finance can read the sheet, and is told whose step it is.
  const f = await x.staff('finance', market, '/staff', size); await setLang(f, 2); await f.goto(x.base + '/staff/onboarding'); await f.locator('main tbody tr').first().getByRole('button').first().click(); await f.getByText('Only a buyer can create supplier drafts').waitFor(); assert.equal(await f.getByRole('button', { name: /^Create supplier/ }).count(), 0)
})
