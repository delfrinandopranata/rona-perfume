// A company that has just begun: every page, part and tab of all thirteen roles with no store, product, order or colleague in it.
import { after, before, describe, test } from 'node:test'
import assert from 'node:assert/strict'
import type { Page } from 'playwright'
import { setLang, site, small, sound } from '../lib/screens.ts'
import type { Site } from '../lib/screens.ts'

let x: Site
before(async () => { x = await site(5371, ['--empty']) }); after(() => x?.close())
const looked = new Set<string>()
/** Resolves once the page has asked for everything it needs and shows something. */
function watch(p: Page) {
  const found: string[] = [], open = new Set<unknown>(); let quiet = Date.now(); const end = (r: unknown) => { open.delete(r); quiet = Date.now() }
  // A new page leaves the questions of the last one unanswered, so one that stays silent for two seconds no longer counts.
  p.on('request', r => { if (r.isNavigationRequest()) open.clear(); open.add(r); quiet = Date.now() }); p.on('requestfinished', end); p.on('requestfailed', end); p.on('pageerror', e => found.push('crash: ' + e.message.slice(0, 200)))
  p.on('response', a => { if (a.status() >= 400) found.push(`${a.status()} ${new URL(a.url()).pathname}${new URL(a.url()).search}`) })
  return async (where: string) => {
    let text = ''; for (let i = 0; i < 160; i++) { await p.waitForTimeout(50); if (Date.now() - quiet < (open.size ? 2000 : 100)) continue; text = (await p.locator('main').innerText()).trim(); if (text) break }
    if (!text) found.push('nothing on the page'); const odd = /\b(undefined|NaN|null|Invalid Date)\b|\b[a-z]{1,8}\.[a-z]\w+(\.\w+)*(?=\s|$)/.exec(text); if (odd && !/^id\.|^my\./.test(odd[0])) found.push(`says "${odd[0]}"`)
    const same = where.replace(/^\S+ /, ''); if (!looked.has(same)) { looked.add(same); found.push(...await sound(p, 'look')) }
    return found.splice(0).map(f => `${where}: ${f}`)
  }
}
const links = (p: Page, css: string) => p.locator(css).evaluateAll(e => [...new Set(e.map(a => a.getAttribute('href')!))])
const groups = [['owner', 'cashier', 'care'], ['manager', 'adviser', 'studio'], ['finance', 'buyer', 'admin'], ['channels', 'safety', 'warehouse', 'marketing']]
describe('every page', { concurrency: 4 }, () => { for (const [i, roles] of groups.entries()) test(`[R117] nothing breaks or misleads in an empty company: ${roles.join(', ')}`, { timeout: 300000 }, async () => {
  const bad: string[] = []; let states = 0
  for (const r of roles) {
    const narrow = r === 'owner' || r === 'manager', p = await x.staff(r, i === 1 ? 'MY' : 'ID', '/staff', narrow ? small : {}), look = watch(p); await setLang(p, 2); await p.reload(); await p.locator('main h1').first().waitFor()
    if (narrow) await p.locator('header button').first().click()
    const menu = await links(p, 'nav a[href^="/staff"], dialog a[href^="/staff"], [role=dialog] a[href^="/staff"]'), seen = new Set<string>(); assert(menu.length > 4, r)
    const visit = async (to: string) => { if (seen.has(to)) return; seen.add(to); states++; await p.goto(x.base + to); bad.push(...await look(`${r} ${to}`)) }
    for (const to of menu) {
      await visit(to); const tabs = await p.locator('main [role=tab]').allInnerTexts(), parts = await links(p, 'main nav a[href*="?part="]')
      for (const name of tabs.slice(1)) { states++; await p.locator('main [role=tab]').nth(tabs.indexOf(name)).click(); bad.push(...await look(`${r} ${to} ${name}`)) }
      for (const part of parts) await visit(part)
    }
    await p.context().close()
  }
  assert.deepEqual(bad, []); assert(states > 60, String(states))
}) })
test('[R117] a page with nothing to work with says who brings it in', async () => {
  const says = async (role: string, to: string, text: string, way: boolean) => { const p = await x.staff(role, 'ID', to); await setLang(p, 2); await p.reload(); await p.getByText(text).first().waitFor(); assert.equal(await p.locator('main').getByRole('link', { name: 'First steps' }).count(), way ? 1 : 0, `${role} ${to}`); await p.context().close() }
  await says('cashier', '/staff/till', 'Your store has no till yet', false); await says('manager', '/staff/till', 'Your store has no till yet', true); await says('warehouse', '/staff/receive', 'There is no store or warehouse yet', false)
  await says('buyer', '/staff/prices', 'There are no products yet', true); await says('safety', '/staff/market-files', 'There are no products yet', true)
  const p = await x.staff('manager', 'ID', '/staff/orders'); await setLang(p, 2); await p.goto(x.base + '/staff/orders/none'); await p.getByText('Not found.').waitFor(); await p.getByRole('button', { name: 'Back', exact: true }).click(); await p.getByRole('heading', { name: 'Orders' }).waitFor()
})
test('[R117] a web shop that is not open yet says so in every language and offers no product', async () => {
  for (const [to, says] of [['/id/id', 'Toko web kami belum buka'], ['/my/ms/collection', 'Kedai web kami belum dibuka'], ['/my/en/bag', 'Our web shop is not open']]) { const p = await x.page(small); await p.goto(x.base + to); await p.getByRole('heading', { name: says }).waitFor(); assert.deepEqual(await sound(p, to), []); assert.equal(await p.locator('meta[name=robots]').getAttribute('content'), 'noindex,nofollow'); await p.context().close() }
})
