// The owner sets how long personal data is kept, on a laptop and a phone.
import test, { after, before } from 'node:test'
import assert from 'node:assert/strict'
import { setLang, site, small, sound } from '../lib/screens.ts'
import type { Site } from '../lib/screens.ts'

let x: Site
before(async () => { x = await site() }); after(() => x?.close())
for (const [market, size] of [['ID', undefined], ['MY', small]] as const) test(`[R094] ${market}: the days for personal data are off at first, warn before they start and refuse a slip`, async () => {
  const p = await x.staff('owner', market, '/staff', size); await setLang(p, 2); await p.goto(x.base + '/staff/organisation?tab=rules'); const row = p.locator('main tr, main li').filter({ hasText: 'Days until personal data is removed' }).first(), d = p.locator('dialog[open]').last(), save = async (n: string) => { await d.getByLabel('Value').fill(n); await d.getByLabel('Reason').fill('Privacy policy'); await d.locator('button[type=submit]').click() }
  await row.getByText('not set').waitFor(); await row.getByRole('button').click(); await d.getByText('can no longer be reached, not even for a recall').waitFor(); assert.deepEqual(await sound(p, 'the days for personal data'), []); if (process.env.SHOTS) await p.screenshot({ path: `${process.env.SHOTS}${market}-days.png`, fullPage: true })
  await save('3'); await d.getByText('Enter at least 30 days').waitFor(); await save('730'); await row.getByText('730').waitFor(); assert.deepEqual(await sound(p, 'the rules'), []); if (process.env.SHOTS) await p.screenshot({ path: `${process.env.SHOTS}${market}-rules.png`, fullPage: true })
})
