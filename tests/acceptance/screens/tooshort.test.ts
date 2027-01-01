// A reference that is too short: the form says at the field how long it has to be, and takes it once it is.
import test, { after, before } from 'node:test'
import assert from 'node:assert/strict'
import { setLang, site, small, sound } from '../lib/screens.ts'
import type { Site } from '../lib/screens.ts'

let x: Site
before(async () => { x = await site() }); after(() => x?.close())
for (const [market, size] of [['ID', undefined], ['MY', small]] as const) test(`${market}: a payment reference of two characters`, async () => {
  const p = await x.staff('finance', market, '/staff/payments', size), box = p.getByRole('dialog')
  for (const [lang, open, field, said] of [[0, 'Catat uang tak dikenal', 'Nomor referensi', 'Nomor referensi: minimal 4 karakter.'], [1, 'Rekod wang tidak dikenali', 'Nombor rujukan', 'Nombor rujukan: sekurang-kurangnya 4 aksara.'], [2, 'Record unknown money', 'Reference number', 'Reference number: at least 4 characters.']] as const) {
    await setLang(p, lang); await p.reload(); await p.locator('main').getByRole('button', { name: open }).click(); const selects = box.locator('select'); for (let i = 0; i < await selects.count(); i++) await selects.nth(i).selectOption({ index: 1 })
    await box.locator('input[inputmode]').first().fill('5000'); const ref = box.getByLabel(field, { exact: false }); await ref.fill('A1'); await box.locator('button[type=submit]').click()
    await box.getByText(said).first().waitFor(); assert.equal(await ref.getAttribute('aria-invalid'), 'true'); assert.deepEqual(await sound(p, 'short ' + lang), []); if (process.env.SHOTS) await p.screenshot({ path: `${process.env.SHOTS}${market}-short-${lang}.png` })
    if (lang === 2) { await ref.fill('A1-' + market); await box.locator('button[type=submit]').click(); await box.waitFor({ state: 'hidden' }); await p.locator('main').getByText('A1-' + market).first().waitFor() }
  }
})
test('a product code with a space', async () => {
  const p = await x.staff('buyer', 'ID', '/staff/fragrances?part=variants'), box = p.getByRole('dialog'); await setLang(p, 2); await p.reload(); await p.locator('main').getByRole('button', { name: 'New product' }).click()
  await box.locator('select').nth(0).selectOption({ index: 1 }); await box.getByLabel('Code').fill('S 99'); await box.locator('select').nth(1).selectOption({ index: 1 }); await box.getByLabel('Volume').fill('30'); await box.locator('button[type=submit]').click()
  await box.getByText('Code: only letters A to Z, digits and - _ . : without spaces.').first().waitFor(); assert.deepEqual(await sound(p, 'code'), []); if (process.env.SHOTS) await p.screenshot({ path: process.env.SHOTS + 'code.png' })
})
