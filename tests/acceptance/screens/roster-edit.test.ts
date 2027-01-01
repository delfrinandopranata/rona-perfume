// The manager planned the wrong hours and changes them in the week, without removing the person.
import test, { after, before } from 'node:test'
import assert from 'node:assert/strict'
import { setLang, site, small, sound } from '../lib/screens.ts'
import type { Site } from '../lib/screens.ts'

let x: Site
before(async () => { x = await site() }); after(() => x?.close())
type Row = Record<string, any>
const words = ['Ubah jam', 'Ubah waktu', 'Change hours'] as const
const view = (p: any, path: string): Promise<Row> => p.evaluate(async (u: string) => (await fetch('/api/v1/staff/' + u)).json(), path), shot = async (p: any, name: string) => { if (process.env.SHOTS) await p.screenshot({ path: `${process.env.SHOTS}${name}.png` }) }
async function act(p: any, op: string, input: Row) { const a = await p.evaluate(async ([op, input]: any) => { const r = await fetch('/api/v1/staff/do/' + op, { method: 'POST', headers: { 'content-type': 'application/json', 'x-rona': '1', 'idempotency-key': crypto.randomUUID() }, body: JSON.stringify(input) }), got = await r.json(); return r.ok ? got : { error: got } }, [op, input]); assert.ok(!a.error, op + ' ' + JSON.stringify(a.error)); return a }

for (const [market, size, lang] of [['ID', undefined, 0], ['MY', small, 1], ['MY', small, 2]] as const) test(`[R017] ${market} ${lang}: planned hours are changed in the week`, async () => {
  const p = await x.staff('manager', market, '/staff', size), at = (await view(p, 'me')).grants[0].location, first = await view(p, 'roster?at=' + at), day = new Date(Date.parse(first.day) + (8 + lang) * 86400000).toISOString().slice(0, 10), who = first.people.find((q: Row) => !first.mine.some((m: Row) => m.staff === q.id)); await setLang(p, lang)
  const { id } = await act(p, 'roster.add', { location: at, staff: who.id, day, begins: '09:00', until: '17:00' }); await p.goto(x.base + '/staff/roster?week=' + day); const go = p.getByRole('button', { name: new RegExp(`^${words[lang]}.*09:00`) }).first(), d = p.locator('dialog[open]').last(); await go.scrollIntoViewIfNeeded(); assert.deepEqual(await sound(p, 'the week'), []); await shot(p, `hours-${lang}-a`)
  await go.click(); await d.locator('select').nth(0).selectOption('10:30'); await d.locator('select').nth(1).selectOption('19:00'); assert.deepEqual(await sound(p, 'the form'), []); await shot(p, `hours-${lang}-b`); const r = p.waitForResponse((r: any) => r.url().includes('/do/roster.edit')); await d.locator('button[type=submit]').click(); assert.equal((await r).status(), 200); await d.waitFor({ state: 'detached' })
  /* The sheet for printing holds the same hours, unseen. */ await p.locator('main .no-print').getByText('10:30–19:00').first().waitFor(); const now = (await view(p, `roster?at=${at}&week=${day}`)).items.find((i: Row) => i.id === id); assert.deepEqual([now.begins, now.until], ['10:30', '19:00'])
})
