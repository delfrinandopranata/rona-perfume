// A company that has just begun, by hand in the browser: from the owner's invitation link to the first sale. Every step is done on the page that "First steps" points to.
import test, { after, before } from 'node:test'
import assert from 'node:assert/strict'
import type { Locator, Page } from 'playwright'
import { totp } from '../../../platform/server/auth.ts'
import { setLang, site, sound } from '../lib/screens.ts'
import type { Site } from '../lib/screens.ts'

let x: Site
before(async () => { x = await site(5392, ['--empty']) }); after(() => x?.close())
const shots = process.env.SHOTS, today = new Date().toISOString().slice(0, 10), later = new Date(Date.now() + 300 * 86400000).toISOString().slice(0, 10), exact = (name: string | RegExp) => typeof name === 'string' ? { name, exact: true } : { name }

/** Presses a button that sends. A sensitive step asks for one more code. Each code works once, so it is the one after the sign-in. */
const codes = new Map<Page, () => Promise<string>>()
async function press(p: Page, button: Locator, done: Locator, state: 'visible' | 'detached' = 'detached') {
  await button.click(); const ask = p.getByRole('heading', { name: 'Confirm it is you' }), until = Date.now() + 8000
  while (Date.now() < until) {
    if (await ask.isVisible()) { const d = p.getByRole('dialog').last(); await d.getByLabel('Authenticator code').fill(await codes.get(p)!()); await d.getByRole('button', { name: 'Confirm', exact: true }).click(); await ask.waitFor({ state: 'detached' }) }
    if (state === 'visible' ? await done.isVisible() : !(await done.count())) return
    await p.waitForTimeout(50)
  }
  throw new Error(`Not done: ${await p.getByRole('dialog').last().innerText()}`)
}
/** Fills in what a form asks for. A field that is not named gets a fictional answer, and an optional one stays empty. */
async function fill(form: Locator, over: Record<string, string> = {}) {
  for (const f of await form.locator('input:visible,select:visible,textarea:visible').all()) {
    // A list of places or products may still be on its way.
    for (let i = 0; i < 40 && await f.evaluate((e: any) => e.tagName === 'SELECT' && ![...e.options].some((o: any) => o.value)); i++) await form.page().waitForTimeout(50)
    const e = await f.evaluate((e: any) => ({ label: (e.labels?.[0]?.textContent ?? e.getAttribute('aria-label') ?? '').trim(), tag: e.tagName, type: e.type, value: e.value, first: e.tagName === 'SELECT' ? [...e.options].find((o: any) => o.value)?.value : '' })), named = Object.keys(over).find(k => e.label.startsWith(k))
    if (e.type === 'checkbox') { if (named) await f.setChecked(true) } else if (e.tag === 'SELECT') { if (named) await f.selectOption({ label: over[named] }); else if (!e.value && e.first && !/optional/.test(e.label)) await f.selectOption(e.first) }
    else if (named) await f.fill(over[named]); else if (!e.value && !/optional/.test(e.label)) await f.fill(e.type === 'date' ? later : e.type === 'number' ? '1' : 'Example')
  }
}
/** Opens a button's form, fills it in and sends it. */
async function act(p: Page, button: string | RegExp, over: Record<string, string> = {}, submit: string | RegExp = button, before?: (d: Locator) => Promise<void>) {
  await p.getByRole('button', exact(button)).first().click(); const d = p.getByRole('dialog').last(); await d.waitFor(); await before?.(d); await fill(d, over)
  // Done when the form has gone, or when it says that a second person has to look.
  const close = d.getByRole('button', { name: 'Close', exact: true }).last(); await press(p, d.getByRole('button', exact(submit)).last(), d.locator('form')); if (await close.isVisible().catch(() => false)) await close.click(); await d.waitFor({ state: 'detached' })
}
const to = async (p: Page, path: string) => { await p.goto(x.base + path); await p.locator('main h1').first().waitFor() }
/** The code before the current one is refused as soon as the half minute turns, so it is not worked out in the last six seconds. */
const room = async (p: Page) => { const left = 30000 - Date.now() % 30000; if (left < 6000) await p.waitForTimeout(left + 50) }
/** Opens an invitation, adds the authenticator, keeps the key and signs in. */
async function join(link: string): Promise<Page> {
  const p = await x.page(); await p.goto(x.base + '/staff'); await setLang(p, 2); await p.goto('about:blank'); await p.goto(link); await p.getByRole('button', { name: 'Continue', exact: true }).click()
  const facts = async () => (await p.locator('code').allInnerTexts()).map(x => x.replace(/\s/g, '')); await p.locator('code').first().waitFor(); await p.getByRole('img', { name: 'QR code for the authenticator app' }).waitFor(); if (shots) await p.screenshot({ path: shots + '/walk-qr.png' }); const [secret] = await facts(), code = async (n: number) => totp(secret, Math.floor(Date.now() / 30000) + n)
  await room(p); await p.getByLabel('Authenticator code').fill(await code(-1)); await p.locator('button[type=submit]').click(); await p.getByText('Save both now').first().waitFor(); const [key] = await facts(); await p.locator('main button').last().click()
  await p.locator('input[type=password]').fill(key); await p.getByLabel('Authenticator code').fill(await code(0)); await p.locator('button[type=submit]').click(); await p.locator('main h1').first().waitFor(); await p.getByRole('heading', { name: 'Today' }).waitFor(); codes.set(p, () => code(1)); return p
}
/** Pastes a sheet and checks its rows. */
async function sheet(p: Page, kind: string, text: string) { await to(p, '/staff/onboarding'); await p.getByLabel('What it holds').selectOption(kind); await p.getByLabel('Or paste it here').fill(text); await p.getByRole('button', { name: /^Check \d+ rows?$/ }).click(); await p.getByRole('heading', { name: 'Row by row' }).waitFor() }
const next = async (owner: Page) => { await to(owner, '/staff/setup'); return (await owner.locator('li[aria-current=step] h3').innerText()).split('\n')[0] }

test('[R117] a new company reaches its first sale by hand', { timeout: 240000 }, async () => {
  const link = /id\.owner: (\S+)/.exec(x.said)![1].replace(/^http:\/\/[^/]+/, x.base), owner = await join(link), step = async (is: string) => { assert.equal(await next(owner), is); assert.deepEqual(await sound(owner, 'first steps, ' + is), []) }
  await step('Invite staff'); await to(owner, '/staff/people'); const team: Record<string, Page> = {}
  for (const [who, roles] of [['stock', ['Buyer', 'Marketing', 'Fragrance studio']], ['check', ['Finance', 'Product safety']], ['shop', ['Store manager', 'Cashier', 'Warehouse']]] as [string, string[]][]) {
    await owner.getByRole('button', exact('Invite staff')).click(); const d = owner.getByRole('dialog'); await d.getByLabel('Name', { exact: true }).fill('Fictional ' + who); await d.getByLabel('Username').fill('id.' + who)
    for (const [i, r] of roles.entries()) { if (i) await d.getByRole('button', { name: /another|add/i }).click(); await d.getByLabel('Role').nth(i).selectOption({ label: r }) }
    const made = d.locator('input[readonly]'); await press(owner, d.locator('button[type=submit]'), made, 'visible'); const at = await made.inputValue(); await d.getByRole('button', exact('Close')).last().click(); team[who] = await join(at)
  }
  const { stock, check, shop } = team
  /** The second person agrees to what waits. */
  const agree = async (p: Page) => { await to(p, '/staff/approvals'); await p.locator('main table button, main table a, main li button').first().click(); const d = p.getByRole('dialog'); await d.getByLabel('Reason').fill('Checked'); await press(p, d.getByRole('button', exact('Approve')), d) }
  /** A reviewed file: written by one person, sent for review, approved by another. */
  const send = async (p: Page) => { await p.locator('main table').first().locator('button, a').first().click(); const d = p.getByRole('dialog'); await d.getByLabel('Reason').fill('Ready'); await d.getByRole('button', { name: /review/i }).click(); await d.waitFor({ state: 'detached' }) }
  const approve = async (p: Page) => { await p.locator('main table').first().locator('button, a').first().click(); const d = p.getByRole('dialog'); await d.getByLabel('Reason').fill('Checked'); await press(p, d.getByRole('button', { name: /approve/i }), d) }

  await step('Add a store'); await to(owner, '/staff/organisation'); await act(owner, 'Add location', { Name: 'First store' })
  await step('Enter a payment account'); await to(owner, '/staff/organisation?tab=pay'); await act(owner, 'Change account'); await step('Enter a payment account'); await owner.getByText('Waiting for a check by: Fictional check').first().waitFor(); if (shots) await owner.screenshot({ path: shots + '/walk-wait.png' })
  await to(check, '/staff/setup'); await check.getByText('Waiting for you to check it.').waitFor(); await check.getByRole('link', { name: /^Check.*Enter a payment account/ }).click(); await check.waitForURL(/\/staff\/approvals/); await agree(check)
  await step('Approve the tax rule'); await to(check, '/staff/records/tax'); await act(check, 'New record', { 'Tax class': 'cosmetic', Rate: '1100', Starts: today }, 'Save'); await send(check); await to(owner, '/staff/records/tax'); await approve(owner)
  await step('Enter the products'); await sheet(stock, 'product', 'key,house,name,kind,ml,price,family,concentration,intensity\nA30,Rona,Pagi,bottle,30,389000,fresh,Eau de Parfum,2'); await act(stock, /^Create products/); await agree(check)
  await step('Publish the fragrance texts'); await to(stock, '/staff/fragrances'); await stock.getByRole('link', exact('Pagi')).click(); await stock.getByRole('button', exact('Edit')).click(); const d = stock.getByRole('dialog'); for (const shut = d.locator('details:not([open]) > summary'); await shut.count();) await shut.first().click()
  await fill(d, {}); await d.getByRole('button', exact('Save')).click(); await d.waitFor({ state: 'detached' }); await act(stock, 'Publish')
  await step('Approve the product files'); await to(stock, '/staff/market-files?part=dossier'); await act(stock, 'New record', {}, 'Save'); await send(stock); await to(check, '/staff/market-files?part=dossier'); await approve(check)
  await step('Enter and release stock'); await sheet(stock, 'opening', 'key,sku,lot,qty,unit_cost\n1,A30,FIRST-1,5,120000'); await act(stock, /^Create stock lots/); await agree(check)
  const lot = async (p: Page) => { await to(p, '/staff/lots'); await p.getByRole('link', { name: /FIRST-1/ }).first().click() }
  await step('Enter and release stock'); await owner.getByText('Lots waiting: 1').waitFor(); await lot(stock); await stock.getByRole('link', exact('Batch release file')).click(); await act(stock, 'New record', { Quality: 'Pass' }, 'Save'); await send(stock); await lot(check); await act(check, 'Approve file and release')
  await step('Add a till'); await to(shop, '/staff/till'); await shop.getByText('Your store has no till yet').waitFor(); await shop.getByRole('link', exact('First steps')).last().click(); await shop.getByRole('link', { name: /Add a till/ }).click(); await act(shop, 'New till')

  // The first sale in the store, for cash.
  await to(shop, '/staff/till'); await fill(shop.locator('main form'), { Cash: '0' }); await press(shop, shop.getByRole('button', exact('Open the till')), shop.getByRole('heading', { name: 'Example' }), 'visible')
  await shop.getByRole('button', { name: /Pagi/ }).first().click(); await shop.getByRole('button', exact('Cash, exact amount')).click(); const pay = shop.getByRole('dialog'); await press(shop, pay.locator('button[type=submit]'), pay); await shop.waitForURL(/\/receipt\?sale=1/); await shop.getByText(/389[.,]000/).first().waitFor(); assert.deepEqual(await sound(shop, 'first receipt'), [])
  if (shots) await shop.screenshot({ path: shots + '/walk-receipt.png', fullPage: true })

  // The web shop says that it is not open yet, and sells once two people have opened it.
  const buyer = await x.page(); await buyer.goto(x.base + '/id/en'); await buyer.getByRole('heading', { name: 'Our web shop is not open in this country' }).waitFor(); assert.deepEqual(await sound(buyer, 'closed shop'), []); if (shots) await buyer.screenshot({ path: shots + '/walk-closed.png' })
  await step('Web shop'); await act(owner, 'Open the web shop'); await agree(check); await buyer.goto(x.base + '/id/en/collection'); await buyer.getByText('Pagi').first().waitFor()
  // Later additions start from the same page. Delivery is on only once another person has approved the carrier's lane.
  const extra = (p: Page, name: string) => p.locator('li').filter({ has: p.getByRole('heading', { name: new RegExp('^' + name) }) })
  await to(shop, '/staff/setup'); await extra(shop, 'Delivery').getByText('Not on').waitFor(); await extra(shop, 'Delivery').getByRole('link').click(); await act(shop, 'New record', { Direction: 'Outward', Fee: '20000', 'Carrier accepts': 'yes' }, 'Save'); await send(shop)
  await to(check, '/staff/setup'); await extra(check, 'Delivery').getByText('Waiting for you to check it.').waitFor(); await extra(check, 'Delivery').getByRole('link').click(); await approve(check); await to(shop, '/staff/setup'); await extra(shop, 'Delivery').getByText('On', { exact: true }).waitFor(); assert.deepEqual(await sound(shop, 'additions'), []); if (shots) await shop.screenshot({ path: shots + '/walk-more.png', fullPage: true })
  await to(owner, '/staff/setup'); await owner.getByText('11 of 11').first().waitFor(); await act(owner, 'Close the web shop'); await buyer.goto(x.base + '/id/en/order'); assert.equal(await buyer.getByRole('heading', { name: 'Our web shop is not open' }).count(), 0, 'an order can still be opened')
  await buyer.locator('main input').first().waitFor()
})

for (const [lang, handle, name] of [[0, 'id.owner', 'Indonesian'], [1, 'my.owner', 'Malay']] as [number, string, string][]) test(`[R117] an owner signs in for the first time on a phone in ${name}`, { timeout: 60000 }, async () => {
  const fresh = await site(5394 + lang, ['--empty']); try {
    const link = new RegExp(handle.replace('.', '\\.') + ': (\\S+)').exec(fresh.said)![1].replace(/^http:\/\/[^/]+/, fresh.base), p = await fresh.page({ viewport: { width: 360, height: 740 }, isMobile: true, hasTouch: true }), look = async (n: string) => { assert.deepEqual(await sound(p, `${n}, ${name}`), []); if (shots) await p.screenshot({ path: `${shots}/first-${lang}-${n}.png`, fullPage: true }) }
    const words = [['Lanjut', 'Kode QR untuk aplikasi autentikator'], ['Teruskan', 'Kod QR untuk aplikasi pengesah']][lang], go = p.locator('button[type=submit]')
    await p.goto(fresh.base + '/staff'); await setLang(p, lang); await p.goto('about:blank'); await p.goto(link); await look('invitation'); await go.click(); await p.locator('code').waitFor(); await look('authenticator')
    // The phone cannot scan its own screen, so it gets the button for its own app. A computer gets the code to scan.
    assert.match((await p.locator('a[href^=otpauth]').getAttribute('href'))!, new RegExp('^otpauth://totp/RONA:' + handle)); assert.equal(await p.getByRole('img', { name: words[1] }).isVisible(), false)
    const secret = (await p.locator('code').innerText()).replace(/\s/g, ''), code = (n: number) => totp(secret, Math.floor(Date.now() / 30000) + n); await room(p); await p.locator('input[inputmode=numeric]').fill(await code(-1)); await go.click(); await p.locator('code').nth(1).waitFor(); await look('keys')
    const key = (await p.locator('code').first().innerText()).replace(/\s/g, ''); await p.locator('main button').last().click(); await look('sign-in'); await p.locator('input[type=password]').fill(key); await p.locator('input[inputmode=numeric]').fill(await code(0)); await go.click()
    await p.locator('input[type=password]').waitFor({ state: 'detached' }); await p.goto(fresh.base + '/staff/setup'); await p.locator('li[aria-current=step]').waitFor(); await look('first-steps')
  } finally { await fresh.close() }
})
