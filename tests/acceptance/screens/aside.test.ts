// The number of units on hold opens a list that says what each one waits for.
import test, { after, before } from 'node:test'
import assert from 'node:assert/strict'
import { setLang, site, small, sound } from '../lib/screens.ts'
import type { Site } from '../lib/screens.ts'

let x: Site
before(async () => { x = await site() }); after(() => x?.close())
type Row = Record<string, any>
const act = async (p: any, op: string, input: Row): Promise<Row> => { const a = await p.evaluate(async ([op, input]: any) => { const r = await fetch('/api/v1/staff/do/' + op, { method: 'POST', headers: { 'content-type': 'application/json', 'x-rona': '1', 'idempotency-key': crypto.randomUUID() }, body: JSON.stringify(input) }), got = await r.json(); return r.ok ? got : { error: got } }, [op, input]); assert.ok(!a.error, op + ' ' + JSON.stringify(a.error)); return a }
const view = (p: any, path: string): Promise<Row> => p.evaluate(async (u: string) => (await fetch('/api/v1/staff/' + u)).json(), path), shot = async (p: any, name: string) => { if (process.env.SHOTS) await p.screenshot({ path: `${process.env.SHOTS}${name}.png`, fullPage: true }) }

for (const [market, size, lang, said] of [['ID', undefined, 0, { open: 'Lihat yang ditahan dan alasannya', away: 'Rusak atau ditolak', held: 'Lot dihentikan', list: 'Setiap lot' }], ['MY', small, 1, { open: 'Lihat yang ditahan dan sebabnya', away: 'Rosak atau ditolak', held: 'Lot dihentikan', list: 'Setiap lot' }], ['MY', small, 2, { open: 'See what is on hold, and why', away: 'Damaged or rejected', held: 'Lot stopped', list: 'Each lot' }]] as const) test(`[R036] ${market} ${lang}: from the stock page to the units on hold, by reason`, async () => {
  const w = await x.staff('warehouse', market, '/staff'), s = await x.staff('safety', market, '/staff'), p = await x.staff('manager', market, '/staff', size); await setLang(p, lang)
  const ready = ((await view(w, 'lots')).items as Row[]).filter(l => l.state === 'released' && l.stock.some((q: Row) => q.bucket === 'available' && q.qty > 2)), [broken, stopped] = ready, spot = broken.stock.find((q: Row) => q.bucket === 'available' && q.qty > 2)
  await act(w, 'stock.move', { lot: broken.id, location: spot.location, from: 'available', to: 'damaged', qty: 1, reason: 'Dropped' }); await act(s, 'lot.hold', { id: stopped.id, reason: 'Label' })
  await p.goto(x.base + '/staff/lots'); await p.getByRole('link', { name: said.open }).click(); await p.waitForURL('**/staff/transfers?part=aside'); await p.getByText(stopped.code, { exact: false }).first().waitFor(); assert.deepEqual(await sound(p, 'stock on hold'), []); await shot(p, market + lang + '-aside')
  const list = p.getByRole('table', { name: said.list }); await p.locator('label').filter({ hasText: said.away }).click(); await list.getByText(stopped.code, { exact: false }).first().waitFor({ state: 'detached' }); assert.ok(await list.getByText(broken.code, { exact: false }).count() > 0)
  await p.reload(); await list.getByText(broken.code, { exact: false }).first().waitFor(); assert.equal(await list.getByText(stopped.code, { exact: false }).count(), 0, 'the choice stays'); assert.deepEqual(await sound(p, 'one reason'), [])
})
