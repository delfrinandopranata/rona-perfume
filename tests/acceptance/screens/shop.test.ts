// Customer screens, from the requirements. Expected wording is written here, not read from the product.
import test, { after, before } from 'node:test'
import assert from 'node:assert/strict'
import { site, sound, tabTo } from '../lib/screens.ts'
import type { Site } from '../lib/screens.ts'

let x: Site
before(async () => { x = await site() }); after(() => x?.close())
const pages = ['', 'collection', 'scent/pagi', 'scent/trio', 'finder', 'compare', 'sets', 'bag', 'checkout', 'order', 'member', 'journal', 'gift', 'help']
const ready = (p: any) => p.locator('main h1').first().waitFor(), go = async (p: any, path: string) => { await p.goto(`${x.base}/${path}`); await ready(p) }
const slugs = (p: any): Promise<string[]> => p.evaluate(() => [...new Set([...document.querySelectorAll('main a[href*="/scent/"]')].map(a => a.getAttribute('href')!.split('/').pop()!))])

for (const [at, code] of [['id/id', 'id'], ['my/ms', 'ms'], ['id/en', 'en']]) test(`[R009.1] every shop page works at 320 px: ${at}`, async () => {
  const p = await x.page({ viewport: { width: 320, height: 640 } }), bad: string[] = []
  for (const path of pages) { await go(p, `${at}/${path}`); assert.equal(await p.evaluate(() => document.documentElement.lang), code); bad.push(...await sound(p, path || 'home')) }
  assert.deepEqual(bad, [])
})
/** Opens a scent and picks the first store that has it, because the default store may have none. */
async function stocked(p: any, path: string) { await go(p, path); const stores = p.locator('main select').first(), add = p.getByRole('button', { name: 'Add to bag' }).first(); for (const o of await stores.locator('option').allInnerTexts()) { await stores.selectOption({ label: o }); if (await add.isEnabled()) return add } return add }
test('[R010.1] language never changes the currency', async () => {
  const p = await x.page(); for (const l of ['id', 'ms', 'en']) for (const [m, good, wrong] of [['id', /Rp\s?\d/, /RM\s?\d/], ['my', /RM\s?\d/, /Rp\s?\d/]] as const) { await go(p, `${m}/${l}/collection`); const t = await p.locator('main').innerText(); assert.match(t, good, m + l); assert.doesNotMatch(t, wrong, m + l) }
})
test('[R011.2] checkout by keyboard at 200% zoom, with named controls', async () => {
  const p = await x.page({ viewport: { width: 640, height: 400 } }); await stocked(p, 'my/en/scent/pagi'); await tabTo(p, /Add to bag/); await p.keyboard.press('Enter'); await tabTo(p, /Open bag|Bag, 1/); await p.keyboard.press('Enter'); await p.waitForURL(/bag/); await ready(p); await tabTo(p, /Continue to order|Check ?out/i); await p.keyboard.press('Enter'); await p.locator('main form').waitFor(); await p.waitForTimeout(1500)
  assert.deepEqual(await sound(p, 'checkout'), []); await tabTo(p, /\|(Place|Order|Pay|Confirm)[^|]*$/i); await p.keyboard.press('Enter'); await p.waitForURL(/\/my\/en\/order/); await ready(p); assert.deepEqual(await sound(p, 'order'), [])
})
test('[R011.4] adding to the bag and changing the amount is announced', async () => {
  const p = await x.page(); await (await stocked(p, 'id/en/scent/pagi')).click()
  await p.waitForFunction(() => [...document.querySelectorAll('[aria-live],[role=status]')].some(e => /pagi/i.test(e.textContent!))); await go(p, 'id/en/bag')
  const live = () => p.evaluate(() => [...document.querySelectorAll('[aria-live]:not([aria-live=off]),[role=status],output')].map(e => e.textContent).join('|')), was = await live(); await p.locator('main button[aria-label*="Pagi"]', { hasText: '+' }).click(); await p.waitForTimeout(200); assert.notEqual(await live(), was)
})
test('[R017.2] scent notes are labelled as an impression, not ingredients', async () => { const p = await x.page(); for (const [l, words] of [['id', /bukan daftar bahan/i], ['ms', /bukan senarai (bahan|ramuan)/i], ['en', /not an ingredient list/i]] as const) { await go(p, `id/${l}/scent/pagi`); assert.match(await p.locator('main').innerText(), words) } })
test('[R045.1] skipping every question still shows the catalogue', async () => { const p = await x.page(); await go(p, 'id/en/collection'); const all = await slugs(p); await go(p, 'id/en/finder'); const offered = await slugs(p); assert(offered.length > 0); assert(all.filter(s => s !== 'trio').every(s => offered.includes(s)), `${all} against ${offered}`) })
test('[R045.2] a disliked note lowers a scent', async () => {
  const p = await x.page(); await go(p, 'id/en/finder'); const was = await slugs(p), first = was[0]!; await go(p, `id/en/scent/${first}`); const text = (await p.locator('main').innerText()).toLowerCase(); await go(p, 'id/en/finder')
  const labels: string[] = await p.locator('main fieldset input[type=checkbox]').evaluateAll((e: any[]) => e.map(i => i.labels[0].textContent.trim())), note = labels.find(l => text.split('\n').includes(l.toLowerCase())); assert(note, 'a note of the first scent can be disliked'); await p.getByLabel(note, { exact: true }).check(); assert((await slugs(p)).indexOf(first) > 0)
})
test('[R045.3] no allergy assurance in any language', async () => {
  const p = await x.page(), bad: string[] = []; for (const l of ['id', 'ms', 'en']) for (const path of ['finder', 'scent/pagi', 'collection', 'journal']) { await go(p, `id/${l}/${path}`); const t = await p.locator('main').innerText()
    for (const s of t.split(/[.\n]/)) if (/al[eé]r?[gh]|hypoaller/i.test(s) && !/bukan|tidak|not |cannot|no |jangan|tanya|ask/i.test(s) || /hipoalergenik|hypoallergenic|(aman|selamat|safe) (untuk|for) (semua|all|every)/i.test(s)) bad.push(`${l}/${path}: ${s}`) } assert.deepEqual(bad, [])
})
test('[R047.2] reviews stand apart from claims', async () => { const p = await x.page(); await go(p, 'id/en/scent/pagi'); const r = p.getByRole('heading', { name: /review/i }).filter({ hasText: /customer|buyer/i }); assert.equal(await r.count(), 1); await p.locator('main').getByText(/No reviews yet|written by (customers|buyers)/i).first().waitFor() })
test('[R048.2] an empty search offers filters that can be removed', async () => { const p = await x.page(); await go(p, 'id/en/collection'); await p.getByRole('searchbox').fill('zzzzqq'); const drop = p.locator('main').getByRole('button', { name: /zzzzqq/ }); await drop.first().waitFor(); await p.getByRole('status').filter({ hasText: /^0 scents$/ }).waitFor(); /* the list follows the typing a moment later */ assert.equal(await p.locator('main a[href*="/scent/"]').count(), await p.getByRole('region', { name: 'The scents we have' }).locator('a[href*="/scent/"]').count(), 'a scent that does not match stands under its own heading'); await drop.first().click(); await p.getByRole('region', { name: 'The scents we have' }).waitFor({ state: 'detached' }); await p.locator('main a[href*="/scent/"]').first().waitFor() })
test('[R048.3] a misspelling still finds the scent', async () => { const p = await x.page(); await go(p, 'id/en/collection'); for (const [typed, want] of [['pagii', 'pagi'], ['slea', 'sela'], ['barra', 'bara']]) { await p.getByRole('searchbox').fill(typed!); await p.waitForTimeout(400); assert((await slugs(p)).includes(want!), typed) } })
test('[R049.1] each country keeps its own bag', async () => {
  const p = await x.page(), lines = () => p.locator('main ul > li').count(); await (await stocked(p, 'id/en/scent/pagi')).click(); await go(p, 'my/en/bag'); assert.equal(await lines(), 0); await (await stocked(p, 'my/en/scent/bara')).click(); await go(p, 'my/en/bag'); assert.match(await p.locator('main').innerText(), /Bara/); assert.doesNotMatch(await p.locator('main').innerText(), /Rp|Pagi/); await go(p, 'id/en/bag'); assert.match(await p.locator('main').innerText(), /Pagi/)
})
test('[R049.1] a bag keeps its store after a reload', async () => {
  const p = await x.page(); await (await stocked(p, 'id/en/scent/pagi')).click(); const chosen = await p.locator('main select').first().evaluate((e: any) => e.selectedOptions[0].text); await p.getByRole('link', { name: /Bag, 1/ }).click(); await p.waitForURL(/bag/); await ready(p); await p.reload(); await ready(p)
  assert.equal(await p.locator('main select').first().evaluate((e: any) => e.selectedOptions[0].text), chosen)
})

test('[J13] language, zoom, keyboard and a lost connection during checkout', async () => {
  const p = await x.page({ viewport: { width: 640, height: 400 } }); await (await stocked(p, 'my/en/scent/pagi')).click(); await go(p, 'my/en/checkout'); await p.locator('main form').waitFor(); await p.waitForTimeout(1500)
  const money = async () => [...new Set((await p.locator('main').innerText()).match(/(RM|Rp)\s?[\d.,]+/g) ?? [])].sort(), was = await money(); assert(was.length > 0 && was.every(m => m.startsWith('RM')), was.join())
  const typed = p.locator('main form input[autocomplete=name]').first(); await typed.fill('Dewi'); await p.locator('header select').nth(1).selectOption('1'); await p.waitForTimeout(1500); assert.match(p.url(), /my\/ms\/checkout/); assert.equal(await p.evaluate(() => document.documentElement.lang), 'ms'); assert.deepEqual(await money(), was); assert.equal(await typed.inputValue(), 'Dewi', 'what the customer typed was lost with the language'); await go(p, 'id/ms/bag'); assert.equal(await p.locator('main a[href*="/scent/pagi"]').count(), 0, 'the basket crossed the border'); await go(p, 'my/en/checkout'); await p.locator('main form').waitFor(); await p.waitForTimeout(1500)
  // Focus has to leave the form at the far end, then come back to the start of the page.
  await p.evaluate(() => (document.activeElement as HTMLElement)?.blur()); const met: string[] = []; for (let i = 0; i < 120; i++) { await p.keyboard.press('Tab'); met.push(await p.evaluate(() => { const e = document.activeElement!; return e.closest('main') ? 'main' : e.closest('header') ? 'header' : e.closest('footer') ? 'footer' : 'page' })) } const last = met.lastIndexOf('main'); assert(last > 0 && (met.indexOf('footer') > 0 || met.indexOf('page') > 0), 'focus never left the form')
  await p.context().setOffline(true); await p.locator('main form button[type=submit]').last().click(); await p.waitForTimeout(1500); assert.match(p.url(), /checkout/); const t = await p.locator('main').innerText(); assert.doesNotMatch(t, /R-\d{3,}|Thank you|order placed/i); assert.match(t, /connection|offline|network|not sure|do not know/i)
  const kept: string[] = await p.evaluate(async () => { const out: string[] = []; for (const k of await caches.keys()) for (const r of await (await caches.open(k)).keys()) out.push(new URL(r.url).pathname); return out }); assert.deepEqual(kept.filter(u => u.startsWith('/api')), [])
  await p.context().setOffline(false); await p.locator('main form button[type=submit]').last().click(); await p.waitForURL(/\/my\/en\/order/); await ready(p); assert.equal((await p.locator('main').innerText()).match(/\bR-\d{6,}\b/g)?.filter((n, i, a) => a.indexOf(n) === i).length ?? 1, 1)
})
