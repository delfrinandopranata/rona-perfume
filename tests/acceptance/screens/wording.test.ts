// A supply and a point of the store check get better words, on a laptop and a phone.
import test, { after, before } from 'node:test'
import assert from 'node:assert/strict'
import { setLang, site, small, sound } from '../lib/screens.ts'
import type { Site } from '../lib/screens.ts'

let x: Site
before(async () => { x = await site() }); after(() => x?.close())
type Row = Record<string, any>
const view = (p: any, path: string): Promise<Row> => p.evaluate(async (u: string) => (await fetch('/api/v1/staff/' + u)).json(), path), shot = async (p: any, name: string) => { if (process.env.SHOTS) await p.screenshot({ path: `${process.env.SHOTS}${name}.png` }) }
async function act(p: any, op: string, input: Row) { const a = await p.evaluate(async ([op, input]: any) => { const r = await fetch('/api/v1/staff/do/' + op, { method: 'POST', headers: { 'content-type': 'application/json', 'x-rona': '1', 'idempotency-key': crypto.randomUUID() }, body: JSON.stringify(input) }), got = await r.json(); return r.ok ? got : { error: got } }, [op, input]); assert.ok(!a.error, op + ' ' + JSON.stringify(a.error)); return a }
const words = [['Ubah nama', 'Ubah kalimat'], ['Tukar nama', 'Ubah ayat'], ['Change the name', 'Change the words']] as const
for (const [market, size, lang] of [['ID', undefined, 0], ['MY', small, 1], ['MY', small, 2]] as const) test(`${market} ${lang}: a supply and a point get better words`, async () => {
  const p = await x.staff('manager', market, '/staff', size), at = (await view(p, 'me')).grants[0].location; await setLang(p, lang); await act(p, 'supplies.add', { location: at, thing: `Smal bags ${lang}` })
  const change = async (p: any, path: string, label: string, was: string, now: string, op: string, name: string) => {
    await p.goto(x.base + path); const go = p.getByRole('button', { name: new RegExp(`^${label}.*${was}$`) }), d = p.locator('dialog[open]').last(); await go.scrollIntoViewIfNeeded(); assert.deepEqual(await sound(p, 'the list'), []); await shot(p, `wor-${lang}-${name}-a`); await go.click(); const box = d.getByRole('textbox').first(); await box.waitFor(); assert.equal(await box.inputValue(), was); assert.deepEqual(await sound(p, 'the form'), []); await shot(p, `wor-${lang}-${name}-b`)
    await box.fill(now); const r = p.waitForResponse((r: any) => r.url().includes('/do/' + op)); await d.locator('button[type=submit]').click(); assert.equal((await r).status(), 200); await d.waitFor({ state: 'detached' }); await p.getByRole('button', { name: new RegExp(`^${label}.*${now}$`) }).waitFor()
  }
  await change(p, '/staff/checklist?part=supplies', words[lang][0], `Smal bags ${lang}`, `Small bags ${lang}`, 'supplies.rename', 's')
  const o = await x.staff('owner', market, '/staff', size); await setLang(o, lang); await act(o, 'inspect.add', { point: `Clen display ${lang}` }); await change(o, '/staff/day?part=check', words[lang][1], `Clen display ${lang}`, `Clean display ${lang}`, 'inspect.reword', 'i')
})
