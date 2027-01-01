// A lot on hold: safety finds it on the start page, and its page says who stopped it, when and why.
import test, { after, before } from 'node:test'
import assert from 'node:assert/strict'
import { setLang, site, small, sound } from '../lib/screens.ts'
import type { Site } from '../lib/screens.ts'

let x: Site
before(async () => { x = await site() }); after(() => x?.close())
type Row = Record<string, any>
for (const [market, size] of [['ID', undefined], ['MY', small]] as const) test(`${market}: from the start page to the reason of a hold`, async () => {
  const m = await x.staff('manager', market, '/staff/lots', size), lot = (await m.evaluate(async () => (await fetch('/api/v1/staff/lots')).json())).items.find((l: Row) => l.state === 'released' && l.sku_kind === 'bottle') as Row; assert.ok(lot)
  await setLang(m, 2); await m.goto(x.base + '/staff/lots/' + lot.id); await m.getByRole('button', { name: 'Hold lot' }).click().catch(async () => assert.fail((await m.locator('main button').allInnerTexts()).join('|')))
  const box = m.getByRole('dialog'); await box.locator('input').last().fill('Cap leaks'); await box.locator('button[type=submit]').click(); await m.locator('main').getByText('Cap leaks').waitFor()
  const p = await x.staff('safety', market, '/staff', size)
  for (const [lang, job, since, by] of [[0, 'Lot ditahan yang perlu diputuskan', 'Ditahan sejak', 'Ditahan oleh'], [1, 'Lot ditahan yang perlu diputuskan', 'Ditahan sejak', 'Ditahan oleh'], [2, 'Lots on hold to decide', 'On hold since', 'Put on hold by']] as const) {
    await setLang(p, lang); await p.goto(x.base + '/staff'); const link = p.locator('main a', { hasText: job }).first(); await link.waitFor(); assert.deepEqual(await sound(p, 'start ' + lang), []); if (process.env.SHOTS) await p.screenshot({ path: `${process.env.SHOTS}${market}-held-start-${lang}.png` }); await link.click()
    await p.locator('main').getByRole('link', { name: lot.code }).first().click(); await p.locator('main').getByText(since).waitFor(); await p.locator('main').getByText(by).waitFor(); assert.match(await p.locator('main').innerText(), /: Cap leaks/); assert.deepEqual(await sound(p, 'lot ' + lang), []); if (process.env.SHOTS) await p.screenshot({ path: `${process.env.SHOTS}${market}-held-${lang}.png` })
  }
})
