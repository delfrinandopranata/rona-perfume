// A cashier hears of changed working hours on the start page and says that they have read them.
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

for (const [market, size, tz] of [['ID', undefined, 'Asia/Jakarta'], ['MY', small, 'Asia/Kuala_Lumpur']] as const) test(`${market}: changed hours on the start page and in the plan`, async () => {
  const boss = await x.staff('manager', market, '/staff', size), p = await x.staff('cashier', market, '/staff', size), who = (await view(p, 'me')).staff as string, at = (await view(boss, 'me')).grants[0].location as string, on = (n: number) => new Date(Date.now() + n * 86400000).toLocaleDateString('en-CA', { timeZone: tz })
  const add = async (n: number) => (await act(boss, 'roster.add', { location: at, staff: who, day: on(n), begins: '10:00', until: '17:00' })).id as string, gone = await add(3); await act(p, 'roster.read', { ids: ((await view(p, 'roster')).news as Row[]).map(r => r.id) }); await act(boss, 'roster.drop', { id: gone }); await add(4); await act(boss, 'dayoff.answer', { id: (await act(p, 'dayoff.ask', { first: on(20), last: on(22) })).id, grant: true })
  for (const [lang, title, fresh, removed, agreed, read] of [[0, 'Kabar jadwal kerja Anda', 'Baru', 'Dihapus', 'Libur disetujui', 'Sudah saya baca'], [1, 'Berita jadual kerja anda', 'Baharu', 'Dibuang', 'Cuti diluluskan', 'Saya sudah baca'], [2, 'News about your work plan', 'New', 'Removed', 'Days off agreed', 'I have read this']] as const) {
    await setLang(p, lang); await p.goto(x.base + '/staff'); await p.locator('main').getByText(title).first().waitFor(); assert.deepEqual(await sound(p, 'start ' + lang), []); await shot(p, `${market}-news-start-${lang}`)
    await p.goto(x.base + '/staff/roster'); const box = p.locator('main section').filter({ has: p.getByRole('heading', { name: title }) }).last(); await box.getByText(fresh, { exact: true }).waitFor(); await box.getByText(removed, { exact: true }).waitFor(); await box.getByText(agreed, { exact: true }).waitFor(); assert.deepEqual(await sound(p, 'plan ' + lang), []); await shot(p, `${market}-news-plan-${lang}`)
    if (lang === 2) { await box.getByRole('button', { name: read }).click(); await p.getByRole('heading', { name: title }).waitFor({ state: 'detached' }); assert.equal((await view(p, 'roster')).news, undefined) } else await box.getByRole('button', { name: read }).waitFor()
  }
})
