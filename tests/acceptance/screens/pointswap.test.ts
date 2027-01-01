// A customer turns points into a credit on their member page in the shop, on a laptop and a phone, in three languages.
import test, { after, before } from 'node:test'
import assert from 'node:assert/strict'
import { site, small, sound } from '../lib/screens.ts'
import type { Site } from '../lib/screens.ts'

let x: Site
before(async () => { x = await site() }); after(() => x?.close())
type Row = Record<string, any>
const post = async (p: any, path: string, input: Row): Promise<Row> => { const a = await p.evaluate(async ([path, input]: any) => { const r = await fetch('/api/v1/' + path, { method: 'POST', headers: { 'content-type': 'application/json', 'x-rona': '1', 'idempotency-key': crypto.randomUUID() }, body: JSON.stringify(input) }), got = await r.json(); return r.ok ? got : { error: got } }, [path, input]); assert.ok(!a.error, path + ' ' + JSON.stringify(a.error)); return a }
const view = (p: any, path: string): Promise<Row> => p.evaluate(async (u: string) => (await fetch('/api/v1/staff/' + u)).json(), path)

for (const [market, size, lang, words] of [
  ['ID', undefined, 'id', { need: /^\d+ poin lagi untuk kredit/, swap: /^Tukar 50 poin jadi kredit/, yes: 'Ya, tukar poin', no: 'Simpan poin', done: 'Kreditmu sudah siap.', one: /^Untuk satu botol, sampai/, use: 'Pakai kredit' }],
  ['MY', small, 'ms', { need: /^\d+ mata lagi untuk kredit/, swap: /^Tukar 50 mata kepada kredit/, yes: 'Ya, tukar mata', no: 'Simpan mata', done: 'Kredit anda sudah sedia.', one: /^Untuk satu botol, sehingga/, use: 'Guna kredit' }],
  ['ID', small, 'en', { need: /^\d+ more points for a credit of/, swap: /^Turn 50 points into a credit of/, yes: 'Yes, turn them in', no: 'Keep my points', done: 'Your credit is ready.', one: /^For one bottle, until/, use: 'Use credit' }]
] as const) test(`[R097] ${market} ${lang}: points become a credit after one question`, async () => {
  const till = await x.staff('cashier', market), care = await x.staff('care', market), lanes = await view(till, 'till'), at = lanes.shift?.location ?? lanes.tills[0].location, shot = async (p: any, name: string) => { if (process.env.SHOTS) await p.screenshot({ path: `${process.env.SHOTS}${market}-${lang}-${name}.png`, fullPage: true }) }
  const shop: Row = await till.evaluate(async (m: string) => (await fetch('/api/v1/shop/catalogue?market=' + m)).json(), market), k = (shop.items as Row[]).find(k => k.own && k.kind === 'bottle' && k.stock.some((s: Row) => s.store === at && s.level === 'ready'))!, name = 'Sari ' + lang, secret = String(['id', 'ms', 'en'].indexOf(lang) + 2).repeat(40)
  const q = await post(till, 'shop/quote', { market, location: at, lines: [{ sku: k.id, qty: 1 }], fulfil: 'pickup' }); await post(till, 'shop/order', { quote: q.id, secret, total: q.total, lang: 2, name, contact: lang + '@example.test', contact_kind: 'email' })
  const p = await x.page(size), page = async () => { await p.goto(`${x.base}/${market.toLowerCase()}/${lang}/member`); await p.locator('main h1').first().waitFor() }; await page(); await p.evaluate(([key, market]: any) => localStorage.setItem('rona.keys.v1', JSON.stringify([{ key, market, at: Date.now() }])), [secret, market])
  await page(); await p.getByText(words.need).waitFor(); assert.equal(await p.getByRole('button', { name: words.swap }).count(), 0, 'no button before there are enough points'); assert.deepEqual(await sound(p, 'too few points'), []); await shot(p, 'swap-few')
  const id = ((await view(care, 'customers')).items as Row[]).find(c => c.name === name)!.id, open = lanes.shift?.id ?? (await post(till, 'staff/do/shift.open', { till: lanes.tills[0].id, float: 1000000 })).id, lines = [{ sku: k.id, qty: 2 }], price = (await view(till, 'price?lines=' + encodeURIComponent(JSON.stringify(lines)))).total
  await post(till, 'staff/do/pos.sale', { shift: open, lines, expect: price, customer: id, tenders: [{ kind: 'cash', amount: price }] }); const has = async () => (await view(care, 'customer?id=' + id)).balance as number, had = await has(); assert.ok(had >= 50, 'enough points: ' + had)
  await page(); const go = p.getByRole('button', { name: words.swap }), ask = p.locator('dialog[open]'); await go.click(); await ask.getByRole('button', { name: words.no }).waitFor(); assert.deepEqual(await sound(p, 'the question'), []); await shot(p, 'swap-ask')
  await ask.getByRole('button', { name: words.no }).click(); await ask.waitFor({ state: 'detached' }); assert.equal(await has(), had, 'nothing happens before the answer')
  // The answer gets lost on the way back: the page finds the credit by itself, and the points are taken once.
  let lost = false; await p.route(/shop\/profile/, async (r: any) => { if (!lost && r.request().postData()?.includes('"swap"')) { lost = true; await r.fetch(); return r.fulfill({ status: 502, contentType: 'text/plain', body: 'lost' }) } return r.continue() })
  await go.click(); await ask.getByRole('button', { name: words.yes }).click(); await p.locator('main code').first().waitFor(); assert.equal(lost, true); assert.equal(await has(), had - 50); await p.unroute(/shop\/profile/)
  if (had < 100) { await post(till, 'staff/do/pos.sale', { shift: open, lines, expect: price, customer: id, tenders: [{ kind: 'cash', amount: price }] }); await page() }
  const now = await has(); await go.click(); await ask.getByRole('button', { name: words.yes }).click(); await p.getByText(words.done).waitFor(); assert.equal(await has(), now - 50); assert.equal(await p.locator('main code').count(), 2); assert.deepEqual(await sound(p, 'the new credit'), []); await shot(p, 'swap-done')
  // Checkout offers it with one tap, and once no order is open the front page tells about it.
  const quoted = () => p.waitForResponse((r: any) => r.url().includes('/shop/quote') && r.ok()).then((r: any) => r.json()) as Promise<Row>, first = `${x.base}/${market.toLowerCase()}/${lang}`
  await p.evaluate(([sku, market, at]: any) => { localStorage.setItem('rona.bag.v1', JSON.stringify({ ID: [], MY: [], [market]: [{ sku, qty: 1 }] })); localStorage.setItem('rona.store.v1', JSON.stringify({ [market]: at })) }, [k.id, market, at]); const full = quoted(); await p.goto(first + '/checkout'); const before = (await full).total
  await p.getByText(words.one).waitFor(); assert.deepEqual(await sound(p, 'checkout with a credit'), []); await shot(p, 'swap-offer'); const less = quoted(); await p.getByRole('button', { name: words.use }).click(); assert.equal((await less).total, before - (market === 'ID' ? 25000 : 1000)); assert.equal(await p.getByText(words.one).count(), 0)
  await post(p, 'shop/cancel', { secret }); await p.goto(first); await p.getByText(new RegExp(words.one.source.slice(1))).first().waitFor(); assert.deepEqual(await sound(p, 'the front page with a credit'), []); await shot(p, 'swap-home')
})
