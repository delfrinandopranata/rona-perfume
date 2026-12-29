// Receiving goods past their date, and what a purchase order offers, on a laptop and a phone.
import test, { after, before } from 'node:test'
import assert from 'node:assert/strict'
import { setLang, site, small, sound } from '../lib/screens.ts'
import type { Site } from '../lib/screens.ts'

let x: Site
before(async () => { x = await site() }); after(() => x?.close())
type Row = Record<string, any>
const view = (p: any, path: string): Promise<Row> => p.evaluate(async (u: string) => (await fetch('/api/v1/staff/' + u)).json(), path)
const act = async (p: any, op: string, input: Row): Promise<Row> => { const a = await p.evaluate(async ([op, input]: any) => { const r = await fetch('/api/v1/staff/do/' + op, { method: 'POST', headers: { 'content-type': 'application/json', 'x-rona': '1', 'idempotency-key': crypto.randomUUID() }, body: JSON.stringify(input) }), got = await r.json(); return r.ok ? got : { error: got } }, [op, input]); assert.ok(!a.error, op + ' ' + JSON.stringify(a.error)); return a }

for (const [market, size] of [['ID', undefined], ['MY', small]] as const) test(`[R026] ${market}: goods past their date come in as damaged, and a gift set is not offered to order`, async () => {
  const start = async (who: string, path: string) => { const p = await x.staff(who, market, '/staff', size); await setLang(p, 2); await p.goto(x.base + path); await p.locator('main h1').first().waitFor(); return p }, shot = async (p: any, name: string) => { if (process.env.SHOTS) await p.screenshot({ path: `${process.env.SHOTS}${market}-${name}.png`, fullPage: true }) }
  const b = await start('buyer', '/staff/partners'), items = (await view(b, 'catalogue')).items as Row[], shop = await view(b, 'purchasing'), sku = items.find(k => k.house_kind === 'partner')!, s = (shop.suppliers as Row[]).find(k => k.state === 'approved' && k.expires > shop.now && k.house === sku.house_id)!, kit = items.find(k => k.kind === 'kit' && k.state === 'active')!
  await b.getByRole('button', { name: 'New purchase order' }).first().click(); const offered = b.locator('dialog[open]').getByLabel('SKU').first(); await offered.locator(`option[value="${sku.id}"]`).waitFor({ state: 'attached' }); assert.equal(await offered.locator(`option[value="${kit.id}"]`).count(), 0); await shot(b, 'order')
  const form = b.locator('dialog[open]'); await form.getByRole('button', { name: 'Fill in from a file' }).click(); await form.locator('input[type=file]').setInputFiles({ name: 'order.csv', mimeType: 'text/csv', buffer: Buffer.from(`SKU,Qty,Cost\n${sku.code},2,12\n${kit.code},3,12\n`) })
  await form.getByText('1 products, 2 items', { exact: false }).waitFor(); assert.ok((await form.innerText()).includes(kit.code)); await shot(b, 'sheet')
  await act(b, 'po.save', { supplier: s.id, lines: [{ sku: sku.id, ordered: 4, unit_cost: 10000 }] })
  const w = await start('warehouse', '/staff/receive'), number = (await view(w, 'purchasing')).orders[0].number, send = w.locator('main form button[type=submit]'); await w.getByText(market === 'ID' ? 'Senopati' : 'Bangsar', { exact: true }).first().click(); await w.locator('label').filter({ hasText: number }).click()
  await w.getByText('Bought', { exact: true }).click()
  await w.getByLabel(/^Lot/).fill('LATE-1'); await w.getByLabel(/Expiry/).fill('2026-01-31'); await w.getByLabel(/^Good/).fill('2'); await w.getByText('These goods are past their expiry date').waitFor(); assert.ok(await send.isDisabled()); assert.deepEqual(await sound(w, 'goods past their date'), []); await shot(w, 'late')
  await w.getByLabel(/^Good/).fill('0'); await w.getByLabel(/^Damaged/).fill('2'); await send.click(); await w.getByText('LATE-1').first().waitFor(); assert.equal((await view(w, 'purchasing')).orders[0].lines[0].received, 2)
})
