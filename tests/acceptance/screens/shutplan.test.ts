// The store closes on a day for which people are planned: its hours say so and lead to the plan, which says it too.
import test, { after, before } from 'node:test'
import assert from 'node:assert/strict'
import { setLang, site, small, sound } from '../lib/screens.ts'
import type { Site } from '../lib/screens.ts'

let x: Site
before(async () => { x = await site() }); after(() => x?.close())
type Row = Record<string, any>
const view = (p: any, path: string): Promise<Row> => p.evaluate(async (u: string) => (await fetch('/api/v1/staff/' + u)).json(), path)
const act = async (p: any, op: string, input: Row): Promise<Row> => { const [ok, a] = await p.evaluate(async ([op, input]: any) => { const r = await fetch('/api/v1/staff/do/' + op, { method: 'POST', headers: { 'content-type': 'application/json', 'x-rona': '1', 'idempotency-key': crypto.randomUUID() }, body: JSON.stringify(input) }); return [r.ok, await r.json()] }, [op, input]); assert.ok(ok, op + ' ' + JSON.stringify(a)); return a }

for (const [market, size, tz] of [['ID', undefined, 'Asia/Jakarta'], ['MY', small, 'Asia/Kuala_Lumpur']] as const) test(`${market}: people planned on a day that is closed`, async () => {
  const p = await x.staff('manager', market, '/staff', size), me = await view(p, 'me'), at = me.grants[0].location as string, day = new Date(Date.now() + 16 * 86400000).toLocaleDateString('en-CA', { timeZone: tz })
  await act(p, 'roster.add', { location: at, staff: me.staff, day, begins: '10:00', until: '17:00' }); await act(p, 'hours.week', { location: at, week: Array(7).fill('10:00-22:00') }); await act(p, 'hours.day', { location: at, day, shut: true })
  for (const [lang, said, go, told] of [[0, 'Orang yang dijadwalkan bekerja pada hari itu: 1.', 'Lihat jadwal kerja', 'Toko tutup, tetapi ada orang yang dijadwalkan.'], [1, 'Orang yang dijadualkan bekerja pada hari itu: 1.', 'Lihat jadual kerja', 'Kedai tutup, tetapi ada orang yang dijadualkan.'], [2, 'People planned to work on that day: 1.', 'See the work plan', 'The store is closed, but people are planned.']] as const) {
    await setLang(p, lang); await p.goto(x.base + '/staff/roster?part=hours'); await p.getByText(said).waitFor(); assert.deepEqual(await sound(p, 'hours ' + lang), []); if (process.env.SHOTS) await p.screenshot({ path: `${process.env.SHOTS}${market}-shuthours-${lang}.png`, fullPage: true })
    await p.getByRole('link', { name: go }).click(); await p.locator('main').getByText(told).waitFor(); assert.deepEqual(await sound(p, 'plan ' + lang), []); if (process.env.SHOTS) await p.screenshot({ path: `${process.env.SHOTS}${market}-shutplan-${lang}.png`, fullPage: true })
  }
})
