// A cashier leaves a note on an order. The warehouse sees the mark in its list and reads the note while it picks.
import test, { after, before } from 'node:test'
import assert from 'node:assert/strict'
import { setLang, site, small, sound } from '../lib/screens.ts'
import type { Site } from '../lib/screens.ts'

let x: Site
before(async () => { x = await site() }); after(() => x?.close())
type Row = Record<string, any>
const view = (p: any, path: string): Promise<Row> => p.evaluate(async (u: string) => (await fetch('/api/v1/' + u)).json(), path)
const post = async (p: any, path: string, input: Row): Promise<Row> => { const a = await p.evaluate(async ([path, input]: any) => { const r = await fetch('/api/v1/' + path, { method: 'POST', headers: { 'content-type': 'application/json', 'x-rona': '1', 'idempotency-key': crypto.randomUUID() }, body: JSON.stringify(input) }), got = await r.json(); return r.ok ? got : { error: got } }, [path, input]); assert.equal(a.error, undefined, path + ' ' + JSON.stringify(a.error)); return a }
const words = [['Tulis catatan', 'Simpan catatan', 'Catatan pesanan', 'Hapus'], ['Tulis nota', 'Simpan nota', 'Nota pesanan', 'Buang'], ['Write a note', 'Save note', 'Order notes', 'Remove']] as const

for (const [market, size, lang] of [['ID', undefined, 0], ['MY', small, 1], ['MY', small, 2]] as const) test(`[R061] ${market} ${lang}: a note on an order`, async () => {
  const w = words[lang], p = await x.staff('manager', market, '/staff', size), shot = async (n: string) => { if (process.env.SHOTS) await p.screenshot({ path: `${process.env.SHOTS}note-${lang}-${n}.png` }) }; await setLang(p, lang)
  const till = await x.staff('cashier', market, '/staff', size), at = (await view(till, 'staff/till')).tills[0].location, k = ((await view(till, 'shop/catalogue?market=' + market)).items as Row[]).find(k => k.own && k.kind === 'bottle' && k.stock.some((s: Row) => s.store === at && s.level === 'ready'))!
  const q = await post(till, 'shop/quote', { market, location: at, lines: [{ sku: k.id, qty: 1 }], fulfil: 'pickup' }), order = await post(till, 'shop/order', { quote: q.id, secret: (market + lang).padEnd(48, 'n'), total: q.total, lang: 2, name: 'Sari', contact: 'sari@example.test', contact_kind: 'email' }); await post(p, 'staff/do/tender.record', { order: order.id, kind: 'transfer', amount: q.total, reference: `NOTE-${market}-${lang}`, evidence: 'provider_confirmed' })
  const text = `Comes on Saturday after five ${lang}. ` + 'x'.repeat(60), d = p.locator('dialog[open]').last(), main = p.locator('main'), said = (op: string) => p.waitForResponse((r: any) => r.url().includes('/do/' + op))
  await p.goto(x.base + '/staff/orders/' + order.id); await p.getByRole('button', { name: w[0] }).click(); await d.locator('textarea, input').first().fill(text); assert.deepEqual(await sound(p, 'writing'), []); await shot('a')
  const r = said('order.note'); await d.getByRole('button', { name: w[1] }).click(); assert.equal((await r).status(), 200); await main.getByText(text).waitFor(); assert.deepEqual(await sound(p, 'on the order'), []); await shot('b')
  await p.goto(x.base + '/staff/dispatch'); await main.getByText(w[2], { exact: true }).first().waitFor(); assert.deepEqual(await sound(p, 'the list'), []); await shot('c')
  await p.goto(`${x.base}/staff/orders/${order.id}?do=pick`); await d.getByText(text).waitFor(); assert.equal(await d.getByRole('button', { name: w[3], exact: true }).count(), 0); assert.deepEqual(await sound(p, 'picking'), []); await shot('d')
  await p.goto(x.base + '/staff/orders/' + order.id); await main.getByRole('button', { name: w[3], exact: true }).click(); const gone = said('order.unnote'); await d.locator('button[type=submit]').click(); assert.equal((await gone).status(), 200); await d.waitFor({ state: 'detached' }); await main.getByText(text).waitFor({ state: 'detached' })
})
