// A lot was on hold, so a marketplace offered nothing. Once the lot is released the start page says so and one button gives the old share back.
import test, { after, before } from 'node:test'
import assert from 'node:assert/strict'
import { setLang, site, small, sound } from '../lib/screens.ts'
import type { Site } from '../lib/screens.ts'

let x: Site
before(async () => { x = await site() }); after(() => x?.close())
type Row = Record<string, any>
const job = ['Jatah stok toko yang bisa dinaikkan lagi', 'Peruntukan stok kedai yang boleh dinaikkan semula', 'Shop stock shares that can go up again'] as const
const go = ['Kembalikan jatah', 'Pulangkan peruntukan', 'Give shares back'] as const
const save = ['Simpan 1 produk', 'Simpan 1 produk', 'Save 1 products'] as const
const view = (p: any, path: string): Promise<Row> => p.evaluate(async (u: string) => (await fetch('/api/v1/staff/' + u)).json(), path), shot = async (p: any, name: string) => { if (process.env.SHOTS) await p.screenshot({ path: `${process.env.SHOTS}${name}.png` }) }
async function act(p: any, op: string, input: Row) { const a = await p.evaluate(async ([op, input]: any) => { const r = await fetch('/api/v1/staff/do/' + op, { method: 'POST', headers: { 'content-type': 'application/json', 'x-rona': '1', 'idempotency-key': crypto.randomUUID() }, body: JSON.stringify(input) }), got = await r.json(); return r.ok ? got : { error: got } }, [op, input]); assert.ok(!a.error, op + ' ' + JSON.stringify(a.error)); return a }
for (const [market, size, lang] of [['ID', undefined, 0], ['MY', small, 1], ['MY', small, 2]] as const) test(`${market} ${lang}: the old share comes back with one button`, async () => {
  const p = await x.staff('channels', market, '/staff', size), all = await view(p, 'channels'), shop = all.connections.find((c: Row) => c.mode !== 'paused' && c.mode !== 'disabled' && all.listings.some((l: Row) => l.connection === c.id && l.state === 'mapped')), sku = all.listings.find((l: Row) => l.connection === shop.id && l.state === 'mapped').sku
  const share = async () => (await view(p, 'channels')).allocations.find((a: Row) => a.sku === sku && a.slice === shop.pool)
  const w = await x.staff('safety', market, '/staff', size), lots = (await view(w, 'lots?state=released')).items.filter((l: Row) => l.sku === sku && l.stock.some((s: Row) => s.bucket === 'available' && s.location === shop.location)); await act(p, 'allocation.set', { sku, location: shop.location, slice: shop.pool, target: 4, reason: 'Season' })
  for (const l of lots) await act(w, 'lot.hold', { id: l.id, reason: 'Smells off' }); assert.deepEqual([(await share()).target, (await share()).was], [0, 4])
  for (const l of lots) await act(w, 'lot.release', { id: l.id, reason: 'Tested' })
  await setLang(p, lang); await p.goto(x.base + '/staff'); await p.locator('main').getByText(job[lang]).first().waitFor(); assert.deepEqual(await sound(p, 'the start page'), []); await shot(p, `back-${lang}-a`)
  await p.goto(x.base + '/staff/channels?tab=stock'); await p.locator('main').getByRole('button', { name: go[lang], exact: true }).waitFor(); if (process.env.SHOTS) await p.locator('main').getByRole('button', { name: go[lang], exact: true }).scrollIntoViewIfNeeded(); await shot(p, `back-${lang}-b`); assert.deepEqual(await sound(p, 'the stock shares'), [])
  await p.locator('main').getByRole('button', { name: go[lang], exact: true }).click(); const d = p.locator('dialog[open]').last(); await d.getByRole('button', { name: save[lang] }).waitFor(); assert.equal(await d.locator('li input').first().inputValue(), '4'); await shot(p, `back-${lang}-c`); assert.deepEqual(await sound(p, 'the dialog'), [])
  await d.getByRole('button', { name: save[lang] }).click(); await d.waitFor({ state: 'hidden' }); await p.locator('main').getByRole('button', { name: go[lang], exact: true }).waitFor({ state: 'detached' }); const now = await share(); assert.deepEqual([now.target, now.was, now.back], [4, null, 0])
})
