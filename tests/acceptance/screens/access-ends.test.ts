// A marketplace shop whose access ends soon: the start page names it, and the page of the shop says what to do before it stops.
import test, { after, before } from 'node:test'
import assert from 'node:assert/strict'
import { setLang, site, small, sound } from '../lib/screens.ts'
import type { Site } from '../lib/screens.ts'

let x: Site
before(async () => { x = await site() }); after(() => x?.close())
type Row = Record<string, any>
const DAY = 86400000

/** No marketplace is connected here, so two shops are made to look connected on their way to the page. */
for (const [market, size] of [['ID', undefined], ['MY', small]] as const) test(`${market}: a shop whose access ends soon says so and names the step`, async () => {
  const p = await x.staff('channels', market, '/staff', size); let end = 0
  await p.route('**/api/v1/staff/channels*', async (r: any) => { const a = await r.fetch(), b = await a.json(); if (!b.connections) return r.fulfill({ response: a }); b.connections.slice(0, 2).forEach((c: Row, i: number) => { Object.assign(c, { mode: 'limited', missing: [], contract: true, sign_in: !i, renew_by: i ? null : b.now + 30 * DAY, grant_state: 'verified', grant_expires: b.now + (i ? 9 : 10) * DAY, last_ok: b.now, last_try: b.now, last_error: '', held: 0, stopped: null }) }); end = b.connections[0].grant_expires; await r.fulfill({ json: b }) })
  for (const view of ['work', 'console']) await p.route(`**/api/v1/staff/${view}*`, async (r: any) => { const a = await r.fetch(), b = await a.json(); if (Array.isArray(b.work)) b.work.unshift({ id: 'access', n: 2, late: 0, href: '/staff/channels', since: null }); await r.fulfill({ json: b }) })
  for (const [lang, job, renew, again, step] of [[0, 'Toko marketplace yang izinnya hampir habis atau perlu dicek', 'Toko berjalan, tetapi izinnya hampir habis.', 'Toko berjalan, tetapi izinnya perlu segera dicek lagi.', ['Perbarui izin', 'Cek toko sekarang']], [1, 'Kedai marketplace yang kebenarannya hampir tamat atau perlu disemak', 'Kedai berjalan, tetapi kebenarannya hampir tamat.', 'Kedai berjalan, tetapi kebenarannya perlu disemak semula tidak lama lagi.', ['Perbaharui kebenaran', 'Semak kedai sekarang']], [2, 'Marketplace shops whose access ends soon or needs a check', 'The shop works, but its access runs out soon.', 'The shop works, but its access has to be checked again soon.', ['Renew access', 'Check the shop now']]] as const) {
    const shot = async (name: string) => { if (process.env.SHOTS) await p.screenshot({ path: `${process.env.SHOTS}${market}-ends-${name}-${lang}.png` }) }
    await setLang(p, lang); await p.goto(x.base + '/staff'); await p.locator('main a', { hasText: job }).first().waitFor(); assert.deepEqual(await sound(p, 'start ' + lang), []); await shot('start')
    await p.locator('main a', { hasText: job }).first().click(); const list = p.locator('main'); for (const say of [renew, again]) await list.getByText(say).waitFor(); assert.deepEqual(await sound(p, 'shops ' + lang), []); await shot('shops')
    for (const [i, say] of [renew, again].entries()) {
      await list.getByRole('listitem').filter({ hasText: say }).getByRole('button').click(); const d = p.locator('dialog[open]'); await d.getByRole('button', { name: step[i], exact: true }).first().waitFor(); assert.deepEqual(await sound(p, `shop ${i} ${lang}`), []); await shot('shop' + i)
      if (!i) { const day = new Intl.DateTimeFormat('en', { day: 'numeric', timeZone: market === 'ID' ? 'Asia/Jakarta' : 'Asia/Kuala_Lumpur' }).format(end); assert.match((await d.innerText()).replace(/\s+/g, ' '), new RegExp(`(Access lasts until|Izin berlaku sampai|Kebenaran sah hingga) ${day} `), 'the day on which the shop stops, not that of the token') }
      await p.keyboard.press('Escape'); await d.waitFor({ state: 'detached' })
    }
  }
})
