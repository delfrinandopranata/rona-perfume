// What to buy lists the box of a gift set that sells, says that it is a box, and puts it on the purchase order.
import test, { after, before } from 'node:test'
import assert from 'node:assert/strict'
import { setLang, site, small, sound } from '../lib/screens.ts'
import type { Site } from '../lib/screens.ts'

let x: Site
before(async () => { x = await site() }); after(() => x?.close())
type Row = Record<string, any>
const act = async (p: any, op: string, input: Row): Promise<Row> => { const a = await p.evaluate(async ([op, input]: any) => { const r = await fetch('/api/v1/staff/do/' + op, { method: 'POST', headers: { 'content-type': 'application/json', 'x-rona': '1', 'idempotency-key': crypto.randomUUID() }, body: JSON.stringify(input) }), got = await r.json(); return r.ok ? got : { error: got } }, [op, input]); assert.ok(!a.error, op + ' ' + JSON.stringify(a.error)); return a }
const view = (p: any, path: string): Promise<Row> => p.evaluate(async (u: string) => (await fetch('/api/v1/staff/' + u)).json(), path), shot = async (p: any, name: string) => { if (process.env.SHOTS) await p.screenshot({ path: `${process.env.SHOTS}${name}.png`, fullPage: true }) }

for (const [market, size, lang, word] of [['ID', undefined, 0, 'kemasan'], ['MY', small, 2, 'packaging']] as const) test(`[R036] ${market}: the box of a set that sells is on the list to buy and on the order`, async () => {
  const till = await x.staff('cashier', market, '/staff'), p = await x.staff('buyer', market, '/staff', size), items = (await view(p, 'catalogue')).items as Row[], of = (code: string) => items.find(k => k.code === code)!, set = of('D01')
  const box = (await act(p, 'sku.save', { scent: set.scent, code: 'BOX-1', kind: 'packaging', volume_ul: 0, edition: 'standard', tax_class: 'cosmetic' })).id; await act(p, 'recipe.save', { kit: set.id, components: [...['V01', 'V02', 'V03'].map(k => ({ sku: of(k).id, units: 1 })), { sku: box, units: 1 }] })
  const shift = (await act(till, 'shift.open', { till: (await view(till, 'till')).tills[0].id, float: 1000000 })).id, price = (n: number) => view(till, 'price?lines=' + encodeURIComponent(JSON.stringify([{ sku: set.id, qty: n }]))), n = (await price(1)).lines[0].free, total = (await price(n)).total; await act(till, 'pos.sale', { shift, lines: [{ sku: set.id, qty: n }], expect: total, tenders: [{ kind: 'cash', amount: total }] })
  await setLang(p, lang); await p.goto(x.base + '/staff/transfers?part=reorder'); const row = p.getByRole('row').filter({ hasText: 'BOX-1' }).last(); await row.waitFor(); assert.match(await row.innerText(), new RegExp(`${word}.*BOX-1`)); assert.deepEqual(await sound(p, 'what to buy with a box'), []); await shot(p, market + '-boxes')
  const order = p.getByRole('row').filter({ hasText: 'BOX-1' }).first(); assert.match(await order.innerText(), new RegExp(`${n} × \\S+ ${word} BOX-1`), 'the suggested order says that it is a box')
  await order.getByRole('button').last().click(); const form = p.locator('dialog[open]'); await form.waitFor(); await form.locator(`select:has(option[value="${box}"]:checked)`).waitFor({ timeout: 8000 }); await shot(p, market + '-order'); assert.deepEqual(await sound(p, 'the order with a box'), [])
})
