// A transfer was put on the wrong order: finance takes it off on the order page, and it waits under Payments.
import test, { after, before } from 'node:test'
import assert from 'node:assert/strict'
import { setLang, site, small, sound } from '../lib/screens.ts'
import type { Site } from '../lib/screens.ts'

let x: Site
before(async () => { x = await site() }); after(() => x?.close())
type Row = Record<string, any>
const words = [['Bukan untuk pesanan ini', 'Dilepas dari pesanan yang salah'], ['Bukan untuk pesanan ini', 'Ditanggalkan daripada pesanan yang salah'], ['Not for this order', 'Taken off the wrong order']] as const
const view = (p: any, path: string): Promise<Row> => p.evaluate(async (u: string) => (await fetch('/api/v1/staff/' + u)).json(), path), shot = async (p: any, name: string) => { if (process.env.SHOTS) await p.screenshot({ path: `${process.env.SHOTS}${name}.png` }) }
const post = async (p: any, path: string, input: Row): Promise<Row> => { const a = await p.evaluate(async ([path, input]: any) => { const r = await fetch('/api/v1/' + path, { method: 'POST', headers: { 'content-type': 'application/json', 'x-rona': '1', 'idempotency-key': crypto.randomUUID() }, body: JSON.stringify(input) }), got = await r.json(); return r.ok ? got : { error: got } }, [path, input]); assert.equal(a.error, undefined, path + ' ' + JSON.stringify(a.error)); return a }

for (const [market, size, lang] of [['ID', undefined, 0], ['MY', small, 1], ['MY', small, 2]] as const) test(`[R058] ${market} ${lang}: a payment on the wrong order is taken off`, async () => {
  const w = words[lang], till = await x.staff('cashier', market, '/staff'), p = await x.staff('finance', market, '/staff', size), at = (await view(till, 'till')).tills[0].location, shop: Row = await till.evaluate(async (m: string) => (await fetch('/api/v1/shop/catalogue?market=' + m)).json(), market), k = (shop.items as Row[]).find(k => k.own && k.kind === 'bottle' && k.stock.some((s: Row) => s.store === at && s.level === 'ready'))!
  const q = await post(till, 'shop/quote', { market, location: at, lines: [{ sku: k.id, qty: 1 }], fulfil: 'pickup' }), o = await post(till, 'shop/order', { quote: q.id, secret: (market + lang).padEnd(48, 'w'), total: q.total, lang, name: 'Sari', contact: `sari${lang}@example.test`, contact_kind: 'email' }), ref = `WRONG-${market}-${lang}`
  await post(till, 'staff/do/tender.record', { order: o.id, kind: 'transfer', amount: q.total, reference: ref, evidence: 'provider_confirmed' }); await setLang(p, lang); await p.goto(x.base + '/staff/orders/' + o.id); const d = p.locator('dialog[open]').last(), go = p.getByRole('button', { name: w[0] })
  await go.scrollIntoViewIfNeeded(); assert.deepEqual(await sound(p, 'the order'), []); await shot(p, `off-${lang}-a`); await go.click(); await d.getByRole('textbox').fill('For R-2'); assert.deepEqual(await sound(p, 'the form'), []); await shot(p, `off-${lang}-b`)
  const r = p.waitForResponse((r: any) => r.url().includes('/do/tender.release')); await d.locator('button[type=submit]').click(); assert.equal((await r).status(), 200); await d.waitFor({ state: 'detached' }); await go.waitFor({ state: 'detached' }); assert.equal((await view(p, 'order?id=' + o.id)).pay, 'unpaid')
  await p.goto(x.base + '/staff/payments'); await p.getByText(ref, { exact: true }).first().waitFor(); await p.getByText(w[1], { exact: true }).first().waitFor(); assert.deepEqual(await sound(p, 'the payments'), []); await shot(p, `off-${lang}-c`)
})
