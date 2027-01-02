// The buyer cancels on the marketplace after the parcel was packed. The list of parcels says so, and its only button is to take the goods out.
import test, { after, before } from 'node:test'
import assert from 'node:assert/strict'
import { setLang, site, small, sound } from '../lib/screens.ts'
import type { Site } from '../lib/screens.ts'

let x: Site
before(async () => { x = await site() }); after(() => x?.close())
type Row = Record<string, any>
const says = ['Dibatalkan di marketplace. Jangan dikirim.', 'Dibatalkan di pasaran. Jangan hantar.', 'Cancelled on the marketplace. Do not send it.'] as const, go = ['Barang sudah dikeluarkan', 'Barang sudah dikeluarkan', 'Goods taken out'] as const
const view = (p: any, path: string): Promise<Row> => p.evaluate(async (u: string) => (await fetch('/api/v1/staff/' + u)).json(), path), shot = async (p: any, name: string) => { if (process.env.SHOTS) await p.screenshot({ path: `${process.env.SHOTS}${name}.png`, fullPage: true }) }
async function post(p: any, path: string, input: Row): Promise<Row> { const a = await p.evaluate(async ([path, input]: any) => { const r = await fetch('/api/v1/staff/' + path, { method: 'POST', headers: { 'content-type': 'application/json', 'x-rona': '1', 'idempotency-key': crypto.randomUUID() }, body: JSON.stringify(input) }), got = await r.json(); return r.ok ? got : { error: got } }, [path, input]); assert.ok(!a.error, path + ' ' + JSON.stringify(a.error)); return a }
const act = (p: any, op: string, input: Row) => post(p, 'do/' + op, input), head = 'route,shop,order,line,listing,units,unit_amount,currency,variation,pickup_point,attribution,revision,status,deadline'
for (const [market, size, lang] of [['ID', undefined, 0], ['MY', small, 1], ['MY', small, 2]] as const) test(`${market} ${lang}: a cancelled parcel is opened, not sent`, async () => {
  const w = await x.staff('warehouse', market, '/staff', size), c = await x.staff('channels', market, '/staff', size), all = await view(c, 'channels'), shop = all.connections.find((n: Row) => n.route === 'lazada-' + market.toLowerCase()), g = all.listings.find((l: Row) => l.connection === shop.id && l.state === 'mapped'), ext = 'BOX-' + lang
  const file = async (rev: number, status: string) => { const b = await act(c, 'import.stage', { connection: shop.id, csv: `${head}\n${shop.route},${shop.shop},${ext},1,${g.item},1,${market === 'ID' ? 389000 : 19900},${market === 'ID' ? 'IDR' : 'MYR'},${g.variation},,,${rev},${status},\n` }); while ((await post(c, 'import-apply', { id: b.id })).remaining); }
  await file(1, 'new'); const id = ((await view(w, 'dispatch')).orders as Row[]).find(o => o.origin === 'lazada' && o.to_pick)!.id, o = await view(w, 'order?id=' + id), barcode = ((await view(w, 'sku?id=' + o.lines[0].sku)).aliases as Row[]).find(a => a.kind === 'barcode')!.value
  await act(w, 'pick.confirm', { order: id, items: o.holds.map((h: Row) => ({ hold: h.id, lot_code: h.lot_code, barcode, seal_ok: true, leak_ok: true })) }); await act(w, 'parcel.pack', { order: id, holds: o.holds.map((h: Row) => h.id) }); await file(2, 'cancelled')
  await setLang(w, lang); await w.goto(x.base + '/staff/orders/' + id); await w.locator('main').getByText(says[lang]).waitFor(); await shot(w, `box-${lang}-a`); assert.deepEqual(await sound(w, 'the order'), [])
  await w.goto(x.base + '/staff/dispatch?part=parcels'); const main = w.locator('main'); await main.getByText(says[lang]).waitFor(); await shot(w, `box-${lang}-b`); assert.deepEqual(await sound(w, 'the parcels'), [])
  await main.getByRole('button', { name: go[lang] }).click(); const d = w.locator('dialog[open]').last(); await d.getByRole('textbox').fill('Back on the shelf'); await shot(w, `box-${lang}-c`); assert.deepEqual(await sound(w, 'the dialog'), []); await d.locator('button[type=submit]').click(); await main.getByText(says[lang]).waitFor({ state: 'detached' }); assert.equal(((await view(w, 'order?id=' + id)).parcels as Row[])[0].state, 'cancelled')
})
