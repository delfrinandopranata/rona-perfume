// A supplier bill paid in part, on a laptop and a phone: the bank line takes its share and the rest stays on the list.
import test, { after, before } from 'node:test'
import assert from 'node:assert/strict'
import { setLang, site, small, sound } from '../lib/screens.ts'
import type { Site } from '../lib/screens.ts'

let x: Site
before(async () => { x = await site() }); after(() => x?.close())
type Row = Record<string, any>
const dialog = (p: any) => p.locator('dialog[open]').last(), view = (p: any, path: string): Promise<Row> => p.evaluate(async (u: string) => (await fetch('/api/v1/staff/' + u)).json(), path)
async function act(p: any, op: string, input: Row) { const a = await p.evaluate(async ([op, input]: any) => { const r = await fetch('/api/v1/staff/do/' + op, { method: 'POST', headers: { 'content-type': 'application/json', 'x-rona': '1', 'idempotency-key': crypto.randomUUID() }, body: JSON.stringify(input) }), got = await r.json(); return r.ok ? got : { error: got } }, [op, input]); assert.ok(!a.error, op + ' ' + JSON.stringify(a.error)); return a }
const words = [[/Ini baru sebagian/, /Sisa dari/, 'Tagihan'], [/Ini baru sebahagian/, /Baki daripada/, 'Bil'], [/This is only a part/, /Rest of/, 'Bills']] as const

for (const [market, size, own] of [['ID', undefined, 0], ['MY', small, 1]] as const) test(`[R109.1] ${market}: a bank line pays a part of a bill`, async () => {
  const start = async (who: string) => { const p = await x.staff(who, market, '/staff', size); await setLang(p, 2); await p.reload(); await p.locator('main h1').first().waitFor(); return p }
  const b = await start('buyer'), p = await start('finance'), shop = await view(b, 'purchasing'), sku = ((await view(b, 'catalogue')).items as Row[]).find(k => k.house_kind === 'partner')!, s = (shop.suppliers as Row[]).find(k => k.state === 'approved' && k.expires > shop.now && k.house === sku.house_id)!, day = new Date(Date.now() + 7 * 3600000).toISOString().slice(0, 10)
  const po = await act(b, 'po.save', { supplier: s.id, lines: [{ sku: sku.id, ordered: 9, unit_cost: 10000 }] }); await act(p, 'po.invoice', { po: po.id, number: 'INV-P1', amount: 90000 }); await act(p, 'bank.import', { account: 'MAIN', rows: [{ reference: 'DP-' + market, amount: -30000, day }] })
  const shot = async (name: string) => { if (process.env.SHOTS) await p.screenshot({ path: process.env.SHOTS + 'parts-' + market + '-' + name + '.png' }) }
  for (const lang of [own, 2] as const) {
    await setLang(p, lang); await p.goto(x.base + '/staff/payments?part=bank'); await p.getByRole('button', { name: new RegExp('DP-' + market) }).first().click(); await dialog(p).getByRole('combobox').first().selectOption('supplier'); await dialog(p).getByRole('checkbox', { name: /INV-P1/ }).check()
    const go = dialog(p).locator('button[type=submit]'), part = dialog(p).getByRole('checkbox', { name: words[lang][0] }); await part.waitFor(); assert(await go.isDisabled()); await part.check(); assert(await go.isEnabled()); assert.deepEqual(await sound(p, 'a part'), []); await shot('1-' + lang)
    if (lang === 2) { await go.click(); await dialog(p).waitFor({ state: 'detached' }) }
  }
  for (const lang of [own, 2] as const) { await setLang(p, lang); await p.goto(x.base + '/staff/partners?part=bills'); const row = p.getByRole('table', { name: words[lang][2], exact: true }).locator('tbody tr', { hasText: 'INV-P1' }); await row.waitFor(); assert.match(await row.innerText(), words[lang][1]); assert.deepEqual(await sound(p, 'the rest'), []); await shot('2-' + lang) }
})
