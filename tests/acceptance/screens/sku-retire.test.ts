// A buyer takes a product out of the range and brings it back. What is still open for it is named first.
import test, { after, before } from 'node:test'
import assert from 'node:assert/strict'
import { setLang, site, small, sound } from '../lib/screens.ts'
import type { Site } from '../lib/screens.ts'

let x: Site
before(async () => { x = await site() }); after(() => x?.close())
const words = [['Hentikan produk', 'Selesaikan ini dulu:', 'Tidak ada yang tersisa untuk produk ini.', 'Produk sudah dihentikan.', 'Aktifkan lagi', 'Alasan', /masih punya stok/], ['Hentikan produk', 'Selesaikan ini dahulu:', 'Tiada apa-apa yang tinggal untuk produk ini.', 'Produk sudah dihentikan.', 'Aktifkan semula', 'Sebab', /masih ada stok/], ['Discontinue', 'Finish this first:', 'Nothing is left open for this product.', 'The product is retired.', 'Bring back', 'Reason', /still has stock/]] as const

for (const [market, size, lang] of [['ID', undefined, 0], ['MY', small, 1], ['MY', small, 2]] as const) test(`[R018] ${market} ${lang}: a product leaves the range and comes back`, async () => {
  const w = words[lang], p = await x.staff('buyer', market, '/staff', size), shot = async (n: string) => { if (process.env.SHOTS) await p.screenshot({ path: `${process.env.SHOTS}retire-${lang}-${n}.png` }) }; await setLang(p, lang)
  const ids = await p.evaluate(async code => { const all = (await (await fetch('/api/v1/staff/catalogue')).json()).items, k = all.find((y: any) => y.code === 'S01'), made = await (await fetch('/api/v1/staff/do/sku.save', { method: 'POST', headers: { 'content-type': 'application/json', 'x-rona': '1', 'idempotency-key': crypto.randomUUID() }, body: JSON.stringify({ scent: k.scent, code, kind: 'bottle', volume_ul: 15000, edition: 'e' + code }) })).json(); return { full: k.id, bare: made.id } }, 'GONE' + lang)
  await p.goto(x.base + '/staff/variants/' + ids.full); await p.getByRole('button', { name: w[0] }).click(); const d = p.locator('dialog[open]').last(); await d.getByText(w[1]).waitFor(); await d.getByLabel(w[5]).fill('x'); assert.deepEqual(await sound(p, 'what is left'), []); await shot('a'); await d.locator('button[type=submit]').click(); await d.getByText(w[6]).waitFor()
  await p.goto(x.base + '/staff/variants/' + ids.bare); await p.getByRole('button', { name: w[0] }).click(); await d.getByText(w[2]).waitFor(); await d.getByLabel(w[5]).fill('No longer made'); await shot('b'); await d.locator('button[type=submit]').click()
  await p.getByText(w[3]).first().waitFor(); await d.waitFor({ state: 'detached' }); assert.equal(await p.getByRole('button', { name: w[0] }).count(), 0); assert.deepEqual(await sound(p, 'out of the range'), []); await shot('c')
  await p.goto(x.base + '/staff/fragrances?part=variants'); await p.getByText('GONE' + lang).first().waitFor(); assert.match(await p.locator('main').innerText(), new RegExp(`GONE${lang}[\\s\\S]{0,120}$`), 'the last one of the list'); await shot('d')
  await p.goto(x.base + '/staff/variants/' + ids.bare); await p.getByRole('button', { name: w[4] }).click(); await d.getByLabel(w[5]).fill('Made again'); await d.locator('button[type=submit]').click(); await p.getByRole('button', { name: w[0] }).waitFor()
})
