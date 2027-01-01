// A transfer arrives with a broken bottle: it is written down while the goods come in.
import test, { after, before } from 'node:test'
import assert from 'node:assert/strict'
import { setLang, site, small, sound } from '../lib/screens.ts'
import type { Site } from '../lib/screens.ts'

let x: Site
before(async () => { x = await site() }); after(() => x?.close())
type Row = Record<string, any>
const view = (p: any, path: string): Promise<Row> => p.evaluate(async (u: string) => (await fetch('/api/v1/staff/' + u)).json(), path)
const act = async (p: any, op: string, input: Row): Promise<Row> => { const [ok, a] = await p.evaluate(async ([op, input]: any) => { const r = await fetch('/api/v1/staff/do/' + op, { method: 'POST', headers: { 'content-type': 'application/json', 'x-rona': '1', 'idempotency-key': crypto.randomUUID() }, body: JSON.stringify(input) }); return [r.ok, await r.json()] }, [op, input]); assert.ok(ok, op + ' ' + JSON.stringify(a)); return a }

for (const [market, size] of [['ID', undefined], ['MY', small]] as const) test(`[R034.1] ${market}: broken bottles are written down as a transfer comes in`, async () => {
  const w = await x.staff('warehouse', market, '/staff', size), places = (await view(w, 'organisation')).locations as Row[], lots = (await view(w, 'lots?n=1000')).items as Row[], depot = places.find(l => l.kind === 'warehouse')!.id, d = w.locator('dialog[open]').last()
  const lot = lots.find(l => l.code === 'S01-A1' && l.stock.some((s: Row) => s.location !== depot && s.bucket === 'available' && s.qty > 8))!, from = lot.stock.find((s: Row) => s.location !== depot && s.bucket === 'available' && s.qty > 8).location
  const there = async (bucket: string) => (((await view(w, 'lots?n=1000')).items as Row[]).find(l => l.id === lot.id)!.stock as Row[]).find(s => s.location === depot && s.bucket === bucket)?.qty ?? 0
  for (const [lang, go, field] of [[0, 'Terima kiriman', 'Unit rusak'], [1, 'Terima pindahan', 'Unit rosak'], [2, 'Receive transfer', 'Damaged units']] as const) {
    await act(w, 'transfer.send', { lot: lot.id, from, to: depot, qty: 2 }); const was = [await there('available'), await there('damaged')] as const
    await setLang(w, lang); await w.goto(x.base + '/staff/transfers'); await w.getByRole('button', { name: go, exact: true }).click(); await d.locator('input').first().fill('2'); await d.getByLabel(field, { exact: false }).fill('1'); assert.deepEqual(await sound(w, 'the form ' + lang), []); if (process.env.SHOTS) await w.screenshot({ path: `${process.env.SHOTS}${market}-arrived-${lang}.png` })
    await d.locator('button[type=submit]').click(); await d.waitFor({ state: 'detached' }); assert.deepEqual([await there('available'), await there('damaged')], [was[0] + 1, was[1] + 1])
  }
})
