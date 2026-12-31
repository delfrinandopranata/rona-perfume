// The word for a tax class in the form of a product: only words with a rule are offered, and capitals make no second class.
import test, { after, before } from 'node:test'
import assert from 'node:assert/strict'
import { setLang, site, small, sound } from '../lib/screens.ts'
import type { Site } from '../lib/screens.ts'

let x: Site
before(async () => { x = await site() }); after(() => x?.close())
for (const [market, size, lang] of [['ID', undefined, 0], ['MY', small, 1], ['ID', small, 2]] as const) test(`[R043] ${market} ${lang}: a new product joins the tax class that has a rule`, async () => {
  const p = await x.staff('buyer', market, '/staff', size), code = 'WORD-' + lang, name = ['Produk baru', 'Produk baharu', 'New product'][lang]!, tax = [/^Kelas pajak/, /^Kelas cukai/, /^Tax class/][lang]!; await setLang(p, lang)
  const all = async () => (await p.evaluate(async () => (await fetch('/api/v1/staff/catalogue')).json())).items as Record<string, any>[], add = async (code: string, word: string, look = false) => {
    await p.goto(x.base + '/staff/fragrances'); await p.getByRole('button', { name }).first().click(); const d = p.locator('dialog[open]').last(), box = d.getByLabel(tax); await box.waitFor()
    const read = (): Promise<string[]> => box.evaluate((e: any) => [...(e.list?.options ?? [])].map((o: any) => o.value)); let offered = await read(); for (let i = 0; i < 40 && !offered.length; i++) { await p.waitForTimeout(100); offered = await read() }
    await d.locator('select').first().selectOption({ index: 1 }); await d.locator('select').nth(1).selectOption('bottle'); await d.getByLabel(/SKU|Kode|Kod|Code/).first().fill(code); await d.locator('input[inputmode]').first().fill('50'); await box.fill(word)
    if (look) { assert.deepEqual(await sound(p, 'the form of a product'), []); if (process.env.SHOTS) await p.screenshot({ path: `${process.env.SHOTS}${market}${lang}-taxword.png` }) }
    await d.locator('button[type=submit]').click(); await d.waitFor({ state: 'detached' }).catch(async () => assert.fail(await d.innerText())); return offered
  }
  assert.deepEqual(await add(code, ' COSMETIC ', true), ['cosmetic']); assert.equal((await all()).find(k => k.code === code)!.tax_class, 'cosmetic')
  await add(code + '-B', 'cosmetix'); assert.equal((await all()).find(k => k.code === code + '-B')!.tax_class, 'cosmetix', 'a new class stays possible'); assert.deepEqual(await add(code + '-C', 'cosmetic'), ['cosmetic'], 'a word without a rule is not offered')
})
