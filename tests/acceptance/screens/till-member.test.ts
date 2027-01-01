// A customer names an earlier order at the till, before paying or after it. The cashier asks for the name, and the receipt shows the points.
import test, { after, before } from 'node:test'
import assert from 'node:assert/strict'
import { setLang, site, small, sound } from '../lib/screens.ts'
import type { Site } from '../lib/screens.ts'

let x: Site
before(async () => { x = await site() }); after(() => x?.close())
type Row = Record<string, any>
const view = (p: any, path: string): Promise<Row> => p.evaluate(async (u: string) => (await fetch('/api/v1/' + u)).json(), path)
const post = async (p: any, path: string, input: Row): Promise<Row> => { const a = await p.evaluate(async ([path, input]: any) => { const r = await fetch('/api/v1/' + path, { method: 'POST', headers: { 'content-type': 'application/json', 'x-rona': '1', 'idempotency-key': crypto.randomUUID() }, body: JSON.stringify(input) }), got = await r.json(); return r.ok ? got : { error: got } }, [path, input]); assert.equal(a.error, undefined, path + ' ' + JSON.stringify(a.error)); return a }
const words = [['Keanggotaan', 'Nomor pesanan', 'Cari', 'Pakai keanggotaan ini', 'Hapus keanggotaan', 'Tunai, uang pas', 'Poin didapat', 'Pesanan tidak ditemukan.'], ['Keahlian', 'Nombor pesanan', 'Cari', 'Guna keahlian ini', 'Buang keahlian', 'Tunai, wang tepat', 'Mata diperoleh', 'Pesanan tidak dijumpai.'], ['Membership', 'Order number', 'Search', 'Use this membership', 'Remove membership', 'Cash, exact amount', 'Points earned', 'Order not found.']] as const

for (const [market, size, langs] of [['ID', undefined, [0]], ['MY', small, [1, 2]]] as const) test(`[R097] ${market}: a sale counts for a membership`, async () => {
  const p = await x.staff('cashier', market, '/staff', size), had = await view(p, 'staff/till'), at = had.shift?.location ?? had.tills[0].location; if (!had.shift) await post(p, 'staff/do/shift.open', { till: had.tills[0].id, float: 10000 })
  const k = ((await view(p, 'shop/catalogue?market=' + market)).items as Row[]).find(k => k.own && k.kind === 'bottle' && k.stock.some((s: Row) => s.store === at && s.level === 'ready'))!
  const q = await post(p, 'shop/quote', { market, location: at, lines: [{ sku: k.id, qty: 1 }], fulfil: 'pickup' }), order = await post(p, 'shop/order', { quote: q.id, secret: market.padEnd(48, 'm'), total: q.total, lang: 2, name: 'Sari Wulan Dewi', contact: 'sari@example.test', contact_kind: 'email' }), number = (await view(p, 'staff/order?id=' + order.id)).number as string
  for (const lang of langs) {
    const w = words[lang], d = p.locator('dialog[open]').last(), main = p.locator('main'), button = (name: string) => main.getByRole('button', { name, exact: true }), shot = async (n: string) => { if (process.env.SHOTS) await p.screenshot({ path: `${process.env.SHOTS}member-${lang}-${n}.png` }) }; await setLang(p, lang)
    await p.goto(x.base + '/staff/till'); await main.locator('button[data-field]').filter({ hasText: k.name }).first().click(); await button(w[0]).click(); const field = d.getByRole('textbox')
    await field.fill('R-999999'); await d.getByRole('button', { name: w[2] }).click(); await d.getByText(w[7]).waitFor(); assert.deepEqual(await sound(p, 'not found'), [])
    await field.fill(number); await d.getByRole('button', { name: w[2] }).click(); await d.getByText('Sari D.').waitFor(); assert.deepEqual(await sound(p, 'found'), []); await shot('a')
    await d.getByRole('button', { name: w[3] }).click(); await d.waitFor({ state: 'detached' }); await button(w[4]).click(); await button(w[0]).click(); await field.fill(number); await field.press('Enter'); await d.getByRole('button', { name: w[3] }).click(); await d.waitFor({ state: 'detached' })
    await main.getByText('Sari D.').waitFor(); assert.deepEqual(await sound(p, 'basket'), []); await shot('b')
    await button(w[5]).click(); const sold = p.waitForResponse((r: any) => r.url().includes('/do/pos.sale')); await d.locator('button[type=submit]').click(); assert.equal((await sold).status(), 200)
    await p.locator('article.receipt').getByText(w[6]).waitFor(); assert.deepEqual(await sound(p, 'receipt'), []); await shot('c')
    // The next customer pays first and then thinks of the membership.
    await p.goto(x.base + '/staff/till'); await main.locator('button[data-field]').filter({ hasText: k.name }).first().click(); await button(w[5]).click(); const paid = p.waitForResponse((r: any) => r.url().includes('/do/pos.sale')); await d.locator('button[type=submit]').click(); const id = (await (await paid).json()).id as string
    await button(w[0]).click(); await field.fill(''); await field.pressSequentially(number, { delay: 1 }); await field.press('Enter'); await d.getByText('Sari D.').waitFor(); assert.deepEqual(await sound(p, 'after the sale'), []); await shot('d')
    const added = p.waitForResponse((r: any) => r.url().includes('/do/order.member')); await d.getByRole('button', { name: w[3] }).click(); assert.equal((await added).status(), 200); await p.locator('article.receipt').getByText(w[6]).waitFor(); assert.equal(await button(w[0]).count(), 0)
    await p.goto(x.base + '/staff/orders/' + id); await main.getByRole('heading', { level: 1 }).waitFor(); assert.equal(await button(w[0]).count(), 0)
  }
})
