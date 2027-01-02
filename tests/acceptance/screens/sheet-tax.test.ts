// A product list with tax classes: the sheet shows them, and says before anything is made which ones no rule covers.
import test, { after, before } from 'node:test'
import assert from 'node:assert/strict'
import { setLang, site, small, sound } from '../lib/screens.ts'
import type { Site } from '../lib/screens.ts'

let x: Site
before(async () => { x = await site() }); after(() => x?.close())
const text = ['Kode;Merek;Nama Produk;Jenis;Ukuran;Harga;Keluarga aroma;Konsentrasi;Intensitas;Kelas pajak', 'TX1;Rona;Lilin;bottle;30;5000;fresh;Eau de Parfum;2;candle', 'TX2;Rona;Lilin Dua;bottle;50;6000;fresh;Eau de Parfum;2;'].join('\n')
const said = [[/Kelas pajak produk ini: candle \(1\), cosmetic \(1\)/, /Belum ada aturan pajak yang berlaku untuk kelas: candle\./], [/Kelas cukai produk ini: candle \(1\), cosmetic \(1\)/, /Belum ada peraturan cukai yang berkuat kuasa untuk kelas: candle\./], [/Tax classes of these products: candle \(1\), cosmetic \(1\)/, /No tax rule is in force for class: candle\./]]

for (const [market, size, lang] of [['ID', undefined, 0], ['MY', small, 1], ['MY', small, 2]] as const) test(`[R117 R043] ${market} ${lang}: a product list shows its tax classes and the one without a rule`, async () => {
  const p = await x.staff('buyer', market, '/staff', size); await setLang(p, lang); await p.goto(x.base + '/staff/onboarding'); await p.getByText('intensity, tax_class').waitFor()
  await p.locator('main input[type=file]').setInputFiles({ name: 'harga.csv', mimeType: 'text/csv', buffer: Buffer.from(text.replaceAll('TX', 'TX' + lang)) })
  assert.equal(await p.getByLabel([/^Kelas pajak/, /^Kelas cukai/, /^Tax class/][lang]).inputValue(), '9', 'the column is found by its name')
  await p.getByRole('button', { name: /2/ }).filter({ hasText: /Periksa|Semak|Check/ }).click(); await p.getByText(said[lang][0]).waitFor(); await p.getByText(said[lang][1]).waitFor()
  assert.deepEqual(await sound(p, 'a list with tax classes'), []); if (process.env.SHOTS) await p.screenshot({ path: `${process.env.SHOTS}sheettax-${lang}.png`, fullPage: true })
})
