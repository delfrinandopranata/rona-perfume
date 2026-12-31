// The page of tax rules names the products no rule covers. It says that sales stopped, or on which day they will, and warns before the rule in force is edited.
import test, { after, before } from 'node:test'
import assert from 'node:assert/strict'
import { setLang, site, small, sound } from '../lib/screens.ts'
import type { Site } from '../lib/screens.ts'

let x: Site
before(async () => { x = await site() }); after(() => x?.close())
type Row = Record<string, any>
const act = async (p: any, op: string, input: Row): Promise<Row> => { const a = await p.evaluate(async ([op, input]: any) => { const r = await fetch('/api/v1/staff/do/' + op, { method: 'POST', headers: { 'content-type': 'application/json', 'x-rona': '1', 'idempotency-key': crypto.randomUUID() }, body: JSON.stringify(input) }), got = await r.json(); return r.ok ? got : { error: got } }, [op, input]); assert.ok(!a.error, op + ' ' + JSON.stringify(a.error)); return a }
const view = (p: any, path: string): Promise<Row> => p.evaluate(async (u: string) => (await fetch('/api/v1/staff/' + u)).json(), path)
const day = (n: number) => new Date(Date.now() + 8 * 3600000 + n * 86400000).toISOString().slice(0, 10), shot = async (p: any, name: string) => { if (process.env.SHOTS) await p.screenshot({ path: `${process.env.SHOTS}${name}.png` }) }

for (const [market, size] of [['ID', undefined], ['MY', small]] as const) test(`[R043] ${market}: finance sees that a tax rule will stop sales, that it has, and what an edit would do`, async () => {
  const p = await x.staff('finance', market, '/staff', size); await setLang(p, 2)
  const rule = (starts: string) => act(p, 'doc.save', { kind: 'tax', subject: 'cosmetic', data: { tax_class: 'cosmetic', label: 'Next rate', rate_bp: 1200, inclusive: true, starts, invoice: 'Example', evidence: ['Example'] } })
  await rule(day(5)); await p.goto(x.base + '/staff/records/tax'); await p.getByText(/^Sales will stop on .* for tax class: cosmetic$/).waitFor(); assert.equal(await p.getByText(/^Sales have stopped/).count(), 0); assert.deepEqual(await sound(p, 'a rule that starts soon'), []); await shot(p, market + '-soon')
  // The rule in force: the form says what saving does.
  await p.getByRole('row').filter({ hasText: 'approved' }).getByRole('button').first().click(); await p.locator('dialog[open]').getByRole('button', { name: 'Edit' }).click(); await p.getByText('This rule is in force. Saving stops sales until a second person approves it.', { exact: false }).waitFor(); assert.deepEqual(await sound(p, 'editing the rule in force'), []); await shot(p, market + '-edit')
  await rule(day(-1)); await p.goto(x.base + '/staff/prices?part=tax'); await p.getByText('Sales have stopped for tax class: cosmetic').waitFor(); assert.deepEqual(await sound(p, 'sales stopped'), []); await shot(p, market + '-now')
  await p.goto(x.base + '/staff'); await p.getByRole('link', { name: /Unapproved tax rules that stop sales/ }).click(); await p.waitForURL('**/staff/records/tax'); await p.getByText(/^Sales have stopped/).waitFor()
})
for (const [market, size, lang, title, job] of [['ID', undefined, 0, 'Belum ada aturan pajak yang berlaku untuk kelas: cosmetics', 'Produk dengan harga tanpa aturan pajak'], ['MY', small, 2, 'No tax rule is in force for tax class: cosmetics', 'Products with a price but no tax rule']] as const) test(`[R043] ${market}: finance sees which products no tax rule covers`, async () => {
  const b = await x.staff('buyer', market, '/staff'), p = await x.staff('finance', market, '/staff', size), o = await x.staff('owner', market, '/staff'), scent = (await view(b, 'catalogue')).items.find((k: Row) => k.code === 'S01').scent; await setLang(p, lang)
  const sku = (await act(b, 'sku.save', { scent, code: 'TR-1', kind: 'bottle', volume_ul: 10000, edition: 'travel', tax_class: 'cosmetics' })).id, asked = await act(p, 'price.set', { sku, amount: 50000, reason: 'New size' }); if (asked.pending) await act(o, 'approval.decide', { id: asked.pending, accept: true, reason: 'Agreed' })
  await p.goto(x.base + '/staff'); await p.getByRole('link', { name: new RegExp(job) }).click(); await p.waitForURL('**/staff/records/tax'); await p.getByText(title).waitFor(); await p.getByText('Pagi 10 ml TR-1', { exact: false }).waitFor(); assert.deepEqual(await sound(p, 'products without a tax rule'), []); await shot(p, market + '-none')
})
for (const [market, size] of [['ID', undefined], ['MY', small]] as const) test(`[R043] ${market}: a buyer reads on the product that its tax class has no rule, and corrects the word there`, async () => {
  const p = await x.staff('buyer', market, '/staff', size), scent = (await view(p, 'catalogue')).items.find((k: Row) => k.code === 'S01').scent; await setLang(p, 2)
  const sku = (await act(p, 'sku.save', { scent, code: 'TR-2', kind: 'bottle', volume_ul: 10000, edition: 'gift', tax_class: 'cosmetik' })).id; await p.goto(x.base + '/staff/variants/' + sku)
  const said = p.getByText('No tax rule is in force for its tax class, cosmetik.', { exact: false }); await said.waitFor(); assert.deepEqual(await sound(p, 'a product without a tax rule'), []); await shot(p, market + '-variant')
  await p.getByRole('button', { name: 'Edit', exact: true }).click(); const d = p.locator('dialog[open]'); await d.getByLabel('Tax class').fill('cosmetic'); await d.getByRole('button', { name: 'Save' }).click(); await said.waitFor({ state: 'detached' }); assert.equal((await view(p, 'sku?id=' + sku)).tax_class, 'cosmetic')
})
