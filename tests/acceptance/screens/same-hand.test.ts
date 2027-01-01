// The manager sees which memberships one cashier gave many store sales.
import test, { after, before } from 'node:test'
import assert from 'node:assert/strict'
import { setLang, site, small, sound } from '../lib/screens.ts'
import type { Site } from '../lib/screens.ts'

let x: Site
before(async () => { x = await site() }); after(() => x?.close())
type Row = Record<string, any>
const view = (p: any, path: string): Promise<Row> => p.evaluate(async (u: string) => (await fetch('/api/v1/' + u)).json(), path)
const post = async (p: any, path: string, input: Row): Promise<Row> => { const a = await p.evaluate(async ([path, input]: any) => { const r = await fetch('/api/v1/' + path, { method: 'POST', headers: { 'content-type': 'application/json', 'x-rona': '1', 'idempotency-key': crypto.randomUUID() }, body: JSON.stringify(input) }), got = await r.json(); return r.ok ? got : { error: got } }, [path, input]); assert.equal(a.error, undefined, path + ' ' + JSON.stringify(a.error)); return a }
const titles = ['Satu pelanggan, satu kasir', 'Satu pelanggan, satu juruwang', 'One customer, one cashier']

for (const [market, size, langs] of [['ID', undefined, [0]], ['MY', small, [1, 2]]] as const) test(`[R097] ${market}: a membership with many sales from one cashier`, async () => {
  const till = await x.staff('cashier', market, '/staff', size), p = await x.staff('manager', market, '/staff/membership', size), had = await view(till, 'staff/till'), at = had.shift?.location ?? had.tills[0].location, shift = had.shift?.id ?? (await post(till, 'staff/do/shift.open', { till: had.tills[0].id, float: 10000 })).id
  await p.getByRole('heading', { level: 1 }).waitFor(); for (const title of titles) assert.equal(await p.getByRole('heading', { name: title }).count(), 0)
  const k = ((await view(till, 'shop/catalogue?market=' + market)).items as Row[]).find(k => k.own && k.kind === 'bottle' && k.stock.some((s: Row) => s.store === at && s.level === 'ready'))!, lines = [{ sku: k.id, qty: 1 }]
  const q = await post(till, 'shop/quote', { market, location: at, lines, fulfil: 'pickup' }), order = await post(till, 'shop/order', { quote: q.id, secret: market.padEnd(48, 'h'), total: q.total, lang: 2, name: 'Sari Wulan Dewi', contact: 'sari@example.test', contact_kind: 'email' }), number = (await view(till, 'staff/order?id=' + order.id)).number, customer = (await view(till, 'staff/member?number=' + number)).id
  const total = (await view(till, 'staff/price?lines=' + encodeURIComponent(JSON.stringify(lines)))).total, sell = (more: Row) => post(till, 'staff/do/pos.sale', { shift, lines, expect: total, tenders: [{ kind: 'cash', amount: total }], ...more })
  await sell({ customer }); await sell({ customer }); await post(till, 'staff/do/order.member', { order: (await sell({})).id, customer })
  for (const lang of langs) {
    await setLang(p, lang); await p.goto(x.base + '/staff/membership'); const h = p.getByRole('heading', { name: titles[lang] }); await h.waitFor(); await h.scrollIntoViewIfNeeded(); await p.getByText('Sari D.').waitFor(); assert.deepEqual(await sound(p, 'the list ' + lang), [])
    if (process.env.SHOTS) { await p.evaluate(() => [...document.querySelectorAll('h2')].find(h => /Satu pel|One cust/.test(h.textContent!))!.scrollIntoView()); await p.screenshot({ path: `${process.env.SHOTS}hand-${lang}.png` }) }
  }
  await p.getByRole('link', { name: 'Sari D.' }).click(); await p.getByRole('heading', { level: 1, name: 'Sari Wulan Dewi' }).waitFor()
})
