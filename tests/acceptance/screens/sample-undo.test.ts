// The adviser ticked the wrong vial and takes it back before the next visitor comes.
import test, { after, before } from 'node:test'
import assert from 'node:assert/strict'
import { setLang, site, small, sound } from '../lib/screens.ts'
import type { Site } from '../lib/screens.ts'

let x: Site
before(async () => { x = await site() }); after(() => x?.close())
const words = [['Beri sampel', 'Batalkan', 'Diberikan kepada pelanggan ini'], ['Beri sampel', 'Batalkan', 'Diberikan kepada pelanggan ini'], ['Give a sample', 'Undo', 'Given to this visitor']] as const
const shot = async (p: any, name: string) => { if (process.env.SHOTS) await p.screenshot({ path: `${process.env.SHOTS}${name}.png`, fullPage: true }) }

for (const [market, size, lang] of [['ID', undefined, 0], ['MY', small, 1], ['MY', small, 2]] as const) test(`[R091] ${market} ${lang}: a sample given by mistake is undone and can be given again`, async () => {
  const w = words[lang], p = await x.staff('manager', market, '/staff/discovery', size), main = p.locator('main'), form = main.locator('form').first(), tick = form.locator('li input[type=checkbox]:not(:disabled)').first(), d = p.locator('dialog[open]').last(); await setLang(p, lang); await p.reload(); await main.getByRole('button', { name: w[0] }).waitFor(); await tick.waitFor()
  const row = form.locator('li').filter({ has: p.locator('input[type=checkbox]:not(:disabled)') }).first(), name = (await row.locator('.font-bold').first().innerText()).trim(), of = form.locator('li').filter({ hasText: name }), box = of.locator('input[type=checkbox]'), before = await of.innerText()
  const sends = async (op: string, press: () => Promise<void>) => { const r = p.waitForResponse((r: any) => r.url().includes('/do/' + op)); await press(); const a = await r; assert.equal(a.status(), 200, op + ' ' + await a.text()) }, give = async () => { await box.check(); await sends('sample.give', () => form.locator('button[type=submit]').click()) }
  await give(); const log = main.locator('section').filter({ hasText: w[2] }); await log.getByText(name).first().waitFor(); assert.equal(await box.isDisabled(), true); assert.deepEqual(await sound(p, 'the visit'), []); await shot(p, `sample-${lang}-a`)
  await log.getByRole('button', { name: w[1] }).click(); await d.waitFor(); assert.deepEqual(await sound(p, 'the question'), []); await shot(p, `sample-${lang}-b`); await sends('sample.undo', () => d.locator('button[type=submit]').click()); await d.waitFor({ state: 'detached' }); await log.waitFor({ state: 'detached' })
  for (let n = 0; n < 50 && await of.innerText() !== before; n++) await p.waitForTimeout(100); assert.equal(await of.innerText(), before, 'the vial is on the shelf again'); await shot(p, `sample-${lang}-c`); await give(); await log.getByText(name).first().waitFor()
})
