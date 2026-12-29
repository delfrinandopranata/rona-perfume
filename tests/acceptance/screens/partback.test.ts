// A return that comes back in parts: one of two bottles, and bottles of two lots, at the counter and on the list of returns.
import test, { after, before } from 'node:test'
import assert from 'node:assert/strict'
import { setLang, site, small, sound } from '../lib/screens.ts'
import type { Site } from '../lib/screens.ts'

let x: Site
before(async () => { x = await site() }); after(() => x?.close())
type Row = Record<string, any>
const shot = async (p: any, name: string) => { if (process.env.SHOTS) await p.screenshot({ path: `${process.env.SHOTS}${name}.png` }) }
const act = async (p: any, op: string, input: Row): Promise<Row> => { const a = await p.evaluate(async ([op, input]: any) => { const r = await fetch('/api/v1/staff/do/' + op, { method: 'POST', headers: { 'content-type': 'application/json', 'x-rona': '1', 'idempotency-key': crypto.randomUUID() }, body: JSON.stringify(input) }), got = await r.json(); return r.ok ? got : { error: got } }, [op, input]); assert.ok(!a.error, op + ' ' + JSON.stringify(a.error)); return a }
const view = (p: any, path: string): Promise<Row> => p.evaluate(async (u: string) => (await fetch('/api/v1/staff/' + u)).json(), path)

for (const [market, size] of [['ID', undefined], ['MY', small]] as const) test(`[R055] ${market}: part of a return comes in and the rest keeps waiting`, async () => {
  const till = await x.staff('cashier', market, '/staff', size), boss = await x.staff('manager', market, '/staff', size), ware = await x.staff('warehouse', market, '/staff'), studio = await x.staff('studio', market, '/staff'), safe = await x.staff('safety', market, '/staff'); for (const p of [till, boss]) await setLang(p, 2)
  const location = (await view(boss, 'me')).grants[0].location, sku = ((await view(till, 'catalogue')).items as Row[]).find(k => k.code === 'S01')!.id, soon = new Date(Date.now() + 90 * 86400000).toISOString().slice(0, 10)
  const lot = await act(ware, 'lot.receive', { location, sku, code: 'NEAR-1', ownership: 'own', unit_cost: 1000, expiry: soon, good: 1, damaged: 0 }), file = await act(studio, 'doc.save', { kind: 'lotfile', subject: lot.id, data: { batch: 'S01', quality: 'pass', retention_sample: 'Shelf A', packaging_copy: 'Edition 1', documents: ['Synthetic certificate'] } }); await act(studio, 'doc.move', { id: file.id, rev: 1, to: 'review', reason: 'Ready' }); await act(safe, 'doc.move', { id: file.id, rev: 1, to: 'approved', reason: 'Read' }); await act(safe, 'lot.release', { id: lot.id, reason: 'Checked' })
  const lines = [{ sku, qty: 4 }], shift = (await act(till, 'shift.open', { till: (await view(till, 'till')).tills[0].id, float: 1000000 })).id, price = (await view(till, 'price?lines=' + encodeURIComponent(JSON.stringify(lines)))).total, s = await act(till, 'pos.sale', { shift, lines, expect: price, tenders: [{ kind: 'cash', amount: price }] }), o = await view(till, 'order?id=' + s.id)
  await act(till, 'rma.open', { order: s.id, line: o.lines[0].id, qty: 3, reason: 'Unwanted', seal: 'sealed' })
  // At the counter: the request says three, and one of them is from the other lot.
  const d = till.locator('dialog[open]').last(), take = d.getByRole('button', { name: 'Receive', exact: false }).last(); await till.goto(x.base + '/staff/returns?do=take'); await d.getByLabel(/number/i).fill(o.number); await till.keyboard.press('Enter'); await d.getByText('Already requested: 3').click()
  await d.getByText('NEAR-1', { exact: true }).click(); await d.getByText('This receipt has only 1 of lot NEAR-1').waitFor(); await d.getByText('Sealed', { exact: true }).click(); assert.equal(await take.isDisabled(), true); assert.deepEqual(await sound(till, 'too many of one lot'), []); await shot(till, market + '-over')
  await d.getByLabel('Units').fill('1'); await take.click(); await d.getByRole('button', { name: 'More from this receipt' }).waitFor(); assert.deepEqual(await sound(till, 'one unit taken in'), []); await shot(till, market + '-more'); await d.getByRole('button', { name: 'More from this receipt' }).click(); await d.getByText('Already requested: 2').waitFor()
  // On the list a manager takes in one of the two that wait.
  await boss.goto(x.base + '/staff/returns'); await boss.getByRole('button', { name: 'Receive', exact: false }).first().click(); const f = boss.locator('dialog[open]').last(), units = f.locator('input[inputmode=numeric]').first(); assert.equal(await units.inputValue(), '2'); await units.fill('1'); await f.locator('select').first().selectOption({ index: 1 }); assert.deepEqual(await sound(boss, 'receiving part of a return'), []); await shot(boss, market + '-list')
  const other = ((await view(boss, 'returns')).items as Row[]).find(r => r.state === 'requested')!; await act(boss, 'rma.receive', { id: other.id, qty: 1, lot: (other.sold as Row[]).find(l => l.code !== 'NEAR-1')!.lot, location, seal: 'opened' })
  assert.deepEqual(((await view(boss, 'returns')).items as Row[]).filter(r => r.order_id === s.id).map(r => [r.state, r.qty]), [['requested', 1], ['received', 1], ['received', 1]])
})
