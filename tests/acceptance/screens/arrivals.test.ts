// A receipt typed too high and a set whose vial is stopped, on a laptop and a phone.
import test, { after, before } from 'node:test'
import assert from 'node:assert/strict'
import { setLang, site, small, sound } from '../lib/screens.ts'
import type { Site } from '../lib/screens.ts'

let x: Site
before(async () => { x = await site() }); after(() => x?.close())
type Row = Record<string, any>
const dialog = (p: any) => p.locator('dialog[open]').first(), view = (p: any, path: string): Promise<Row> => p.evaluate(async (u: string) => (await fetch('/api/v1/staff/' + u)).json(), path)
const act = async (p: any, op: string, input: Row): Promise<Row> => { const a = await p.evaluate(async ([op, input]: any) => { const r = await fetch('/api/v1/staff/do/' + op, { method: 'POST', headers: { 'content-type': 'application/json', 'x-rona': '1', 'idempotency-key': crypto.randomUUID() }, body: JSON.stringify(input) }), got = await r.json(); return r.ok ? got : { error: got } }, [op, input]); assert.ok(!a.error, op + ' ' + JSON.stringify(a.error)); return a }

for (const [market, size] of [['ID', undefined], ['MY', small]] as const) test(`[R033.1 R037.1] ${market}: units that never came leave with a second person, and a set names the part it waits for`, async () => {
  const start = async (who: string) => { const p = await x.staff(who, market, '/staff', size); await setLang(p, 2); await p.reload(); await p.locator('main h1').first().waitFor(); return p }, shot = async (p: any, name: string) => { if (process.env.SHOTS) await p.screenshot({ path: `${process.env.SHOTS}${market}-${name}.png`, fullPage: true }) }
  const w = await start('warehouse'), m = await start('manager'), safe = await start('safety'), lots = (await view(w, 'lots?n=1000')).items as Row[], sku = lots.find(l => l.sku_code === 'S01')!, at = ((ps: Row[]) => ps.find(q => /Senopati/.test(q.name)) ?? ps[0])((await view(w, 'discovery')).places).id
  const lot = await act(w, 'lot.receive', { location: at, sku: sku.sku, code: 'TYPED-1', ownership: 'own', unit_cost: 1000, expiry: '2030-01-01', good: 60, damaged: 0 })
  await w.goto(x.base + '/staff/lots/' + lot.id); await w.getByRole('button', { name: 'Never arrived' }).click(); const d = dialog(w); await d.getByLabel('Units').fill('54'); await d.getByLabel('Reason').fill('Typed 60 instead of 6'); assert.deepEqual(await sound(w, 'units that never came'), []); await shot(w, 'never'); await d.locator('button[type=submit]').click()
  await m.goto(x.base + '/staff/approvals'); await m.getByText('Units that never arrived taken out').first().waitFor(); await shot(m, 'approval')
  const ask = ((await view(m, 'approvals')).items as Row[]).find(a => a.op === 'lot.miscount')!; await act(m, 'approval.decide', { id: ask.id, accept: true, reason: 'Counted again' })
  await w.goto(x.base + '/staff/lots/' + lot.id); await w.getByText('Never arrived ·').waitFor(); assert.deepEqual(await sound(w, 'the lot afterwards'), []); await shot(w, 'after')
  const kit = ((await view(w, 'discovery')).kits as Row[])[0]!, set = await act(w, 'kit.assemble', { kit: kit.id, location: at, units: 1, code: 'SCREEN-SET' }), part = (await view(w, 'lot?id=' + set.id)).contains[0] as Row
  await act(safe, 'lot.hold', { id: part.id, reason: 'Cloudy' }); await safe.goto(x.base + '/staff/lots/' + set.id); await safe.getByText('This set waits until these parts are released').waitFor(); await safe.getByRole('main').getByRole('link', { name: part.code }).first().waitFor(); assert.deepEqual(await sound(safe, 'a waiting set'), []); await shot(safe, 'set')
})
