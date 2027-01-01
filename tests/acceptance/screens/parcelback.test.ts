// A parcel that the carrier brings back is taken in from its order, and the buyer reads what happened.
import test, { after, before } from 'node:test'
import assert from 'node:assert/strict'
import { setLang, site, small, sound } from '../lib/screens.ts'
import type { Site } from '../lib/screens.ts'

let x: Site
before(async () => { x = await site() }); after(() => x?.close())
type Row = Record<string, any>
const shot = async (p: any, name: string) => { if (process.env.SHOTS) await p.screenshot({ path: `${process.env.SHOTS}${name}.png` }) }
const send = (p: any, url: string, input: Row): Promise<Row> => p.evaluate(async ([url, input]: any) => { const r = await fetch('/api/v1/' + url, { method: 'POST', headers: { 'content-type': 'application/json', 'x-rona': '1', 'idempotency-key': crypto.randomUUID() }, body: JSON.stringify(input) }), got = await r.json(); return r.ok ? got : { error: got } }, [url, input])
const act = async (p: any, op: string, input: Row): Promise<Row> => { const a = await send(p, 'staff/do/' + op, input); assert.ok(!a.error, op + ' ' + JSON.stringify(a.error)); return a }
const view = (p: any, path: string): Promise<Row> => p.evaluate(async (u: string) => (await fetch('/api/v1/staff/' + u)).json(), path)

for (const [market, size] of [['ID', undefined], ['MY', small]] as const) test(`[R064.1] ${market}: a parcel that could not be delivered is taken back in`, async () => {
  const boss = await x.staff('manager', market, '/staff', size), safe = await x.staff('safety', market, '/staff', size), w = await x.staff('warehouse', market, '/staff', size), day = new Date(Date.now() + 90 * 86400000).toISOString().slice(0, 10)
  const location = (await view(boss, 'me')).grants[0].location, sku = ((await view(boss, 'catalogue')).items as Row[]).find(k => k.code === 'S01')!.id, barcode = ((await view(w, 'sku?id=' + sku)).aliases as Row[]).find(a => a.kind === 'barcode')!.value
  const lane = await act(w, 'doc.save', { kind: 'lane', subject: 'example-road', data: { carrier: 'Example', service: 'Road', direction: 'outward', mode: 'road', from: 'Here', to: 'There', max_ml: 100, max_units: 9, fee: 1000, classification: 'Fictional', contract: 'EXAMPLE', accepted: true, promise_days: 3, expires: day } }); await act(w, 'doc.move', { id: lane.id, rev: 1, to: 'review', reason: 'Ready' }); await act(safe, 'doc.move', { id: lane.id, rev: 1, to: 'approved', reason: 'Read' })
  for (const [lang, take, came, told, page] of [[0, 'Terima kembali', 'Kembali dari kurir', 'Tidak sampai, kembali ke toko', 'id'], [1, 'Terima kembali', 'Kembali daripada kurier', 'Tidak sampai, kembali ke kedai', 'ms'], [2, 'Take back in', 'Came back', 'Not delivered, back in the store', 'en']] as const) {
    const secret = (market === 'ID' ? 'D' : 'M').repeat(39) + 'ABC'[lang], q = await send(boss, 'shop/quote', { market, location, lines: [{ sku, qty: 1 }], fulfil: 'delivery', lane: lane.id }); assert.ok(!q.error, JSON.stringify(q)); const o = await send(boss, 'shop/order', { quote: q.id, secret, total: q.total, lang, address: 'Example lane 9, Old town 10000' }); assert.ok(!o.error, JSON.stringify(o)); const order = o.id
    await act(boss, 'tender.record', { order, kind: 'transfer', amount: q.total, evidence: 'provider_confirmed', reference: 'HOME-' + market + lang }); const holds = (await view(w, 'order?id=' + order)).holds as Row[]; await act(w, 'pick.confirm', { order, items: holds.map(h => ({ hold: h.id, lot_code: h.lot_code, barcode, seal_ok: true, leak_ok: true })) })
    const { id } = await act(w, 'parcel.pack', { order, holds: holds.map(h => h.id), lane: lane.id, documents: 'Form 1' }); for (const to of ['labelled', 'accepted', 'failed']) await act(w, 'parcel.update', { id, to, tracking: 'TRK-' + lang, evidence: 'Nobody home' })
    await setLang(boss, lang); await boss.goto(x.base + '/staff/dispatch?part=parcels'); await boss.getByRole('button', { name: take, exact: true }).first().waitFor(); assert.deepEqual(await sound(boss, 'the parcels ' + lang), []); await shot(boss, `${market}-list-${lang}`)
    await boss.goto(x.base + '/staff/orders/' + order); await boss.getByRole('button', { name: take, exact: true }).click(); const d = boss.locator('dialog[open]').last(); await d.locator('select').first().waitFor(); assert.equal(await d.locator('select').first().inputValue(), location, 'the store of the order is chosen already')
    await d.getByText(['Utuh', 'Masih bermeterai', 'Sealed'][lang]!, { exact: true }).click().catch(async () => { await d.locator('select').nth(1).selectOption('sealed') }); await d.locator('textarea').last().fill('The carrier brought it back'); assert.deepEqual(await sound(boss, 'the form ' + lang), []); await shot(boss, `${market}-form-${lang}`); await d.locator('button[type=submit]').click()
    await boss.getByText(came, { exact: true }).waitFor(); assert.equal(await boss.getByRole('button', { name: take, exact: true }).count(), 0); assert.deepEqual(await sound(boss, 'the order ' + lang), []); if (process.env.SHOTS) await boss.screenshot({ path: `${process.env.SHOTS}${market}-order-${lang}.png`, fullPage: true })
    await boss.goto(x.base + '/staff/returns'); await boss.getByText('The carrier brought it back', { exact: false }).first().waitFor()
    const shop = await x.page(size); await shop.goto(`${x.base}/${market.toLowerCase()}/${page}/order`); const key = shop.locator('main').getByRole('textbox').first(); await key.fill(secret); await key.press('Enter'); await shop.getByText(told, { exact: true }).waitFor(); await shop.getByText(told, { exact: true }).scrollIntoViewIfNeeded(); assert.deepEqual(await sound(shop, 'the shop ' + lang), []); await shot(shop, `${market}-shop-${lang}`); await shop.context().close()
  }
})
