// Somebody marked the wrong broken thing as working and closed the wrong found item, and puts both back on their lists.
import test, { after, before } from 'node:test'
import assert from 'node:assert/strict'
import { setLang, site, small, sound } from '../lib/screens.ts'
import type { Site } from '../lib/screens.ts'

let x: Site
before(async () => { x = await site() }); after(() => x?.close())
type Row = Record<string, any>
const words = [['Masih rusak', 'Masih ada'], ['Masih rosak', 'Masih ada'], ['Still broken', 'Still here']] as const
const view = (p: any, path: string): Promise<Row> => p.evaluate(async (u: string) => (await fetch('/api/v1/staff/' + u)).json(), path), shot = async (p: any, name: string) => { if (process.env.SHOTS) await p.screenshot({ path: `${process.env.SHOTS}${name}.png` }) }
async function act(p: any, op: string, input: Row) { const a = await p.evaluate(async ([op, input]: any) => { const r = await fetch('/api/v1/staff/do/' + op, { method: 'POST', headers: { 'content-type': 'application/json', 'x-rona': '1', 'idempotency-key': crypto.randomUUID() }, body: JSON.stringify(input) }), got = await r.json(); return r.ok ? got : { error: got } }, [op, input]); assert.ok(!a.error, op + ' ' + JSON.stringify(a.error)); return a }
async function put(p: any, op: string, name: RegExp, shots: string) {
  const go = p.getByRole('button', { name }).first(), d = p.locator('dialog[open]').last(); await go.scrollIntoViewIfNeeded(); assert.deepEqual(await sound(p, 'the list'), []); await shot(p, shots + 'a'); await go.click(); await d.waitFor(); assert.deepEqual(await sound(p, 'the form'), []); await shot(p, shots + 'b')
  const r = p.waitForResponse((r: any) => r.url().includes('/do/' + op)); await d.locator('button[type=submit]').click(); assert.equal((await r).status(), 200); await d.waitFor({ state: 'detached' }); await go.waitFor({ state: 'detached' })
}
for (const [market, size, lang] of [['ID', undefined, 0], ['MY', small, 1], ['MY', small, 2]] as const) test(`${market} ${lang}: a wrong tick is taken back`, async () => {
  const p = await x.staff('cashier', market, '/staff', size), at = (await view(p, 'me')).grants[0].location; await setLang(p, lang)
  const thing = `Till printer ${lang}`, lost = `Black umbrella ${lang}`, a = await act(p, 'fault.add', { location: at, thing, wrong: 'No paper feed', stops: true }), b = await act(p, 'found.add', { location: at, thing: lost, kept: 'Back office' }); await act(p, 'fault.fixed', { id: a.id }); await act(p, 'found.end', { id: b.id, ended: 'returned' })
  await p.goto(x.base + '/staff/checklist?part=faults'); await put(p, 'fault.again', new RegExp(`^${words[lang][0]}.*${thing}`), `back-${lang}-1`); assert.equal((await view(p, 'faults?at=' + at)).items.find((r: Row) => r.id === a.id).fixed_at, null)
  await p.goto(x.base + '/staff/checklist?part=found'); await put(p, 'found.back', new RegExp(`^${words[lang][1]}.*${lost}`), `back-${lang}-2`); const r = (await view(p, 'found?at=' + at)).items.find((r: Row) => r.id === b.id); assert.deepEqual([r.ended, r.kept], [null, 'Back office'])
})
