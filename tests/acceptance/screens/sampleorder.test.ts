// A sample that goes with an order: a wrong number is refused beside its field, a right one leads from a recall to the order.
import test, { after, before } from 'node:test'
import assert from 'node:assert/strict'
import { setLang, site, small, sound } from '../lib/screens.ts'
import type { Site } from '../lib/screens.ts'

let x: Site
before(async () => { x = await site() }); after(() => x?.close())
type Row = Record<string, any>
const act = async (p: any, op: string, input: Row): Promise<Row> => { const a = await p.evaluate(async ([op, input]: any) => { const r = await fetch('/api/v1/staff/do/' + op, { method: 'POST', headers: { 'content-type': 'application/json', 'x-rona': '1', 'idempotency-key': crypto.randomUUID() }, body: JSON.stringify(input) }), got = await r.json(); return r.ok ? got : { error: got } }, [op, input]); assert.ok(!a.error, op + ' ' + JSON.stringify(a.error)); return a }
const post = (p: any, path: string, body: Row): Promise<Row> => p.evaluate(async ([path, body]: any) => { const r = await fetch('/api/v1/' + path, { method: 'POST', headers: { 'content-type': 'application/json', 'x-rona': '1', 'idempotency-key': crypto.randomUUID() }, body: JSON.stringify(body) }), got = await r.json(); if (!r.ok) throw new Error(path + JSON.stringify(got)); return got }, [path, body])
const view = (p: any, path: string): Promise<Row> => p.evaluate(async (u: string) => (await fetch('/api/v1/staff/' + u)).json(), path), shot = async (p: any, name: string) => { if (process.env.SHOTS) await p.screenshot({ path: `${process.env.SHOTS}${name}.png`, fullPage: true }) }

for (const [market, size, lang] of [['ID', undefined, 0], ['MY', small, 1], ['ID', small, 2]] as const) test(`[R091] ${market} ${lang}: a sample names a real order, and a recall leads to it`, async () => {
  const m = await x.staff('manager', market, '/staff'), at = (await view(m, 'me')).grants[0].location, shop = await m.evaluate(async (c: string) => (await fetch('/api/v1/shop/catalogue?market=' + c)).json(), market) as Row, k = (shop.items as Row[]).find(k => k.own && k.kind === 'bottle' && k.stock.some((s: Row) => s.store === at && s.level === 'ready'))!
  const q = await post(m, 'shop/quote', { market, location: at, lines: [{ sku: k.id, qty: 1 }], fulfil: 'pickup' }); await post(m, 'shop/order', { quote: q.id, secret: String(lang + 1).repeat(48), total: q.total, lang, name: 'Sari', contact: `sari${lang}@example.test`, contact_kind: 'email' })
  const order = ((await view(m, 'orders')).items as Row[])[0]!; assert.ok(order?.number, 'an order to start from')
  const a = await x.staff('adviser', market, '/staff', size); await setLang(a, lang); await a.goto(x.base + '/staff/discovery'); const vial = a.locator('main li input[type=checkbox]:enabled').nth(lang); /* the recall below takes the vial of the test before */ await vial.waitFor(); await vial.check(); const code = /V\d+/.exec(await vial.locator('xpath=ancestor::li[1]').innerText())![0]
  await a.getByText(['Hubungkan ke pesanan atau kampanye', 'Kaitkan dengan pesanan atau kempen', 'Link to an order or campaign'][lang]!).click(); const field = a.getByLabel(['Nomor pesanan', 'Nombor pesanan', 'Order number'][lang]!), send = a.locator('main form button[type=submit]')
  await field.fill('R-99999999'); await send.click();
  await a.locator('main form [aria-invalid=true]').waitFor(); assert.ok(await field.isEditable()); assert.deepEqual(await sound(a, 'a number that no order has'), []); await shot(a, `${market}${lang}-wrong`)
  await field.fill(order.number.toLowerCase()); await send.click(); await a.getByText(['Sudah diberikan', 'Sudah diberikan', 'Given so far'][lang]!, { exact: true }).first().waitFor(); assert.deepEqual(await sound(a, 'a sample with an order'), []); await shot(a, `${market}${lang}-given`)
  const s = await x.staff('safety', market, '/staff', size); await setLang(s, lang); let id = '', item: Row | undefined
  // Only lots of the vial that was given. A recall of another one would take it from the next test, and the order of the lots differs with each version of the code.
  for (const l of ((await view(s, 'lots')).items as Row[]).filter(l => l.state === 'released').filter(l => JSON.stringify(l).includes(code))) { const r = await act(s, 'recall.open', { lot: l.id, reason: 'Wrong oil' }); item = ((await view(s, 'recall?id=' + r.id)).items as Row[]).find(i => i.visit === order.number); if (item) { id = r.id; break } }
  assert.equal(item?.order_id, order.id); await s.goto(x.base + '/staff/recalls/' + id); const link = s.locator(`main a[href="/staff/orders/${order.id}"]`).first(); await link.waitFor(); assert.match(await link.innerText(), new RegExp(order.number)); assert.deepEqual(await sound(s, 'the recall'), []); await shot(s, `${market}${lang}-recall`)
})
