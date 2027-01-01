// Money that still has to go back to a customer, from the start page to the request, on a laptop and a phone.
import test, { after, before } from 'node:test'
import assert from 'node:assert/strict'
import { setLang, site, small, sound } from '../lib/screens.ts'
import type { Site } from '../lib/screens.ts'

let x: Site
before(async () => { x = await site() }); after(() => x?.close())
type Row = Record<string, any>
const view = (p: any, path: string): Promise<Row> => p.evaluate(async (u: string) => (await fetch('/api/v1/staff/' + u)).json(), path)
const post = async (p: any, path: string, input: Row): Promise<Row> => { const a = await p.evaluate(async ([path, input]: any) => { const r = await fetch('/api/v1/' + path, { method: 'POST', headers: { 'content-type': 'application/json', 'x-rona': '1', 'idempotency-key': crypto.randomUUID() }, body: JSON.stringify(input) }), got = await r.json(); return r.ok ? got : { error: got } }, [path, input]); assert.equal(a.error, undefined, path + ' ' + JSON.stringify(a.error)); return a }

for (const [market, size] of [['ID', undefined], ['MY', small]] as const) test(`[R060.1] ${market}: a paid order that is cancelled is on the list until its refund is requested`, async () => {
  const till = await x.staff('cashier', market, '/staff', size), boss = await x.staff('manager', market, '/staff', size), at = (await view(till, 'till')).tills[0].location
  const shop: Row = await till.evaluate(async (m: string) => (await fetch('/api/v1/shop/catalogue?market=' + m)).json(), market), k = (shop.items as Row[]).find(k => k.own && k.kind === 'bottle' && k.stock.some((s: Row) => s.store === at && s.level === 'ready'))!
  const paid = async (qty: number) => {
    const q = await post(till, 'shop/quote', { market, location: at, lines: [{ sku: k.id, qty }], fulfil: 'pickup' }), o = await post(till, 'shop/order', { quote: q.id, secret: (market + qty).padEnd(48, 'c'), total: q.total, lang: 2, name: 'Sari', contact: `sari${qty}@example.test`, contact_kind: 'email' })
    await post(boss, 'staff/do/tender.record', { order: o.id, kind: 'transfer', amount: q.total, reference: `OWING-${market}-${qty}`, evidence: 'provider_confirmed' }); return o
  }
  const o = await paid(1); await post(boss, 'staff/do/order.cancel', { id: o.id, reason: 'Changed their mind' })
  const number = (await view(boss, 'order?id=' + o.id)).number
  for (const [lang, job, title] of [[0, 'Uang pelanggan yang belum diminta kembali', 'Belum diminta pengembaliannya'], [1, 'Wang pelanggan yang belum diminta balik', 'Bayaran balik belum diminta'], [2, 'Money owed back, refund not requested', 'Refund not requested yet']] as const) {
    await setLang(boss, lang); await boss.goto(x.base + '/staff'); await boss.getByText(job).first().waitFor(); assert.deepEqual(await sound(boss, 'the start page ' + lang), [])
    await boss.goto(x.base + '/staff/payments?part=refunds'); await boss.getByRole('heading', { name: title }).waitFor(); await boss.getByRole('link', { name: number }).waitFor(); assert.deepEqual(await sound(boss, 'the list ' + lang), [])
    if (process.env.SHOTS) await boss.screenshot({ path: `${process.env.SHOTS}${market}-owing-${lang}.png`, fullPage: true })
  }
  const ask = boss.getByRole('button', { name: 'Request refund' }), d = boss.locator('dialog[open]').first(), request = async (reason: string) => { await ask.click(); await d.getByLabel(/Reason/).fill(reason); assert.deepEqual(await sound(boss, 'the request'), []); const amount = Number((await d.getByLabel(/Amount/).inputValue()).replace(market === 'ID' ? /\D/g : /[^\d.]/g, '')); await d.locator('button[type=submit]').click(); await d.getByText('Waiting for approval').waitFor(); await d.getByRole('button', { name: 'Close' }).last().click(); await boss.getByText('is waiting for approval').first().waitFor(); return amount }
  await boss.getByRole('link', { name: number }).click(); await request('Cancelled before pickup')
  await boss.goto(x.base + '/staff/payments?part=refunds'); await boss.getByText('No refunds waiting.').waitFor(); assert.equal(await boss.getByRole('heading', { name: 'Refund not requested yet' }).count(), 0)
  // One of two bottles is taken off. The form offers the price of that one, and nothing is left to ask for after it.
  const two = await paid(2), line = (await view(boss, 'order?id=' + two.id)).lines[0]; await post(boss, 'staff/do/order.cancel_units', { id: two.id, line: line.id, qty: 1, reason: 'One is enough' }); await boss.goto(x.base + '/staff/orders/' + two.id)
  assert.equal(await request('One bottle less'), line.net / 2 / (market === 'ID' ? 1 : 100)); if (process.env.SHOTS) await boss.screenshot({ path: `${process.env.SHOTS}${market}-units.png`, fullPage: true }); assert.equal(await ask.count(), 0, 'nothing is left to ask for')
})
