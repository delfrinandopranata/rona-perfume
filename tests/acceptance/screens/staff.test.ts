// Staff screens, from the requirements.
import test, { after, before } from 'node:test'
import assert from 'node:assert/strict'
import { site, sound } from '../lib/screens.ts'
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
