// The built site under its production headers, driven by a real browser.
import { spawn } from 'node:child_process'
import type { ChildProcess } from 'node:child_process'
import { existsSync } from 'node:fs'
import { createRequire } from 'node:module'
import test, { after, before } from 'node:test'
import assert from 'node:assert/strict'
import type { Browser, Page } from 'playwright-core'
import { audit, overflow, unreachable } from './browser.mjs'

const root = import.meta.dirname + '/../../../', { chromium } = createRequire(import.meta.url)('playwright') as { chromium: { launch(): Promise<Browser> } }
export interface Site { /** What the server said while it started. */ said: string; base: string; browser: Browser; page(o?: Record<string, unknown>): Promise<Page>; staff(who: string, market: string, to?: string, o?: Record<string, unknown>): Promise<Page>; close(): Promise<void> }

export async function site(port: number, more: string[] = []): Promise<Site> {
  if (!existsSync(root + 'platform/web/dist/index.html')) throw new Error('Run npm run platform:build first')
  const child: ChildProcess = spawn(process.execPath, ['platform/tools/dev.ts', '--dist', ...more], { cwd: root, env: { ...process.env, PORT: String(port) }, stdio: ['ignore', 'pipe', 'pipe'] })
  let out = ''; await new Promise<void>((ok, no) => { const see = (b: Buffer) => { out += b; if (/staff: http/.test(out)) ok() }; child.stdout!.on('data', see); child.stderr!.on('data', see); child.on('exit', c => no(new Error(`server stopped (${c}): ${out}`))) })
  const base = `http://localhost:${port}`, browser = await chromium.launch()
  const page = async (o: Record<string, unknown> = {}) => { const p = await (await browser.newContext({ viewport: { width: 1280, height: 800 }, reducedMotion: 'reduce', ...o })).newPage(); p.setDefaultTimeout(8000); return p }
  return { said: out, base, browser, page, async staff(who, market, to = '/staff', o) { const p = await page(o); await p.goto(`${base}/__dev/login?as=${who}&market=${market}&to=${to}`); await p.locator('main h1').first().waitFor(); return p }, async close() { await browser.close(); child.kill() } }
}
/** No WCAG A or AA failure, nothing wider than the screen, no control outside it or too small. */
export async function sound(page: Page, where: string) {
  // A header that is still fading to its new colour has no contrast to judge yet.
  await page.evaluate(() => Promise.race([Promise.allSettled(document.getAnimations().filter(a => a.effect?.getComputedTiming().endTime !== Infinity).map(a => a.finished)), new Promise(r => setTimeout(r, 2000))]).then(() => {}))
  const found = [...(await audit(page)), ...((await overflow(page)) > 0 ? ['wider than the screen'] : []), ...(await unreachable(page)).map((x: string) => 'out of reach: ' + x)]
  return found.map(x => `${where}: ${x}`)
}
/** Tabs until the control matching the test has focus, as a keyboard user would. */
export async function tabTo(page: Page, match: RegExp, most = 80) {
  // Eighty presses take less time than a slow answer, so what is still loading is waited for first.
  await page.waitForTimeout(50); await page.locator('main .animate-pulse').first().waitFor({ state: 'detached' })
  for (let i = 0; i < most; i++) {
    await page.keyboard.press('Tab')
    const e = await page.evaluate(() => { const e = document.activeElement as HTMLElement, l = (e as HTMLInputElement).labels?.[0]; return (e.getAttribute('aria-label') ?? '') + '|' + (l?.textContent ?? '') + '|' + (/SELECT/.test(e.tagName) ? '' : e.textContent ?? '').trim() })
    if (match.test(e)) return
  }
  assert.fail(`No keyboard path to ${match}`)
}
export const small = { viewport: { width: 320, height: 640 } }
export const setLang = (p: Page, l: number) => p.evaluate(l => localStorage.setItem('rona.lang', String(l)), l)
/** Every page, part and tab of the workspace on a small phone, in one language. Each language has its own file so they run side by side. */
export function phone(lang: number, code: string, port: number, width = 320, who: string[] = ['owner'], market = 'ID') {
  let x: Site; before(async () => { x = await site(port) }); after(() => x?.close())
  for (const role of who) test(`[R009.1] every staff page works at ${width} px: ${code}${who.length > 1 ? `, ${role} in ${market}` : ''}`, { timeout: 240000 }, async () => {
    const p = await x.staff(role, market, '/staff', { viewport: { width, height: width > 320 ? 844 : 640 } }), bad: string[] = []; await setLang(p, lang); await p.reload(); await p.locator('main h1').first().waitFor()
    const menu = p.locator('header button').first(); await menu.click(); const links: string[] = await p.locator('dialog a[href^="/staff"], [role=dialog] a[href^="/staff"]').evaluateAll((e: any[]) => [...new Set(e.map(a => a.getAttribute('href')))]); assert.ok(links.length > 0); bad.push(...await sound(p, 'menu'))
    for (const to of links) { await p.goto(x.base + to); await p.locator('main h1').first().waitFor(); await p.waitForTimeout(300); assert.equal(await p.evaluate(() => document.documentElement.lang), code); bad.push(...await sound(p, to))
      for (const part of await p.locator('main a[href*="?part="]').evaluateAll((e: any[]) => e.map(a => a.getAttribute('href')))) { await p.goto(x.base + part); await p.locator('main h1').first().waitFor(); await p.waitForTimeout(300); bad.push(...await sound(p, part)) }
      for (const tab of await p.locator('main [role=tab][data-state=inactive]').all()) { await tab.click(); await p.waitForTimeout(300); bad.push(...await sound(p, `${to} ${await tab.innerText()}`)) } }
    assert.deepEqual([...new Set(bad)], [])
  })
}
