// The manager wrote hours down for the wrong person and takes them off. The person reads why.
import test, { after, before } from 'node:test'
import assert from 'node:assert/strict'
import { setLang, site, small, sound } from '../lib/screens.ts'
import type { Site } from '../lib/screens.ts'

let x: Site
before(async () => { x = await site() }); after(() => x?.close())
type Row = Record<string, any>
const words = [['Hapus', 'Jam kerja yang dihapus'], ['Buang', 'Waktu kerja yang dibuang'], ['Remove', 'Removed hours']] as const
const view = (p: any, path: string): Promise<Row> => p.evaluate(async (u: string) => (await fetch('/api/v1/staff/' + u)).json(), path), shot = async (p: any, name: string) => { if (process.env.SHOTS) await p.screenshot({ path: `${process.env.SHOTS}${name}.png` }) }
async function act(p: any, op: string, input: Row) { const a = await p.evaluate(async ([op, input]: any) => { const r = await fetch('/api/v1/staff/do/' + op, { method: 'POST', headers: { 'content-type': 'application/json', 'x-rona': '1', 'idempotency-key': crypto.randomUUID() }, body: JSON.stringify(input) }), got = await r.json(); return r.ok ? got : { error: got } }, [op, input]); assert.ok(!a.error, op + ' ' + JSON.stringify(a.error)); return a }

for (const [market, size, lang] of [['ID', undefined, 0], ['MY', small, 1], ['MY', small, 2]] as const) test(`${market} ${lang}: hours that nobody worked are taken off`, async () => {
  const p = await x.staff('manager', market, '/staff', size), at = (await view(p, 'me')).grants[0].location, who = (await view(p, 'attendance?at=' + at)).people.find((q: Row) => q.name.includes('cashier')), H = 3600000, came = Math.floor((Date.now() - (30 + 24 * lang) * H) / 60000) * 60000, why = `Wrong person ${lang}`; assert.ok(who); await setLang(p, lang)
  const { id } = await act(p, 'attend.add', { location: at, staff: who.id, came, left: came + 2 * H }), day = new Date(came + 7 * H).toISOString().slice(0, 10), week = (await view(p, `attendance?at=${at}&week=${day}`)).week, here = (await view(p, 'attendance?at=' + at)).week; await p.goto(x.base + '/staff/roster?part=worked')
  if (week !== here) await p.getByRole('button', { name: ['Minggu sebelumnya', 'Minggu sebelumnya', 'Previous week'][lang], exact: true }).first().click()
  const go = p.getByRole('button', { name: new RegExp(`^${words[lang][0]}.*${who.name}`) }).first(), d = p.locator('dialog[open]').last(); await go.scrollIntoViewIfNeeded(); assert.deepEqual(await sound(p, 'the week'), []); await shot(p, `gone-${lang}-a`)
  await go.click(); await d.locator('textarea, input[type=text]').first().fill(why); assert.deepEqual(await sound(p, 'the form'), []); await shot(p, `gone-${lang}-b`); const r = p.waitForResponse((r: any) => r.url().includes('/do/attend.drop')); await d.locator('button[type=submit]').click(); assert.equal((await r).status(), 200); await d.waitFor({ state: 'detached' })
  await p.getByRole('heading', { name: words[lang][1], exact: true }).scrollIntoViewIfNeeded(); await p.getByText(new RegExp(why)).first().waitFor(); assert.deepEqual(await sound(p, 'the removed hours'), []); await shot(p, `gone-${lang}-c`)
  const own = await x.staff('cashier', market, '/staff', size), seen = await view(own, `attendance?at=${at}&week=${day}`); assert.ok(seen.gone.some((g: Row) => g.id === id && g.reason === why)); assert.ok(!seen.items.some((i: Row) => i.id === id))
})
