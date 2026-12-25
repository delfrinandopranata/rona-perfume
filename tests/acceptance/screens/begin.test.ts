// The first steps of a new company: the page that names them, and a sheet that becomes products and stock.
import test, { after, before } from 'node:test'
import assert from 'node:assert/strict'
import { setLang, site, small, sound } from '../lib/screens.ts'
import type { Site } from '../lib/screens.ts'

let x: Site
before(async () => { x = await site(5357) }); after(() => x?.close())
const ids = ['people', 'place', 'pay', 'tax', 'goods', 'words', 'files', 'price', 'stock', 'till', 'shop'], shots = process.env.SHOTS
/** The page as a company sees it that has just begun, or that has done some of the work. */
const stage = (n: number) => ({ steps: ids.map((id, i) => ({ id, n: i < n ? 1 : i === n && id === 'words' ? 3 : 0, of: id === 'people' && i >= n ? 8 : id === 'words' && i >= n ? 12 : 1, needed: id !== 'shop' })), next: ids[n], ready: 0, open: false, missing: n ? [] : ['manager', 'cashier', 'warehouse', 'buyer', 'finance', 'safety', 'marketing', 'studio'] })

test('[R117] the first steps read well on a small phone in every language, from nothing done to half done', async () => {
  for (const lang of [0, 1, 2]) for (const n of [0, 5]) {
    const p = await x.staff('owner', lang === 1 ? 'MY' : 'ID', '/staff/setup', small); await p.route('**/api/v1/staff/setup*', r => r.fulfill({ json: stage(n) })); await setLang(p, lang); await p.reload(); await p.locator('li[aria-current=step]').waitFor()
    assert.deepEqual(await sound(p, `first steps ${lang} ${n}`), []); assert.equal(await p.locator('main ol').first().locator('> li').count(), 11 - n); assert(!/\bsu\.|undefined/.test(await p.locator('main').innerText())); if (shots) await p.screenshot({ path: `${shots}/setup-${lang}-${n}.png`, fullPage: true })
  }
})
test('[R117] a product sheet and a stock sheet become products and lots after a second person agrees', async () => {
  const p = await x.staff('buyer', 'ID', '/staff/onboarding'), f = await x.staff('finance', 'ID', '/staff/approvals'); for (const y of [p, f]) { await setLang(y, 2); await y.reload() }
  const load = async (kind: string, text: string) => { await p.getByLabel('What it holds').selectOption(kind); await p.getByLabel('Or paste it here').fill(text); await p.getByRole('button', { name: /^Check \d rows$/ }).click(); await p.getByRole('heading', { name: 'Row by row' }).waitFor() }
  const agree = async () => { await f.reload(); await f.getByRole('button', { name: /Opening data used/ }).first().click(); const d = f.getByRole('dialog'); await d.getByLabel('Reason').fill('Checked'); const said = await d.innerText(); await d.getByRole('button', { name: 'Approve' }).click(); await d.waitFor({ state: 'detached' }); return said }
  await load('product', 'key,house,name,kind,ml,price,family,concentration,intensity\nNEW30,Rona,Awal,bottle,30,389000,fresh,Eau de Parfum,2\nNEW50,Rona,Lain,bottle,50,689000,,,'); await p.getByText('Add family, concentration and intensity').waitFor(); if (shots) await p.screenshot({ path: shots + '/sheet.png', fullPage: true })
  await p.getByRole('button', { name: 'Create products (1)' }).click(); await p.getByRole('dialog').getByRole('button', { name: 'Create products (1)' }).click(); await p.getByText('Waiting for').first().waitFor().catch(() => {}); await p.getByRole('dialog').getByRole('button', { name: 'Close', exact: true }).last().click(); await agree()
  await p.goto(x.base + '/staff/fragrances'); await p.getByText('Awal').first().waitFor()
  await p.goto(x.base + '/staff/onboarding'); await load('opening', 'key,sku,lot,qty,unit_cost\n1,NEW30,FIRST-1,5,120000'); assert.deepEqual(await sound(p, 'stock sheet'), []); await p.getByRole('button', { name: 'Create stock lots (1)' }).click(); const d = p.getByRole('dialog'); await d.getByRole('combobox').selectOption({ label: 'Senopati' }); await d.getByRole('button', { name: 'Create stock lots (1)' }).click(); await d.getByRole('button', { name: 'Close', exact: true }).last().click()
  const said = await agree(); assert.match(said, /Senopati/); assert.match(said, /600[.,]000/); await p.goto(x.base + '/staff/lots?q=FIRST-1'); await p.getByText('FIRST-1').first().waitFor()
})
