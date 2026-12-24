// The redesigned home, collection and scent pages, on a small phone, a phone, a tablet and a wide screen.
import test, { after, before } from 'node:test'
import assert from 'node:assert/strict'
import { site, sound } from '../lib/screens.ts'
import type { Site } from '../lib/screens.ts'

let x: Site
before(async () => { x = await site(5329) }); after(() => x?.close())
const open = async (p: any, path: string) => { await p.goto(`${x.base}/${path}`); await p.locator('main h1').first().waitFor(); await p.waitForTimeout(150) }
const sizes = [[320, 640], [390, 844], [820, 1180], [1440, 900]] as const
for (const [w, h] of sizes) test(`[R009.1] home, collection and scent pages at ${w} px in three languages, both countries`, async () => {
  const p = await x.page({ viewport: { width: w, height: h } }), bad: string[] = [], shots = process.env.SHOTS; p.on('pageerror', (e: Error) => bad.push(String(e))); p.on('response', (r: any) => { if (r.status() >= 400) bad.push(`${r.status()} ${r.url()}`) })
  for (const at of ['id/id', 'my/ms', 'id/en']) for (const path of ['', 'collection', 'scent/pagi', 'scent/trio']) {
    await open(p, `${at}/${path}`); bad.push(...await sound(p, `${at}/${path}@${w}`))
    for (const i of await p.locator('main img').all()) { await i.scrollIntoViewIfNeeded(); if (!await i.evaluate((e: any) => e.decode().then(() => e.naturalWidth > 0, () => false))) bad.push(`${path}: picture ${await i.getAttribute('src')}`) }
    if (shots && at === 'id/en') { await p.evaluate(() => scrollTo(0, 0)); await p.screenshot({ path: `${shots}/${path.replace('/', '-') || 'home'}-${w}.png` }) }
  }
  assert.deepEqual(bad, [])
})
test('[R011.2] the scent on the home page is chosen by keyboard, and the bag gets that scent', async () => {
  const p = await x.page({ viewport: { width: 1280, height: 800 } }); await open(p, 'my/en'); const tabs = p.getByRole('tab'), n = await tabs.count(); assert(n >= 3); await tabs.first().focus(); await p.keyboard.press('ArrowRight'); const name = (await tabs.nth(1).innerText()).trim(); assert.equal(await tabs.nth(1).getAttribute('aria-selected'), 'true'); assert.equal(await p.evaluate(() => document.activeElement!.getAttribute('role')), 'tab')
  assert((await p.getByRole('tabpanel').innerText()).includes(name)); await p.keyboard.press('End'); assert.equal(await tabs.nth(n - 1).getAttribute('aria-selected'), 'true'); await p.keyboard.press('ArrowRight'); assert.equal(await tabs.first().getAttribute('aria-selected'), 'true')
  for (let i = 0; i < n; i++) { await tabs.nth(i).click(); const add = p.getByRole('tabpanel').getByRole('button').first(); if (!await add.isEnabled()) continue; const picked = (await tabs.nth(i).innerText()).trim(); await add.click(); await open(p, 'my/en/bag'); assert((await p.locator('main').innerText()).includes(picked)); return }
  assert.fail('no scent on the home page can be bought in the default store')
})
test('[R009.1] the home page stands still for people who ask for less motion', async () => {
  const p = await x.page(); await open(p, 'id/en'); await p.getByRole('tab').nth(1).click(); assert.deepEqual(await p.evaluate(() => document.getAnimations().filter(a => a.playState === 'running' && Number(a.effect!.getComputedTiming().duration) > 50).length), 0)
})
test('[R009.1] a partner scent never shows the Rona bottle or colour', async () => {
  const p = await x.page(); await open(p, 'id/en/collection'); const other = await p.locator('article[data-scent]').evaluateAll((e: any[]) => e.filter(a => !/\bRona\b/.test(a.innerText)).map(a => ({ name: a.dataset.scent, art: a.querySelectorAll('img[src*="/scent/bottle"]').length }))); assert(other.length > 0); assert(other.every((o: any) => o.art === 0), JSON.stringify(other)); await open(p, `id/en/scent/${other[0].name}`); assert.equal(await p.locator('main img[src*="/scent/bottle"]').count(), 0)
})
