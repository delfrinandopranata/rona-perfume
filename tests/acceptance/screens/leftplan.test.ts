// Somebody leaves: the plan of their store says so, and their hours are on offer.
import test, { after, before } from 'node:test'
import assert from 'node:assert/strict'
import { setLang, site, small, sound } from '../lib/screens.ts'
import type { Site } from '../lib/screens.ts'

let x: Site
before(async () => { x = await site() }); after(() => x?.close())
type Row = Record<string, any>
const view = (p: any, path: string): Promise<Row> => p.evaluate(async (u: string) => (await fetch('/api/v1/staff/' + u)).json(), path)
const act = async (p: any, op: string, input: Row): Promise<Row> => { const [ok, a] = await p.evaluate(async ([op, input]: any) => { const r = await fetch('/api/v1/staff/do/' + op, { method: 'POST', headers: { 'content-type': 'application/json', 'x-rona': '1', 'idempotency-key': crypto.randomUUID() }, body: JSON.stringify(input) }); return [r.ok, await r.json()] }, [op, input]); assert.ok(ok, op + ' ' + JSON.stringify(a)); return a }
const shot = async (p: any, name: string) => { if (process.env.SHOTS) await p.screenshot({ path: `${process.env.SHOTS}${name}.png`, fullPage: true }) }

for (const [market, size, tz] of [['ID', undefined, 'Asia/Jakarta'], ['MY', small, 'Asia/Kuala_Lumpur']] as const) test(`${market}: the hours of somebody who left`, async () => {
  const p = await x.staff('manager', market, '/staff', size), at = (await view(p, 'me')).grants[0].location as string, day = new Date(Date.now() + 9 * 86400000).toLocaleDateString('en-CA', { timeZone: tz }), name = `${market.toLowerCase()}.adviser`
  const who = ((await view(p, `roster?at=${at}`)).people as Row[]).find(r => r.name === name)!; assert.ok(who, 'the adviser works here'); await act(p, 'roster.add', { location: at, staff: who.id, day, begins: '10:00', until: '17:00' })
  const o = await x.staff('owner', market, '/staff/people', size); await o.locator('main tr, main li').filter({ hasText: name }).getByRole('button', { name: ['Cabut akses', 'Batalkan akses', 'Revoke'][2] }).first().click()
  const d = o.getByRole('dialog'); await d.getByText('The hours planned for them are offered to colleagues.').waitFor(); assert.deepEqual(await sound(o, 'revoke'), []); await shot(o, `${market}-left-revoke`)
  await act(o, 'staff.suspend', { id: who.id, reason: 'Left' })
  for (const [lang, left, offers] of [[0, 'Tidak lagi bekerja di sini', 'Jam kerja yang ditawarkan'], [1, 'Tidak lagi bekerja di sini', 'Waktu kerja yang ditawarkan'], [2, 'No longer works here', 'Hours on offer']] as const) {
    await setLang(p, lang); await p.goto(`${x.base}/staff/roster?week=${day}`); await p.locator('main li').filter({ hasText: name }).getByText(left).first().waitFor(); await p.getByRole('heading', { name: offers }).waitFor(); assert.deepEqual(await sound(p, 'plan ' + lang), []); await shot(p, `${market}-left-plan-${lang}`)
  }
})
