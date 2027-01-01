// A correction of a fragrance on sale waits beside it, shows what differs, and is then published or discarded.
import test, { after, before } from 'node:test'
import assert from 'node:assert/strict'
import { setLang, site, small, sound } from '../lib/screens.ts'
import type { Site } from '../lib/screens.ts'

let x: Site
before(async () => { x = await site() }); after(() => x?.close())
const words = [['Ubah', /^Kesempatan/, 'Simpan', 'Ada perubahan yang belum ditayangkan', 'Tayangkan perubahan', 'Buang perubahan', 'Alasan', 'ada perubahan'], ['Ubah', /^Acara/, 'Simpan', 'Ada perubahan yang belum diterbitkan', 'Terbitkan perubahan', 'Buang perubahan', 'Sebab', 'ada perubahan'], ['Edit', /^Occasion/, 'Save', 'A change is not published yet', 'Publish the change', 'Discard the change', 'Reason', 'change waiting']] as const

for (const [market, size, lang] of [['ID', undefined, 0], ['MY', small, 1], ['MY', small, 2]] as const) test(`[R018] ${market} ${lang}: a correction waits beside the fragrance on sale`, async () => {
  const w = words[lang], p = await x.staff('marketing', market, '/staff', size), shot = async (n: string) => { if (process.env.SHOTS) await p.screenshot({ path: `${process.env.SHOTS}next-${lang}-${n}.png`, fullPage: n === 'b' }) }; await setLang(p, lang)
  const id = await p.evaluate(async () => (await (await fetch('/api/v1/staff/catalogue')).json()).scents.find((s: any) => s.slug.startsWith('pagi')).id), said = (op: string) => p.waitForResponse((r: any) => r.url().includes('/do/' + op)), d = p.locator('dialog[open]').last(), notice = p.getByText(w[3], { exact: true })
  const write = async (text: string) => { await p.getByRole('button', { name: w[0], exact: true }).click(); await d.getByLabel(w[1]).fill(text); const r = said('scent.save'); await d.getByRole('button', { name: w[2], exact: true }).click(); assert.equal((await r).status(), 200); await notice.waitFor() }
  await p.goto(x.base + '/staff/fragrances/' + id); await p.getByRole('button', { name: w[0], exact: true }).click(); assert.deepEqual(await sound(p, 'the form'), []); await shot('a'); await p.keyboard.press('Escape')
  await write('First ' + lang); await p.getByText('First ' + lang, { exact: true }).waitFor(); assert.deepEqual(await sound(p, 'a change waits'), []); await shot('b')
  await p.goto(x.base + '/staff/fragrances'); await p.getByText(w[7], { exact: true }).waitFor(); assert.deepEqual(await sound(p, 'the list'), []); await shot('c')
  await p.goto(x.base + '/staff/fragrances/' + id); await p.getByRole('button', { name: w[5] }).click(); const gone = said('scent.drop'); await d.locator('button[type=submit]').click(); assert.equal((await gone).status(), 200); await notice.waitFor({ state: 'detached' })
  await write('Second ' + lang); await p.getByRole('button', { name: w[4] }).click(); await d.getByLabel(w[6]).fill('Read'); const live = said('scent.publish'); await d.locator('button[type=submit]').click(); assert.equal((await live).status(), 200); await notice.waitFor({ state: 'detached' }); await p.getByText('Second ' + lang, { exact: true }).waitFor()
})
