// Closing a store on a laptop and a phone: what is left is named, and an empty one closes and opens again.
import test, { after, before } from 'node:test'
import assert from 'node:assert/strict'
import { setLang, site, small, sound } from '../lib/screens.ts'
import type { Site } from '../lib/screens.ts'

let x: Site
before(async () => { x = await site() }); after(() => x?.close())
type Row = Record<string, any>
const dialog = (p: any) => p.locator('dialog[open]').first(), view = (p: any, path: string): Promise<Row> => p.evaluate(async (u: string) => (await fetch('/api/v1/staff/' + u)).json(), path)
const act = async (p: any, op: string, input: Row): Promise<Row> => { const a = await p.evaluate(async ([op, input]: any) => { const r = await fetch('/api/v1/staff/do/' + op, { method: 'POST', headers: { 'content-type': 'application/json', 'x-rona': '1', 'idempotency-key': crypto.randomUUID() }, body: JSON.stringify(input) }), got = await r.json(); return r.ok ? got : { error: got } }, [op, input]); assert.ok(!a.error, op + ' ' + JSON.stringify(a.error)); return a }

for (const [market, size] of [['ID', undefined], ['MY', small]] as const) test(`[R026] ${market}: a store that still holds stock says so, and an empty one closes and opens again`, async () => {
  const p = await x.staff('owner', market, '/staff', size); await setLang(p, 2); const shot = async (name: string) => { if (process.env.SHOTS) await p.screenshot({ path: `${process.env.SHOTS}${market}-${name}.png`, fullPage: true }) }
  const send = async () => { await dialog(p).locator('button[type=submit]').click(); await p.locator('dialog[open]').waitFor({ state: 'detached' }) }
  // Not every store of the example company holds stock, and their order changes from run to run.
  const all = (await view(p, 'organisation')).locations as Row[], old = (await Promise.all(all.filter(l => l.kind === 'store').map(async l => ({ ...l, left: (await view(p, 'closing?id=' + l.id)).items as Row[] }) as Row))).find(l => l.left.some((i: Row) => i.what === 'stock'))!, depot = all.find(l => l.kind === 'warehouse')!, made = await act(p, 'location.save', { name: 'Kemang', kind: 'store', tz: old.tz }); await act(p, 'location.source', { store: made.id, warehouse: depot.id })
  await p.goto(x.base + '/staff/organisation'); const line = (name: string) => p.locator('main tbody tr, main li').filter({ hasText: name }).first(); await line('Kemang').waitFor(); assert.deepEqual(await sound(p, 'the places'), []); await shot('places')
  await line(old.name).getByRole('button', { name: 'Close', exact: true }).click(); await dialog(p).getByText('Units in stock').waitFor(); await dialog(p).getByLabel('Reason').fill('Lease ends'); assert.deepEqual(await sound(p, 'a store with stock'), []); await shot('left')
  await dialog(p).locator('button[type=submit]').click(); await dialog(p).getByText('Something is still open at this location').waitFor(); await p.keyboard.press('Escape')
  await p.locator('main').getByRole('button', { name: 'Unlink warehouse' }).click(); await dialog(p).getByLabel('Store and warehouse').selectOption(made.id + ',' + depot.id); await shot('unlink'); await send(); await line('Kemang').getByText('Own stock only').waitFor()
  await line('Kemang').getByRole('button', { name: 'Close', exact: true }).click(); await dialog(p).getByText('hours planned after today are removed too').waitFor(); await dialog(p).getByLabel('Reason').fill('Lease ends'); assert.deepEqual(await sound(p, 'an empty store'), []); await shot('empty'); await send()
  await line('Kemang').getByRole('button', { name: 'Open again' }).waitFor(); assert.deepEqual(await sound(p, 'a closed store'), []); await shot('closed')
  await line('Kemang').getByRole('button', { name: 'Open again' }).click(); await dialog(p).getByLabel('Reason').fill('New lease'); await send(); await line('Kemang').getByRole('button', { name: 'Close', exact: true }).waitFor()
})
