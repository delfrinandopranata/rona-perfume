// A broken thing, a found item and a one-time task are put right from the list, on a laptop and a phone.
import test, { after, before } from 'node:test'
import assert from 'node:assert/strict'
import { setLang, site, small, sound } from '../lib/screens.ts'
import type { Site } from '../lib/screens.ts'

let x: Site
before(async () => { x = await site() }); after(() => x?.close())
type Row = Record<string, any>
const view = (p: any, path: string): Promise<Row> => p.evaluate(async (u: string) => (await fetch('/api/v1/staff/' + u)).json(), path), shot = async (p: any, name: string) => { if (process.env.SHOTS) await p.screenshot({ path: `${process.env.SHOTS}${name}.png` }) }
async function act(p: any, op: string, input: Row) { const a = await p.evaluate(async ([op, input]: any) => { const r = await fetch('/api/v1/staff/do/' + op, { method: 'POST', headers: { 'content-type': 'application/json', 'x-rona': '1', 'idempotency-key': crypto.randomUUID() }, body: JSON.stringify(input) }), got = await r.json(); return r.ok ? got : { error: got } }, [op, input]); assert.ok(!a.error, op + ' ' + JSON.stringify(a.error)); return a }
const words = [['Ubah laporan', 'Ubah catatan', 'Ubah'], ['Ubah laporan', 'Ubah catatan', 'Ubah'], ['Change the report', 'Change the note', 'Change']] as const
for (const [market, size, lang] of [['ID', undefined, 0], ['MY', small, 1], ['MY', small, 2]] as const) test(`${market} ${lang}: what a store wrote down is put right`, async () => {
  const p = await x.staff('manager', market, '/staff', size), at = (await view(p, 'me')).grants[0].location, day = (await view(p, 'errands?at=' + at)).day; await setLang(p, lang)
  const change = async (part: string, label: string, was: string, now: string, op: string, more: (d: any) => Promise<void>) => {
    await p.goto(x.base + '/staff/checklist?part=' + part); const go = p.getByRole('button', { name: new RegExp(`^${label}.*${was}$`) }), d = p.locator('dialog[open]').last(); await go.scrollIntoViewIfNeeded(); assert.deepEqual(await sound(p, 'the list'), []); await shot(p, `cor-${lang}-${part}-a`); await go.click(); const box = d.getByRole('textbox').first(); await box.waitFor(); assert.equal(await box.inputValue(), was); assert.deepEqual(await sound(p, 'the form'), []); await shot(p, `cor-${lang}-${part}-b`)
    await box.fill(now); await more(d); const r = p.waitForResponse((r: any) => r.url().includes('/do/' + op)); await d.locator('button[type=submit]').click(); assert.equal((await r).status(), 200); await d.waitFor({ state: 'detached' }); await p.getByRole('button', { name: new RegExp(`^${label}.*${now}$`) }).waitFor(); return (await view(p, `${part}?at=${at}`)).items.find((r: Row) => (r.thing ?? r.task) === now)
  }
  await act(p, 'fault.add', { location: at, thing: `Lmap ${lang}`, wrong: 'Dark', stops: false }); const f = await change('faults', words[lang][0], `Lmap ${lang}`, `Lamp ${lang}`, 'fault.edit', d => d.getByRole('checkbox').check()); assert.deepEqual([f.wrong, f.stops], ['Dark', 1])
  await act(p, 'found.add', { location: at, thing: `Scraf ${lang}`, kept: 'Till' }); const l = await change('found', words[lang][1], `Scraf ${lang}`, `Scarf ${lang}`, 'found.edit', d => d.getByRole('textbox').nth(1).fill('Safe')); assert.equal(l.kept, 'Safe')
  await act(p, 'errand.add', { location: at, task: `Pant ${lang}`, due: day }); const e = await change('errands', words[lang][2], `Pant ${lang}`, `Paint ${lang}`, 'errand.plan', async () => {}); assert.deepEqual([e.due, e.staff], [day, null])
})
