// Care corrects a customer's contact, and the address of a delivery, on a laptop and a phone.
import test, { after, before } from 'node:test'
import assert from 'node:assert/strict'
import { setLang, site, small, sound } from '../lib/screens.ts'
import type { Site } from '../lib/screens.ts'

let x: Site
before(async () => { x = await site() }); after(() => x?.close())
type Row = Record<string, any>
const shot = async (p: any, name: string) => { if (process.env.SHOTS) await p.screenshot({ path: `${process.env.SHOTS}${name}.png`, fullPage: true }) }
const send = (p: any, url: string, input: Row): Promise<Row> => p.evaluate(async ([url, input]: any) => { const r = await fetch('/api/v1/' + url, { method: 'POST', headers: { 'content-type': 'application/json', 'x-rona': '1', 'idempotency-key': crypto.randomUUID() }, body: JSON.stringify(input) }), got = await r.json(); return r.ok ? got : { error: got } }, [url, input])
const act = async (p: any, op: string, input: Row): Promise<Row> => { const a = await send(p, 'staff/do/' + op, input); assert.ok(!a.error, op + ' ' + JSON.stringify(a.error)); return a }
const view = (p: any, path: string): Promise<Row> => p.evaluate(async (u: string) => (await fetch('/api/v1/staff/' + u)).json(), path)

for (const [market, size] of [['ID', undefined], ['MY', small]] as const) test(`[R093 R099] ${market}: a wrong contact and a wrong delivery address are put right`, async () => {
  const care = await x.staff('care', market, '/staff', size), boss = await x.staff('manager', market, '/staff', size), safe = await x.staff('safety', market, '/staff', size), w = await x.staff('warehouse', market, '/staff', size); for (const p of [care, boss]) await setLang(p, 2)
  const location = (await view(boss, 'me')).grants[0].location, sku = ((await view(boss, 'catalogue')).items as Row[]).find(k => k.code === 'S01')!.id, day = new Date(Date.now() + 90 * 86400000).toISOString().slice(0, 10)
  const lane = await act(w, 'doc.save', { kind: 'lane', subject: 'example-road', data: { carrier: 'Example', service: 'Road', direction: 'outward', mode: 'road', from: 'Here', to: 'There', max_ml: 100, max_units: 9, fee: 1000, classification: 'Fictional', contract: 'EXAMPLE', accepted: true, promise_days: 3, expires: day } }); await act(w, 'doc.move', { id: lane.id, rev: 1, to: 'review', reason: 'Ready' }); await act(safe, 'doc.move', { id: lane.id, rev: 1, to: 'approved', reason: 'Read' })
  const q = await send(boss, 'shop/quote', { market, location, lines: [{ sku, qty: 1 }], fulfil: 'delivery', lane: lane.id }); assert.ok(!q.error, JSON.stringify(q)); const o = await send(boss, 'shop/order', { quote: q.id, secret: 'c'.repeat(47) + (market === 'ID' ? '1' : '2'), total: q.total, lang: 2, name: 'Sri', contact: 'sari@exampel.test', contact_kind: 'email', address: 'Example lane 9, Old town 10000' }); assert.ok(!o.error, JSON.stringify(o))
  const c = ((await view(care, 'customers?q=Sri')).items as Row[])[0], d = care.locator('dialog[open]').last(), ok = d.locator('button[type=submit]')
  await care.goto(x.base + '/staff/customers/' + c.id); await care.getByRole('button', { name: 'Correct name or contact' }).click(); await d.getByText('Record the identity check first').waitFor(); await care.keyboard.press('Escape')
  await act(care, 'customer.verify', { id: c.id, evidence: 'Code on the receipt' }); await care.reload(); await care.getByRole('button', { name: 'Correct name or contact' }).click(); await d.getByLabel('Name').fill('Sari'); await d.getByLabel(/^Contact/).fill('sari'); await d.getByLabel('Kind of contact').selectOption({ label: 'Email' }); await d.getByLabel('Evidence').fill('Asked in store'); assert.deepEqual(await sound(care, 'the correction'), []); await shot(care, market + '-correct')
  await ok.click(); await d.getByText('Check the contact and choose its kind').waitFor(); await d.getByLabel(/^Contact/).fill('sari@example.test'); await ok.click(); await care.getByRole('heading', { level: 1, name: 'Sari' }).waitFor(); assert.ok(!(await care.locator('main').innerText()).includes('example.test'))
  const order = (await view(care, 'customer?id=' + c.id)).orders[0].id; await care.goto(x.base + '/staff/orders/' + order); await care.getByRole('button', { name: 'Change address' }).click(); await d.getByLabel('Recipient address').fill('Sample road 21, New town 20000'); await d.getByLabel('Reason').fill('Customer moved'); assert.deepEqual(await sound(care, 'the new address'), []); await shot(care, market + '-address'); await ok.click(); await d.waitFor({ state: 'detached' }).catch(() => {})
  await boss.goto(x.base + '/staff/orders/' + order); await boss.getByRole('button', { name: 'Show address' }).click(); await boss.getByText('Sample road 21, New town 20000').waitFor(); assert.deepEqual(await sound(boss, 'an order to deliver'), []); await shot(boss, market + '-order')
  // The address on the screen goes away when it changes, so nobody copies the old one.
  await boss.getByRole('button', { name: 'Change address' }).click(); const e = boss.locator('dialog[open]').last(); await e.getByLabel('Recipient address').fill('Third road 3, New town 30000'); await e.getByLabel('Reason').fill('Moved again'); await e.locator('button[type=submit]').click(); await boss.getByRole('button', { name: 'Show address' }).click(); await boss.getByText('Third road 3, New town 30000').waitFor(); assert.equal(await boss.getByText('Sample road 21').count(), 0)
})
