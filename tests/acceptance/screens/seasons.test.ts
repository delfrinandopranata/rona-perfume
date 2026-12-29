// A gift season on a laptop and a phone: a refused plan says why, and a picture whose rights end too soon is marked.
import test, { after, before } from 'node:test'
import assert from 'node:assert/strict'
import { setLang, site, small, sound } from '../lib/screens.ts'
import type { Site } from '../lib/screens.ts'

let x: Site
before(async () => { x = await site() }); after(() => x?.close())
type Row = Record<string, any>
const view = (p: any, path: string): Promise<Row> => p.evaluate(async (u: string) => (await fetch('/api/v1/staff/' + u)).json(), path), iso = (n: number) => new Date(Date.now() + n * 86400000 + 8 * 3600000).toISOString().slice(0, 10)
const act = async (p: any, op: string, input: Row): Promise<Row> => { const a = await p.evaluate(async ([op, input]: any) => { const r = await fetch('/api/v1/staff/do/' + op, { method: 'POST', headers: { 'content-type': 'application/json', 'x-rona': '1', 'idempotency-key': crypto.randomUUID() }, body: JSON.stringify(input) }), got = await r.json(); return r.ok ? got : { error: got } }, [op, input]); assert.ok(!a.error, op + ' ' + JSON.stringify(a.error)); return a }

for (const [market, size] of [['ID', undefined], ['MY', small]] as const) test(`[R107] ${market}: a season with impossible days is refused in words, and its picture is marked when the rights end too soon`, async () => {
  const p = await x.staff('marketing', market, '/staff', size); await setLang(p, 2); const shot = async (name: string) => { if (process.env.SHOTS) await p.screenshot({ path: `${process.env.SHOTS}${market}-${name}.png`, fullPage: true }) }
  await p.goto(x.base + '/staff/seasons'); await p.locator('main h1').first().waitFor(); const picture = (await view(p, 'choices')).pictures[0], sku = ((await view(p, 'catalogue')).items as Row[]).find(k => k.kind === 'bottle')!
  await p.getByRole('button', { name: 'New season' }).first().click(); const d = p.locator('dialog[open]').first(), put = (label: RegExp, v: string) => d.getByLabel(label).first().fill(v)
  await put(/^Event(?! date)/, 'Hari Raya'); await put(/^Event date/, iso(60)); await put(/^Order cutoff/, iso(55)); await put(/^Packing capacity/, '200'); await put(/^Promised by/, iso(50)); for (const l of ['Indonesian', 'Malay', 'English']) await put(new RegExp('^Promise note, ' + l), 'Before the holiday ' + l); await put(/^Fallback/, 'Collect in the store'); await d.getByLabel(/^Picture/).selectOption(picture.id)
  await d.locator('button[type=submit]').click(); await d.getByText('The order cutoff can be no later than').waitFor(); assert.deepEqual(await sound(p, 'a refused season'), []); await shot('refused')
  await put(/^Order cutoff/, iso(40)); await d.locator('button[type=submit]').click(); await p.locator('main').getByText('Hari Raya').first().waitFor(); assert.equal(await p.getByText('rights end too soon').count(), 0)
  const far = +picture.expires.slice(0, 4) + 1 + '-06-01'; await act(p, 'doc.save', { kind: 'season', data: { event: 'Next year', event_day: far, cutoff: iso(40), promise: iso(50), promise_note_id: 'Awal', promise_note_ms: 'Awal', promise_note_en: 'Early', pack_capacity: 10, imagery: picture.id, fallback: 'Collect', sku: sku.id } })
  await p.reload(); const row = p.locator('main tbody tr, main li').filter({ hasText: 'Next year' }).first(); await row.getByText('rights end too soon').waitFor(); assert.deepEqual(await sound(p, 'the seasons'), []); await shot('seasons')
  await row.getByRole('button').first().click(); await p.locator('dialog[open]').getByText(sku.code).first().waitFor(); assert.deepEqual(await sound(p, 'a season'), []); await shot('season')
})
