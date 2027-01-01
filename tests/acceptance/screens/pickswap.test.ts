// A damaged bottle is found while an order is picked: one unit is replaced from the same lot, and the order is picked on.
import test, { after, before } from 'node:test'
import assert from 'node:assert/strict'
import { setLang, site, small, sound } from '../lib/screens.ts'
import type { Site } from '../lib/screens.ts'

let x: Site
before(async () => { x = await site() }); after(() => x?.close())
type Row = Record<string, any>
const shot = async (p: any, name: string) => { if (process.env.SHOTS) await p.screenshot({ path: `${process.env.SHOTS}${name}.png` }) }
const send = (p: any, url: string, input: Row): Promise<Row> => p.evaluate(async ([url, input]: any) => { const r = await fetch('/api/v1/' + url, { method: 'POST', headers: { 'content-type': 'application/json', 'x-rona': '1', 'idempotency-key': crypto.randomUUID() }, body: JSON.stringify(input) }), got = await r.json(); return r.ok ? got : { error: got } }, [url, input])
const view = (p: any, path: string): Promise<Row> => p.evaluate(async (u: string) => (await fetch('/api/v1/staff/' + u)).json(), path)

for (const [market, size] of [['ID', undefined], ['MY', small]] as const) test(`[R058.1] ${market}: one damaged bottle of an order is set aside and replaced`, async () => {
  const boss = await x.staff('manager', market, '/staff', size), location = (await view(boss, 'me')).grants[0].location, sku = ((await view(boss, 'catalogue')).items as Row[]).find(k => k.code === 'S01')!.id, d = boss.locator('dialog[open]').last()
  const aside = async () => ((await view(boss, 'lots?sku=' + sku)).items as Row[]).flatMap(l => l.stock as Row[]).filter(s => s.location === location && s.bucket === 'damaged').reduce((a, s) => a + s.qty, 0)
  for (const [lang, go, swap] of [[0, 'Ada yang rusak', 'Ganti lot'], [1, 'Ada yang rosak', 'Tukar lot'], [2, 'Damaged', 'Swap lot']] as const) {
    const q = await send(boss, 'shop/quote', { market, location, lines: [{ sku, qty: 2 }], fulfil: 'pickup' }); assert.ok(!q.error, JSON.stringify(q)); const o = await send(boss, 'shop/order', { quote: q.id, secret: (market === 'ID' ? 'F' : 'G').repeat(39) + 'ABC'[lang], total: q.total, lang }); assert.ok(!o.error, JSON.stringify(o)); const was = await aside()
    await setLang(boss, lang); await boss.goto(x.base + '/staff/orders/' + o.id); await boss.getByRole('button', { name: go, exact: true }).click(); await d.locator('select').waitFor(); assert.deepEqual([await d.locator('input').first().inputValue(), (await d.locator('select').evaluate((e: any) => e.selectedOptions[0].textContent)).includes('S01-A')], ['1', true], 'one unit of the same lot is filled in')
    await d.locator('textarea, input').last().fill('Leaks'); assert.deepEqual(await sound(boss, 'the form ' + lang), []); await shot(boss, `${market}-broken-${lang}`); await d.locator('button[type=submit]').click(); await d.waitFor({ state: 'detached' }); assert.equal(await aside(), was + 1)
    const lots = (await view(boss, 'order?id=' + o.id)).holds as Row[]; assert.deepEqual(lots.map(h => [h.qty, h.state]), [[2, 'held']]); await boss.getByRole('button', { name: swap, exact: true }).waitFor(); assert.deepEqual(await sound(boss, 'the order ' + lang), []); await boss.getByRole('button', { name: swap, exact: true }).scrollIntoViewIfNeeded(); await shot(boss, `${market}-swaporder-${lang}`)
  }
})
