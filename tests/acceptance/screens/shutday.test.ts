// A day on which the store is closed: the store page names who still counts on it, the schedule marks it, and the guest is told.
import test, { after, before } from 'node:test'
import assert from 'node:assert/strict'
import { setLang, site, small, sound } from '../lib/screens.ts'
import type { Site } from '../lib/screens.ts'

let x: Site
before(async () => { x = await site() }); after(() => x?.close())
type Row = Record<string, any>
const view = (p: any, path: string): Promise<Row> => p.evaluate(async (u: string) => (await fetch('/api/v1/staff/' + u)).json(), path), shot = async (p: any, name: string) => { if (process.env.SHOTS) await p.screenshot({ path: `${process.env.SHOTS}${name}.png`, fullPage: true }) }
const send = async (p: any, path: string, input: Row): Promise<Row> => { const a = await p.evaluate(async ([path, input]: any) => { const r = await fetch('/api/v1/' + path, { method: 'POST', headers: { 'content-type': 'application/json', 'x-rona': '1', 'idempotency-key': crypto.randomUUID() }, body: JSON.stringify(input) }), got = await r.json(); return r.ok ? got : { error: got } }, [path, input]); assert.equal(a.error, undefined, path + ' ' + JSON.stringify(a.error)); return a }
const act = (p: any, op: string, input: Row) => send(p, 'staff/do/' + op, input)

for (const [market, size, tz, zone] of [['ID', undefined, 'Asia/Jakarta', '+07:00'], ['MY', small, 'Asia/Kuala_Lumpur', '+08:00']] as const) test(`[R101] ${market}: guests of a day on which the store is closed`, async () => {
  const p = await x.staff('manager', market, '/staff', size), me = await view(p, 'me'), at = me.grants[0].location as string, day = new Date(Date.now() + 9 * 86400000).toLocaleDateString('en-CA', { timeZone: tz }), key = (market === 'ID' ? 'ABCDEFGH23' : 'HGFEDCBA32').repeat(4)
  const slot = (await act(p, 'slot.save', { location: at, service: 'consultation', starts: Date.parse(`${day}T14:00:00${zone}`), langs: '0,2', operator: me.staff, capacity: 3 })).id as string; await send(p, 'shop/book', { slot, name: 'Example Guest', secret: key, party: 2 })
  await act(p, 'hours.week', { location: at, week: Array(7).fill('10:00-22:00') }); await act(p, 'hours.day', { location: at, day, shut: true })
  for (const [lang, guests, closed, told] of [[0, 'Tamu yang sudah memesan kunjungan pada hari itu: 2.', 'Toko tutup hari itu', 'Toko tutup pada'], [1, 'Tetamu yang sudah menempah lawatan pada hari itu: 2.', 'Kedai tutup hari itu', 'Kedai tutup pada'], [2, 'Guests who booked a visit on that day: 2.', 'Store closed that day', 'The store is closed on']] as const) {
    await setLang(p, lang); await p.goto(x.base + '/staff/roster?part=hours'); if (!await p.getByText(guests).waitFor({ timeout: 8000 }).then(() => true, () => false)) throw new Error(p.url() + ' ' + (await p.locator('main').innerText()).slice(0, 600))
    assert.deepEqual(await sound(p, 'store ' + lang), []); await shot(p, `${market}-store-${lang}`)
    await p.locator('main li', { hasText: guests }).getByRole('link').first().click(); const box = p.locator('main section', { hasText: 'Example Guest' }).last(); await box.getByText(closed).waitFor(); assert.equal(await p.locator('main input[type=date]').first().inputValue(), day); assert.deepEqual(await sound(p, 'visits ' + lang), []); await shot(p, `${market}-visits-${lang}`)
    await p.goto(`${x.base}/${market.toLowerCase()}/${['id', 'ms', 'en'][lang]}/visit`); if (!lang) { await p.locator('details', { has: p.locator('#visit-key') }).locator('summary').click(); await p.locator('#visit-key').fill(key); await p.locator('#visit-key').press('Enter') } await p.locator('article').getByText(told).waitFor(); assert.deepEqual(await sound(p, 'guest ' + lang), []); await shot(p, `${market}-guest-${lang}`)
  }
})
