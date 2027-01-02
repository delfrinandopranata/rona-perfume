// The wrong lot was rejected. Product safety takes that back from the page of the lot.
import test, { after, before } from 'node:test'
import assert from 'node:assert/strict'
import { setLang, site, small, sound } from '../lib/screens.ts'
import type { Site } from '../lib/screens.ts'

let x: Site
before(async () => { x = await site() }); after(() => x?.close())
type Row = Record<string, any>
const words = ['Batalkan penolakan', 'Batalkan penolakan', 'Take back rejection'] as const
const view = (p: any, path: string): Promise<Row> => p.evaluate(async (u: string) => (await fetch('/api/v1/staff/' + u)).json(), path), shot = async (p: any, name: string) => { if (process.env.SHOTS) await p.screenshot({ path: `${process.env.SHOTS}${name}.png` }) }
async function act(p: any, op: string, input: Row) { const a = await p.evaluate(async ([op, input]: any) => { const r = await fetch('/api/v1/staff/do/' + op, { method: 'POST', headers: { 'content-type': 'application/json', 'x-rona': '1', 'idempotency-key': crypto.randomUUID() }, body: JSON.stringify(input) }), got = await r.json(); return r.ok ? got : { error: got } }, [op, input]); assert.ok(!a.error, op + ' ' + JSON.stringify(a.error)); return a }
for (const [market, size, lang] of [['ID', undefined, 0], ['MY', small, 1], ['MY', small, 2]] as const) test(`${market} ${lang}: a rejected lot goes back on hold`, async () => {
  const p = await x.staff('safety', market, '/staff', size), { id } = (await view(p, 'lots?state=released')).items.find((l: Row) => l.stock.some((s: Row) => s.bucket === 'available')); await setLang(p, lang)
  await act(p, 'lot.hold', { id, reason: 'Check' }); await act(p, 'lot.reject', { id, reason: 'Leaks' }); await p.goto(x.base + '/staff/lots/' + id)
  const go = p.getByRole('button', { name: words[lang], exact: true }), d = p.locator('dialog[open]').last(); await go.waitFor(); assert.match(await p.locator('main').innerText(), [/Ditolak pada [^]*Ditolak oleh .+: Leaks/, /Ditolak pada [^]*Ditolak oleh .+: Leaks/, /Rejected on [^]*Rejected by .+: Leaks/][lang]); assert.deepEqual(await sound(p, 'the rejected lot'), []); await shot(p, `rej-${lang}-a`)
  await go.click(); await d.getByRole('textbox').first().fill('It was the lot beside it'); assert.deepEqual(await sound(p, 'the form'), []); await shot(p, `rej-${lang}-b`)
  const r = p.waitForResponse((r: any) => r.url().includes('/do/lot.reopen')); await d.locator('button[type=submit]').click(); assert.equal((await r).status(), 200); await d.waitFor({ state: 'detached' }); await p.locator('main').getByText('It was the lot beside it').waitFor(); assert.equal(await go.count(), 0); assert.deepEqual(await sound(p, 'the lot on hold'), []); await shot(p, `rej-${lang}-c`)
})
