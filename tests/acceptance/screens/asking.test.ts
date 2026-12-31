// The pages of a product, a lot and a recall say what waits for a second person, also right after it was asked for.
import test, { after, before } from 'node:test'
import assert from 'node:assert/strict'
import { setLang, site, small, sound } from '../lib/screens.ts'
import type { Site } from '../lib/screens.ts'

let x: Site
before(async () => { x = await site() }); after(() => x?.close())
type Row = Record<string, any>
const act = async (p: any, op: string, input: Row): Promise<Row> => { const a = await p.evaluate(async ([op, input]: any) => { const r = await fetch('/api/v1/staff/do/' + op, { method: 'POST', headers: { 'content-type': 'application/json', 'x-rona': '1', 'idempotency-key': crypto.randomUUID() }, body: JSON.stringify(input) }), got = await r.json(); return r.ok ? got : { error: got } }, [op, input]); assert.ok(!a.error, op + ' ' + JSON.stringify(a.error)); return a }
const view = (p: any, path: string): Promise<Row> => p.evaluate(async (u: string) => (await fetch('/api/v1/staff/' + u)).json(), path), shot = async (p: any, name: string) => { if (process.env.SHOTS) await p.screenshot({ path: `${process.env.SHOTS}${name}.png`, fullPage: true }) }

for (const [market, size, lang, said] of [['ID', undefined, 0, { wait: 'Menunggu persetujuan', price: 'Harga ditetapkan', units: '2 unit', open: 'Persetujuan' }], ['MY', small, 2, { wait: 'Waits for approval', price: 'Price set', units: 'Units: 2', open: 'Approvals' }]] as const) test(`[R007] ${market}: what waits for a second person stands on the page it is about`, async () => {
  const f = await x.staff('finance', market, '/staff', size), w = await x.staff('warehouse', market, '/staff', size), s = await x.staff('safety', market, '/staff', size); for (const p of [f, w, s]) await setLang(p, lang)
  const box = (p: any) => p.locator('main [role=status]').filter({ hasText: said.wait }), sku = ((await view(f, 'prices')).items as Row[]).find(i => i.code === 'S01')!.id
  // The page is open while the request is sent through it.
  await f.goto(`${x.base}/staff/variants/${sku}?part=prices`); await f.locator('main h1').waitFor(); assert.equal(await box(f).count(), 0)
  await f.locator('main').getByRole('button', { name: ['Tetapkan harga', 'Tetapkan harga', 'Set a price'][lang], exact: true }).click(); const d = f.getByRole('dialog'); await d.getByLabel(['Jumlah', 'Jumlah', 'Amount'][lang]!, { exact: false }).first().fill(market === 'ID' ? '90000' : '32'); await d.getByLabel(['Alasan', 'Sebab', 'Reason'][lang]!, { exact: false }).fill('Clearance'); await d.locator('button[type=submit]').click()
  await box(f).filter({ hasText: said.price }).waitFor({ state: 'attached' }); await f.keyboard.press('Escape'); await box(f).getByRole('link', { name: said.open }).waitFor(); assert.deepEqual(await sound(f, 'the product'), []); await shot(f, market + '-asking')
  await w.goto(`${x.base}/staff/variants/${sku}`); await box(w).waitFor(); assert.equal(await box(w).getByRole('link').count(), 0, 'who may not read the request gets no link'); assert.ok(!/90\.000|32\.00/.test(await box(w).innerText()))
  const lot = ((await view(s, 'lots')).items as Row[]).find(l => l.state === 'released' && l.stock.some((q: Row) => q.bucket === 'available' && q.qty > 5))!, r = await act(s, 'recall.open', { lot: lot.id, reason: 'Loose cap' }), row = (await view(s, 'recall?id=' + r.id)).now.rows.find((q: Row) => q.bucket === 'recall' && q.qty > 2)
  await act(w, 'stock.move', { lot: row.lot, location: row.location, from: 'recall', to: 'disposed', qty: 2, reason: 'Destroyed' })
  // The units may be of a set that holds the recalled lot. The recall says so as well.
  for (const path of ['/staff/recalls/' + r.id, '/staff/lots/' + row.lot]) { await s.goto(x.base + path); await box(s).filter({ hasText: said.units }).waitFor(); assert.deepEqual(await sound(s, path), []) } await shot(s, market + '-askinglot')
})
