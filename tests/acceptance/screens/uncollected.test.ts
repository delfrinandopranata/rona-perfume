// The list of orders that nobody collects, on a laptop and a phone. The clock of the server can't be moved here, so its real answer is made four days older on the way.
import test, { after, before } from 'node:test'
import assert from 'node:assert/strict'
import { setLang, site, small, sound } from '../lib/screens.ts'
import type { Site } from '../lib/screens.ts'

let x: Site
before(async () => { x = await site() }); after(() => x?.close())
type Row = Record<string, any>
const view = (p: any, path: string): Promise<Row> => p.evaluate(async (u: string) => (await fetch('/api/v1/staff/' + u)).json(), path)
const post = async (p: any, path: string, input: Row): Promise<Row> => { const a = await p.evaluate(async ([path, input]: any) => { const r = await fetch('/api/v1/' + path, { method: 'POST', headers: { 'content-type': 'application/json', 'x-rona': '1', 'idempotency-key': crypto.randomUUID() }, body: JSON.stringify(input) }), got = await r.json(); return r.ok ? got : { error: got } }, [path, input]); assert.equal(a.error, undefined, path + ' ' + JSON.stringify(a.error)); return a }

for (const [market, size] of [['ID', undefined], ['MY', small]] as const) test(`[R063.1] ${market}: staff write down the day on which a customer collects`, async () => {
  const till = await x.staff('cashier', market, '/staff', size), boss = await x.staff('manager', market, '/staff', size), at = (await view(till, 'till')).tills[0].location, shot = async (name: string) => { if (process.env.SHOTS) await till.screenshot({ path: `${process.env.SHOTS}${market}-left-${name}.png`, fullPage: true }) }
  const shop: Row = await till.evaluate(async (m: string) => (await fetch('/api/v1/shop/catalogue?market=' + m)).json(), market), k = (shop.items as Row[]).find(k => k.own && k.kind === 'bottle' && k.stock.some((s: Row) => s.store === at && s.level === 'ready'))!
  const q = await post(till, 'shop/quote', { market, location: at, lines: [{ sku: k.id, qty: 1 }], fulfil: 'pickup' }), o = await post(till, 'shop/order', { quote: q.id, secret: market.padEnd(48, 'u'), total: q.total, lang: 2, name: 'Sari', contact: 'sari@example.test', contact_kind: 'email' })
  await post(boss, 'staff/do/tender.record', { order: o.id, kind: 'transfer', amount: q.total, reference: 'LEFT-' + market, evidence: 'provider_confirmed' }); const number = (await view(boss, 'order?id=' + o.id)).number
  await till.goto(x.base + '/staff/dispatch?part=collect'); await till.getByText(/Tidak ada pesanan yang tertinggal|Tiada pesanan yang tertinggal|No order has been left behind/).waitFor()
  await till.route('**/api/v1/staff/dispatch*', async r => { const a = await r.fetch(), b = await a.json(); await r.fulfill({ response: a, json: { ...b, orders: b.orders.map((y: Row) => y.id === o.id ? { ...y, ready_at: b.now - 4 * 86400000, uncollected: y.coming ? 0 : 1 } : y) } }) })
  for (const [lang, title] of [[0, 'Catat hari datang'], [1, 'Catat hari datang'], [2, 'Write down the day']] as const) { await setLang(till, lang); await till.goto(x.base + '/staff/dispatch?part=collect'); await till.getByRole('link', { name: number }).waitFor(); await till.getByRole('button', { name: title }).waitFor(); assert.deepEqual(await sound(till, 'the list ' + lang), []); await shot(String(lang)) }
  const d = till.locator('dialog[open]').first(), day = (n: number) => new Date(Date.now() + n * 86400000).toISOString().slice(0, 10), send = d.locator('button[type=submit]')
  await till.getByRole('button', { name: 'Write down the day' }).click(); await d.locator('input[type=date]').fill(day(40)); await send.click(); await d.getByText('more than two weeks ahead').waitFor(); assert.deepEqual(await sound(till, 'the refusal'), []); await shot('refused')
  await d.locator('input[type=date]').fill(day(2)); await send.click(); await till.getByText('No order has been left behind.').waitFor(); assert.equal((await view(till, 'order?id=' + o.id)).coming, day(2))
  await till.goto(x.base + '/staff/orders/' + o.id); await till.getByText('The customer comes on').waitFor()
  // Once the goods are picked, the page of the order offers the same.
  assert.equal(await till.getByRole('button', { name: 'Write down the day' }).count(), 0); const hold = (await view(boss, 'order?id=' + o.id)).holds[0], barcode = ((await view(boss, 'sku?id=' + k.id)).aliases as Row[]).find(a => a.kind === 'barcode')!.value; await post(boss, 'staff/do/pick.confirm', { order: o.id, items: [{ hold: hold.id, lot_code: hold.lot_code, barcode, seal_ok: true, leak_ok: true }] })
  await till.reload(); await till.getByRole('button', { name: 'Write down the day' }).waitFor(); assert.deepEqual(await sound(till, 'the order'), []); await shot('order')
})
