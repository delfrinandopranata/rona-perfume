// Goods without a bill and bills without a last day, on a laptop and a phone: finance sees both on one page and puts them right there.
import test, { after, before } from 'node:test'
import assert from 'node:assert/strict'
import { setLang, site, small, sound } from '../lib/screens.ts'
import type { Site } from '../lib/screens.ts'

let x: Site
before(async () => { x = await site() }); after(() => x?.close())
type Row = Record<string, any>
const dialog = (p: any) => p.locator('dialog[open]').last(), view = (p: any, path: string): Promise<Row> => p.evaluate(async (u: string) => (await fetch('/api/v1/staff/' + u)).json(), path)
async function act(p: any, op: string, input: Row) { const a = await p.evaluate(async ([op, input]: any) => { const r = await fetch('/api/v1/staff/do/' + op, { method: 'POST', headers: { 'content-type': 'application/json', 'x-rona': '1', 'idempotency-key': crypto.randomUUID() }, body: JSON.stringify(input) }), got = await r.json(); return r.ok ? got : { error: got } }, [op, input]); assert.ok(!a.error, op + ' ' + JSON.stringify(a.error)); return a }
const words = [['Barang tanpa tagihan', 'Tagihan', 'Tanpa jatuh tempo'], ['Barang tanpa bil', 'Bil', 'Tiada tarikh akhir'], ['Goods without a bill', 'Bills', 'No due date']]

for (const [market, size, own] of [['ID', undefined, 0], ['MY', small, 1]] as const) test(`[R109.1] ${market}: goods without a bill get one, and a bill without a last day gets a day`, async () => {
  const start = async (who: string) => { const p = await x.staff(who, market, '/staff', size); await setLang(p, 2); await p.reload(); await p.locator('main h1').first().waitFor(); return p }
  const b = await start('buyer'), w = await start('warehouse'), p = await start('finance'), shop = await view(b, 'purchasing'), sku = ((await view(b, 'catalogue')).items as Row[]).find(k => k.house_kind === 'partner')!, s = (shop.suppliers as Row[]).find(k => k.state === 'approved' && k.expires > shop.now && k.house === sku.house_id)!, at = (await view(w, 'discovery')).places[0].id
  const po = await act(b, 'po.save', { supplier: s.id, lines: [{ sku: sku.id, ordered: 9, unit_cost: 10000 }] }), number = ((await view(b, 'purchasing')).orders as Row[]).find(o => o.id === po.id)!.number
  await act(w, 'lot.receive', { location: at, sku: sku.id, code: 'SILENT-1', po: po.id, ownership: 'purchased', expiry: '2028-12-31', good: 4, damaged: 0 })
  const page = x.base + '/staff/partners?part=bills', shot = async (name: string) => { if (process.env.SHOTS) await p.screenshot({ path: process.env.SHOTS + 'silent-' + market + '-' + name + '.png' }) }
  await p.goto(page); const row = () => p.getByRole('table', { name: 'Goods without a bill' }).locator('tbody tr', { hasText: number }); await row().waitFor(); assert.match(await row().innerText(), /Here since/); assert.deepEqual(await sound(p, 'the goods'), []); await shot('1')
  await row().getByRole('button', { name: 'Record invoice' }).click(); await dialog(p).getByLabel(/number/i).fill('INV-S1'); assert.deepEqual(await sound(p, 'the dialog'), []); await shot('2'); await dialog(p).locator('button[type=submit]').click(); await dialog(p).waitFor({ state: 'detached' }); await row().waitFor({ state: 'detached' })
  const bill = (await view(p, 'purchasing')).bills.find((r: Row) => r.number === 'INV-S1'); assert.equal(bill.amount, 40000); assert.equal(bill.due, null)
  await p.goto(x.base + '/staff'); await p.getByText('Supplier bills to pay').first().waitFor()
  for (const lang of [own, 2] as const) { await setLang(p, lang); await p.goto(page); const line = p.getByRole('table', { name: words[lang][1], exact: true }).locator('tbody tr', { hasText: 'INV-S1' }); await line.waitFor(); assert((await line.innerText()).includes(words[lang][2])); assert.deepEqual(await sound(p, 'the bills'), []); await shot('3-' + lang) }
  // More goods come after that bill, and the page asks for what it does not cover.
  await act(w, 'lot.receive', { location: at, sku: sku.id, code: 'SILENT-2', po: po.id, ownership: 'purchased', expiry: '2028-12-31', good: 3, damaged: 0 })
  for (const lang of [own, 2] as const) { await setLang(p, lang); await p.goto(page); const line = p.getByRole('table', { name: words[lang][0] }).locator('tbody tr', { hasText: number }); await line.waitFor(); assert.match(await line.innerText(), [/sudah ditagih/, /sudah dibilkan/, /billed before/][lang]!); assert.deepEqual(await sound(p, 'later goods'), []); await shot('4-' + lang) }
})
