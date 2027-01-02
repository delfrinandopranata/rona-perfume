// Bottles broke, so a marketplace has to offer fewer. The channel lead finds the new number among the exceptions, and the change log says why.
import test, { after, before } from 'node:test'
import assert from 'node:assert/strict'
import { setLang, site, small, sound } from '../lib/screens.ts'
import type { Site } from '../lib/screens.ts'

let x: Site
before(async () => { x = await site() }); after(() => x?.close())
type Row = Record<string, any>
const names = ['Jatah stok kanal diturunkan karena stok berkurang', 'Peruntukan stok saluran dikurangkan kerana stok berkurang', 'Channel stock share lowered because stock went down'] as const
const task = ['Ubah stok di pusat penjual', 'Ubah stok di pusat penjual', 'Change stock in the seller centre'] as const
const view = (p: any, path: string): Promise<Row> => p.evaluate(async (u: string) => (await fetch('/api/v1/staff/' + u)).json(), path), shot = async (p: any, name: string) => { if (process.env.SHOTS) await p.screenshot({ path: `${process.env.SHOTS}${name}.png` }) }
async function act(p: any, op: string, input: Row) { const a = await p.evaluate(async ([op, input]: any) => { const r = await fetch('/api/v1/staff/do/' + op, { method: 'POST', headers: { 'content-type': 'application/json', 'x-rona': '1', 'idempotency-key': crypto.randomUUID() }, body: JSON.stringify(input) }), got = await r.json(); return r.ok ? got : { error: got } }, [op, input]); assert.ok(!a.error, op + ' ' + JSON.stringify(a.error)); return a }
let left = 0
for (const [market, size, lang] of [['ID', undefined, 0], ['MY', small, 1], ['MY', small, 2]] as const) test(`${market} ${lang}: fewer bottles, fewer on offer`, async () => {
  const p = await x.staff('channels', market, '/staff', size), all = await view(p, 'channels'), shop = all.connections.find((c: Row) => c.mode !== 'paused' && c.mode !== 'disabled' && all.listings.some((l: Row) => l.connection === c.id && l.state === 'mapped')), sku = all.listings.find((l: Row) => l.connection === shop.id && l.state === 'mapped').sku
  const w = await x.staff('warehouse', market, '/staff', size), lots = (await view(w, 'lots?state=released')).items.filter((l: Row) => l.sku === sku).flatMap((l: Row) => l.stock.filter((s: Row) => s.bucket === 'available' && s.location === shop.location).map((s: Row) => ({ id: l.id, qty: s.qty }))), free = lots.reduce((a: number, l: Row) => a + l.qty, 0); assert(free > 3, String(free))
  const big = lots.sort((a: Row, b: Row) => b.qty - a.qty)[0]; await act(p, 'allocation.set', { sku, location: shop.location, slice: shop.pool, target: free - 1, reason: 'Season' }); await act(w, 'stock.move', { lot: big.id, location: shop.location, from: 'available', to: 'damaged', qty: 2, reason: 'Fell' }); left = free - 2
  await setLang(p, lang); await p.goto(x.base + '/staff/channels?tab=exceptions'); await p.locator('main').getByText(task[lang]).first().waitFor(); assert.deepEqual(await sound(p, 'the exceptions'), []); await shot(p, `cut-${lang}-a`)
  assert((await view(p, 'channels')).outbox.some((b: Row) => b.state === 'manual' && JSON.parse(b.payload).qty === left && JSON.parse(b.payload).sku === sku))
  const o = await x.staff('owner', market, '/staff', size); await setLang(o, lang); await o.goto(x.base + '/staff/audit'); await o.locator('main').getByText(names[lang]).first().click(); await o.locator('dialog[open]').last().getByText(names[lang]).first().waitFor(); await shot(o, `cut-${lang}-b`); assert.deepEqual(await sound(o, 'the log'), [])
})
