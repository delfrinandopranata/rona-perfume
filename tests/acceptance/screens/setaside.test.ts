// Broken units are named on the start page, and the line leads to the list that says what to do with them.
import test, { after, before } from 'node:test'
import assert from 'node:assert/strict'
import { setLang, site, small, sound } from '../lib/screens.ts'
import type { Site } from '../lib/screens.ts'

let x: Site
before(async () => { x = await site() }); after(() => x?.close())
type Row = Record<string, any>
const act = async (p: any, op: string, input: Row): Promise<Row> => { const a = await p.evaluate(async ([op, input]: any) => { const r = await fetch('/api/v1/staff/do/' + op, { method: 'POST', headers: { 'content-type': 'application/json', 'x-rona': '1', 'idempotency-key': crypto.randomUUID() }, body: JSON.stringify(input) }), got = await r.json(); return r.ok ? got : { error: got } }, [op, input]); assert.ok(!a.error, op + ' ' + JSON.stringify(a.error)); return a }
const view = (p: any, path: string): Promise<Row> => p.evaluate(async (u: string) => (await fetch('/api/v1/staff/' + u)).json(), path), shot = async (p: any, name: string) => { if (process.env.SHOTS) await p.screenshot({ path: `${process.env.SHOTS}${name}.png`, fullPage: true }) }

for (const [market, size] of [['ID', undefined], ['MY', small]] as const) test(`${market}: the start page leads to the units that wait for a decision`, async () => {
  const w = await x.staff('warehouse', market, '/staff', size), ready = ((await view(w, 'lots')).items as Row[]).find(l => l.state === 'released' && l.stock.some((q: Row) => q.bucket === 'available' && q.qty > 2))!, spot = ready.stock.find((q: Row) => q.bucket === 'available' && q.qty > 2)
  await act(w, 'stock.move', { lot: ready.id, location: spot.location, from: 'available', to: 'damaged', qty: 1, reason: 'Dropped' })
  for (const [lang, job, why] of [[0, 'Stok rusak, hilang, atau hampir kedaluwarsa yang menunggu keputusan', 'Rusak atau ditolak'], [1, 'Stok rosak, hilang atau hampir tamat tempoh yang menunggu keputusan', 'Rosak atau ditolak'], [2, 'Damaged, missing or expiring stock to decide on', 'Damaged or rejected']] as const) {
    await setLang(w, lang); await w.goto(x.base + '/staff'); const link = w.locator('main a', { hasText: job }); await link.waitFor(); assert.deepEqual(await sound(w, 'start ' + lang), []); await shot(w, `${market}-wait-start-${lang}`)
    await link.click(); await w.waitForURL('**/staff/transfers?part=aside'); await w.locator('main').getByText(why).first().waitFor(); await w.locator('main').getByText(ready.code, { exact: false }).first().waitFor(); assert.deepEqual(await sound(w, 'list ' + lang), []); await shot(w, `${market}-wait-list-${lang}`)
  }
})
