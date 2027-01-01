// The list of parcels says which ones stand still: packed and not with the courier, or with the courier for too long.
import test, { after, before } from 'node:test'
import assert from 'node:assert/strict'
import { setLang, site, small, sound } from '../lib/screens.ts'
import type { Site } from '../lib/screens.ts'

let x: Site
before(async () => { x = await site() }); after(() => x?.close())
type Row = Record<string, any>
const send = (p: any, url: string, input: Row): Promise<Row> => p.evaluate(async ([url, input]: any) => { const r = await fetch('/api/v1/' + url, { method: 'POST', headers: { 'content-type': 'application/json', 'x-rona': '1', 'idempotency-key': crypto.randomUUID() }, body: JSON.stringify(input) }), got = await r.json(); return r.ok ? got : { error: got } }, [url, input])
const act = async (p: any, op: string, input: Row): Promise<Row> => { const a = await send(p, 'staff/do/' + op, input); assert.ok(!a.error, op + ' ' + JSON.stringify(a.error)); return a }
const view = (p: any, path: string): Promise<Row> => p.evaluate(async (u: string) => (await fetch('/api/v1/staff/' + u)).json(), path)

/** The server's clock can't be moved from here, so the two parcels are made older on their way to the page. */
for (const [market, size] of [['ID', undefined], ['MY', small]] as const) test(`${market}: parcels that stand still say for how long`, async () => {
  const boss = await x.staff('manager', market, '/staff', size), safe = await x.staff('safety', market, '/staff', size), w = await x.staff('warehouse', market, '/staff', size), day = new Date(Date.now() + 90 * 86400000).toISOString().slice(0, 10)
  const location = (await view(boss, 'me')).grants[0].location, sku = ((await view(boss, 'catalogue')).items as Row[]).find(k => k.code === 'S01')!.id, barcode = ((await view(w, 'sku?id=' + sku)).aliases as Row[]).find(a => a.kind === 'barcode')!.value
  const lane = await act(w, 'doc.save', { kind: 'lane', subject: 'example-road', data: { carrier: 'Example', service: 'Road', direction: 'outward', mode: 'road', from: 'Here', to: 'There', max_ml: 100, max_units: 9, fee: 1000, classification: 'Fictional', contract: 'EXAMPLE', accepted: true, promise_days: 3, expires: day } }); await act(w, 'doc.move', { id: lane.id, rev: 1, to: 'review', reason: 'Ready' }); await act(safe, 'doc.move', { id: lane.id, rev: 1, to: 'approved', reason: 'Read' })
  const made: string[] = []; for (const n of ['A', 'B', 'C']) {
    const secret = (market === 'ID' ? 'D' : 'M').repeat(39) + n, q = await send(boss, 'shop/quote', { market, location, lines: [{ sku, qty: 1 }], fulfil: 'delivery', lane: lane.id }); assert.ok(!q.error, JSON.stringify(q)); const o = await send(boss, 'shop/order', { quote: q.id, secret, total: q.total, lang: 2, address: 'Example lane 9, Old town 10000' }); assert.ok(!o.error, JSON.stringify(o)); const order = o.id
    await act(boss, 'tender.record', { order, kind: 'transfer', amount: q.total, evidence: 'provider_confirmed', reference: 'HOME-' + market + n }); const holds = (await view(w, 'order?id=' + order)).holds as Row[]; await act(w, 'pick.confirm', { order, items: holds.map(h => ({ hold: h.id, lot_code: h.lot_code, barcode, seal_ok: true, leak_ok: true })) })
    const { id } = await act(w, 'parcel.pack', { order, holds: holds.map(h => h.id), lane: lane.id, documents: 'Form 1' }); for (const to of n === 'B' ? ['labelled', 'accepted'] : []) await act(w, 'parcel.update', { id, to, tracking: 'TRK-1', evidence: 'Courier took it' }); made.push(id)
  }
  assert.ok(((await view(w, 'dispatch')).parcels as Row[]).every(p => !p.slow && p.moved_at))
  await w.route('**/api/v1/staff/dispatch*', async (r: any) => { const a = await r.fetch(), b = await a.json(); for (const p of b.parcels) { const days = [3, 11, 0][made.indexOf(p.id)] ?? 0; if (days) { p.slow = 1; p.moved_at = b.now - days * 86400000 - 1000 } } await r.fulfill({ json: b }) })
  for (const [lang, still, long] of [[0, '3 hari belum diserahkan ke kurir', '11 hari di kurir'], [1, '3 hari belum diserahkan kepada kurier', '11 hari dengan kurier'], [2, '3 days, not with the carrier yet', '11 days with the carrier']] as const) {
    await setLang(w, lang); await w.goto(x.base + '/staff/dispatch?part=parcels'); await w.locator('main').getByText(still).waitFor(); await w.locator('main').getByText(long).waitFor(); assert.equal(await w.locator('main').getByText(/^\d+ (hari|days)/).count(), 2, 'a fresh one says nothing'); assert.deepEqual(await sound(w, 'parcels ' + lang), []); if (process.env.SHOTS) await w.screenshot({ path: `${process.env.SHOTS}${market}-still-${lang}.png`, fullPage: true })
  }
})
