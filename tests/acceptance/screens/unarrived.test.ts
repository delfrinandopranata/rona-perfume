// A transfer that stays on the road: the list says when it left and for how long.
import test, { after, before } from 'node:test'
import assert from 'node:assert/strict'
import { setLang, site, small, sound } from '../lib/screens.ts'
import type { Site } from '../lib/screens.ts'

let x: Site
before(async () => { x = await site() }); after(() => x?.close())
for (const [market, size] of [['ID', undefined], ['MY', small]] as const) test(`${market}: goods on the road for days`, async () => {
  const p = await x.staff('warehouse', market, '/staff', size), ago = (n: number) => Date.now() - n * 86400000 - 60000
  // The server's own answer with four transfers of different age, because its clock can not be moved here.
  await p.route('**/api/v1/staff/lots**', async (r: any) => { const a = await (await r.fetch()).json(), l = a.items[0]; await r.fulfill({ json: { ...a, transfers: [0, 3, 8, null].map((n, i) => ({ id: 'tr_' + i, lot: l.id, lot_code: l.code, name: l.name, from_loc: 'a', to_loc: 'b', sent: 4 + i, received: null, state: 'sent', sent_at: n === null ? null : ago(n) })) } }) })
  await p.route('**/api/v1/staff/work**', async (r: any) => r.fulfill({ json: { ...(await (await r.fetch()).json()), work: [{ id: 'unarrived', n: 1, late: 0, since: ago(8), href: '/staff/transfers' }] } })); await p.route('**/api/v1/staff/console**', async (r: any) => r.fulfill({ json: { ...(await (await r.fetch()).json()), work: [{ id: 'unarrived', n: 1, late: 0, since: ago(8), href: '/staff/transfers' }] } }))
  for (const [lang, job, three, eight, sent] of [[0, 'Kiriman keluar yang belum diterima', '3 hari di jalan', '8 hari di jalan', 'Dikirim pada'], [1, 'Pindahan keluar yang belum diterima', '3 hari di jalan', '8 hari di jalan', 'Dihantar pada'], [2, 'Sent goods that nobody received yet', '3 days on the road', '8 days on the road', 'Sent on']] as const) {
    await setLang(p, lang); await p.goto(x.base + '/staff'); await p.locator('main').getByText(job).first().waitFor(); assert.deepEqual(await sound(p, 'start ' + lang), [])
    await p.goto(x.base + '/staff/transfers'); await p.locator('main').getByText(three).waitFor(); await p.locator('main').getByText(eight).waitFor(); assert((await p.locator('main table').innerText()).includes(sent), sent); assert.equal(await p.locator('main').getByText(/hari di jalan|days on the road/).count(), 2, 'a fresh one and one without a time carry no mark'); assert.deepEqual(await sound(p, 'transfers ' + lang), []); if (process.env.SHOTS) await p.screenshot({ path: `${process.env.SHOTS}${market}-road-${lang}.png`, fullPage: true })
  }
})
