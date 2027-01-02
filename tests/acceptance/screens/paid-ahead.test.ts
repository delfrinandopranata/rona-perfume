// A supplier paid before its bill came, on a laptop and a phone: finance sees the payment next to the bills and names the bill it paid.
import test, { after, before } from 'node:test'
import assert from 'node:assert/strict'
import { setLang, site, small, sound } from '../lib/screens.ts'
import type { Site } from '../lib/screens.ts'

let x: Site
before(async () => { x = await site() }); after(() => x?.close())
type Row = Record<string, any>
const dialog = (p: any) => p.locator('dialog[open]').last(), view = (p: any, path: string): Promise<Row> => p.evaluate(async (u: string) => (await fetch('/api/v1/staff/' + u)).json(), path)
async function act(p: any, op: string, input: Row) { const a = await p.evaluate(async ([op, input]: any) => { const r = await fetch('/api/v1/staff/do/' + op, { method: 'POST', headers: { 'content-type': 'application/json', 'x-rona': '1', 'idempotency-key': crypto.randomUUID() }, body: JSON.stringify(input) }), got = await r.json(); return r.ok ? got : { error: got } }, [op, input]); assert.ok(!a.error, op + ' ' + JSON.stringify(a.error)); return a }
const words = [['Dibayar sebelum tagihannya ada', 'Pilih tagihannya', 'Sudah dibayar dengan ini'], ['Dibayar sebelum bilnya ada', 'Pilih bilnya', 'Sudah dibayar dengan ini'], ['Paid before the bill came', 'Choose its bills', 'Paid with this']]

for (const [market, size, own] of [['ID', undefined, 0], ['MY', small, 1]] as const) test(`[R109.1] ${market}: a bill that comes after its payment is not paid twice`, async () => {
  const start = async (who: string) => { const p = await x.staff(who, market, '/staff', size); await setLang(p, 2); await p.reload(); await p.locator('main h1').first().waitFor(); return p }
  const b = await start('buyer'), p = await start('finance'), shop = await view(b, 'purchasing'), sku = ((await view(b, 'catalogue')).items as Row[]).find(k => k.house_kind === 'partner')!, s = (shop.suppliers as Row[]).find(k => k.state === 'approved' && k.expires > shop.now && k.house === sku.house_id)!, day = new Date(Date.now() + 7 * 3600000).toISOString().slice(0, 10)
  await act(p, 'bank.import', { account: 'MAIN', rows: [{ reference: 'TRF ' + market + ' 0042', amount: -40000, day }] }); const bank = ((await view(p, 'settlements')).bank as Row[]).find(l => l.reference === 'TRF ' + market + ' 0042')!.id
  await act(p, 'bank.book', { bank, as: 'supplier', note: 'Paid on order' })
  const page = x.base + '/staff/partners?part=bills', shot = async (name: string) => { if (process.env.SHOTS) await p.screenshot({ path: process.env.SHOTS + 'ahead-' + market + '-' + name + '.png' }) }, table = (lang: number) => p.getByRole('table', { name: words[lang][0] })
  await p.goto(page); await table(2).waitFor(); assert.match(await table(2).innerText(), /Paid on order/); await table(2).getByRole('button', { name: words[2][1] }).click(); await dialog(p).getByText('No bill is waiting').waitFor(); assert.deepEqual(await sound(p, 'no bill yet'), [])
  const po = await act(b, 'po.save', { supplier: s.id, lines: [{ sku: sku.id, ordered: 9, unit_cost: 10000 }] }); await act(p, 'po.invoice', { po: po.id, number: 'INV-A1', amount: 40000 }); await act(p, 'po.invoice', { po: po.id, number: 'INV-A2', amount: 50000 })
  await p.goto(page); const row = p.getByRole('table', { name: 'Bills', exact: true }).locator('tbody tr', { hasText: 'INV-A1' }); await row.waitFor(); assert.match(await row.innerText(), /Perhaps paid on/)
  await setLang(p, own); await p.goto(page); await table(own).waitFor(); assert.deepEqual(await sound(p, 'the payment'), []); await shot('1'); await table(own).getByRole('button', { name: words[own][1] }).click()
  const go = dialog(p).getByRole('button', { name: words[own][2] }), box = (n: string) => dialog(p).getByRole('checkbox', { name: new RegExp(n) }); assert(await box('INV-A1').isChecked()); await box('INV-A2').check(); assert(await go.isDisabled()); assert.deepEqual(await sound(p, 'too much'), []); await shot('2'); await box('INV-A2').uncheck(); await go.click()
  await dialog(p).waitFor({ state: 'detached' }); await table(own).waitFor({ state: 'detached' }); assert.deepEqual(((await view(p, 'purchasing')).bills as Row[]).map(r => r.number), ['INV-A2'])
})
