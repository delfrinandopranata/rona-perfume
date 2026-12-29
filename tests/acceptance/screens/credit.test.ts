// Goods that went back after their bill was paid, on a laptop and a phone: claimed, credited, and paid back by the bank line that shows it.
import test, { after, before } from 'node:test'
import assert from 'node:assert/strict'
import { setLang, site, small, sound } from '../lib/screens.ts'
import type { Site } from '../lib/screens.ts'

let x: Site
before(async () => { x = await site() }); after(() => x?.close())
type Row = Record<string, any>
const dialog = (p: any) => p.locator('dialog[open]').first(), view = (p: any, path: string): Promise<Row> => p.evaluate(async (u: string) => (await fetch('/api/v1/staff/' + u)).json(), path)
async function act(p: any, op: string, input: Row) { const a = await p.evaluate(async ([op, input]: any) => { const r = await fetch('/api/v1/staff/do/' + op, { method: 'POST', headers: { 'content-type': 'application/json', 'x-rona': '1', 'idempotency-key': crypto.randomUUID() }, body: JSON.stringify(input) }), got = await r.json(); return r.ok ? got : { error: got } }, [op, input]); assert.ok(!a.error, op + ' ' + JSON.stringify(a.error)); return a }

for (const [market, size] of [['ID', undefined], ['MY', small]] as const) test(`[R026.2 R109.1] ${market}: goods sent back after payment are claimed, credited and paid back`, async () => {
  const start = async (who: string) => { const p = await x.staff(who, market, '/staff', size); await setLang(p, 2); await p.reload(); await p.locator('main h1').first().waitFor(); return p }
  const b = await start('buyer'), w = await start('warehouse'), p = await start('finance'), day = new Date(Date.now() + 7 * 3600000).toISOString().slice(0, 10), shop = await view(b, 'purchasing'), sku = ((await view(b, 'catalogue')).items as Row[]).find(k => k.house_kind === 'partner')!, s = (shop.suppliers as Row[]).find(k => k.state === 'approved' && k.expires > shop.now && k.house === sku.house_id)!, at = (await view(w, 'discovery')).places[0].id
  const bank = async (reference: string, amount: number) => { await act(p, 'bank.import', { account: 'MAIN', rows: [{ reference, amount, day }] }); return ((await view(p, 'settlements')).bank as Row[]).find(l => l.reference === reference)!.id }
  const po = await act(b, 'po.save', { supplier: s.id, lines: [{ sku: sku.id, ordered: 4, unit_cost: 10000 }] }), lot = await act(w, 'lot.receive', { location: at, sku: sku.id, code: 'CREDIT-1', po: po.id, ownership: 'purchased', expiry: '2028-12-31', good: 4, damaged: 0 }), bill = await act(p, 'po.invoice', { po: po.id, number: 'INV-C1', amount: 40000 })
  await act(p, 'bank.book', { bank: await bank('OUT-C1', -40000), as: 'supplier', bills: [bill.id] }); await act(w, 'stock.move', { lot: lot.id, location: at, from: 'quarantine', to: 'supplier_return', qty: 1, reason: 'Leaks' })
  await p.goto(x.base + '/staff/partners?part=bills'); const claims = p.getByRole('table', { name: 'To claim back' }); await claims.waitFor(); assert.deepEqual(await sound(p, 'the claims'), [])
  await claims.getByRole('button', { name: 'Record credit note' }).click(); await dialog(p).getByLabel(/number/i).fill('CN-C1'); await dialog(p).locator('button[type=submit]').click(); await claims.waitFor({ state: 'detached' })
  const note = p.getByRole('table', { name: 'Bills' }).locator('tbody tr', { hasText: 'CN-C1' }); await note.waitFor(); assert.match(await note.innerText(), /Credit note/); assert.deepEqual(await sound(p, 'the credit note'), [])
  await bank('IN-C1', 10000); await p.goto(x.base + '/staff/payments?part=bank'); await p.getByRole('button', { name: /IN-C1/ }).click(); await dialog(p).getByRole('button', { name: 'Not a buyer’s payment' }).click()
  await dialog(p).getByRole('checkbox', { name: /CN-C1/ }).waitFor(); assert.ok(await dialog(p).getByRole('checkbox', { name: /CN-C1/ }).isChecked()); assert.deepEqual(await sound(p, 'the money back'), []); if (process.env.SHOTS) await p.screenshot({ path: process.env.SHOTS + market + '.png' })
  await dialog(p).locator('button[type=submit]').click(); await dialog(p).waitFor({ state: 'detached' }); assert.ok(!((await view(p, 'purchasing')).bills as Row[]).some(r => r.number === 'CN-C1'))
})
