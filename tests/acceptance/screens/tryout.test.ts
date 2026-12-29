// Refills on a laptop and a phone: a booked time whose approval was stopped, and a bottle whose liquid may not be used.
import test, { after, before } from 'node:test'
import assert from 'node:assert/strict'
import { setLang, site, small, sound } from '../lib/screens.ts'
import type { Site } from '../lib/screens.ts'

let x: Site
before(async () => { x = await site() }); after(() => x?.close())
type Row = Record<string, any>
const dialog = (p: any) => p.locator('dialog[open]').first(), view = (p: any, path: string): Promise<Row> => p.evaluate(async (u: string) => (await fetch('/api/v1/staff/' + u)).json(), path)
const post = async (p: any, path: string, input: Row): Promise<Row> => { const a = await p.evaluate(async ([path, input]: any) => { const r = await fetch('/api/v1/' + path, { method: 'POST', headers: { 'content-type': 'application/json', 'x-rona': '1', 'idempotency-key': crypto.randomUUID() }, body: JSON.stringify(input) }), got = await r.json(); return r.ok ? got : { error: got } }, [path, input]); assert.ok(!a.error, path + ' ' + JSON.stringify(a.error)); return a }
const act = (p: any, op: string, input: Row) => post(p, 'staff/do/' + op, input)

for (const [market, size] of [['ID', undefined], ['MY', small]] as const) test(`[R101.2 R103.1] ${market}: a refill time without an approval and a stopped liquid say so`, async () => {
  const start = async (who: string) => { const p = await x.staff(who, market, '/staff', size); await setLang(p, 2); await p.reload(); await p.locator('main h1').first().waitFor(); return p }, shot = async (p: any, name: string) => { if (process.env.SHOTS) await p.screenshot({ path: `${process.env.SHOTS}${market}-${name}.png`, fullPage: true }) }
  const m = await start('manager'), safe = await start('safety'), w = await start('warehouse'), studio = await start('studio'), at = ((ps: Row[]) => ps.find(q => /Senopati/.test(q.name)) ?? ps[0])((await view(m, 'discovery')).places).id, lots = (await view(m, 'lots?n=1000')).items as Row[], bottle = lots.find(l => l.sku_code === 'S01')!
  const agreed = async (from: any, kind: string, subject: string, data: Row) => { const d = await act(from, 'doc.save', { kind, subject, data }); await act(from, 'doc.move', { id: d.id, rev: 1, to: 'review', reason: 'Ready' }); await act(safe, 'doc.move', { id: d.id, rev: 1, to: 'approved', reason: 'Checked' }); return d.id as string }
  const ok = await agreed(m, 'refill', bottle.sku, { market, manufacturer_ok: true, process: 'Example', safety_ok: true, location: at, evidence: ['Example'], expires: '2031-01-01' })
  let liquid = lots.find(l => l.sku_code === 'R01')
  if (!liquid) { const k = ((await view(m, 'catalogue')).items as Row[]).find(k => k.code === 'R01')!; assert.ok(k, 'a refill liquid'); const got = await act(w, 'lot.receive', { location: at, sku: k.id, code: 'LIQ-1', ownership: 'own', unit_cost: 3, expiry: '2030-01-01', good: 400, damaged: 0 }); await agreed(studio, 'lotfile', got.id, { batch: 'X', quality: 'pass', retention_sample: 'S', packaging_copy: 'P', documents: ['Example'] }); await act(safe, 'lot.release', { id: got.id, reason: 'Complete' }); liquid = { id: got.id } }
  const crew = (await view(m, 'operators')).items as Row[], who = crew.find(o => o.at.includes('*') || o.at.includes(at))!, slot = await act(m, 'slot.save', { location: at, service: 'refill', starts: Math.ceil(Date.now() / 3600000) * 3600000 + 20 * 3600000 + 420000, langs: '0,2', operator: who.id, capacity: 2 }); await act(m, 'booking.make', { slot: slot.id, name: 'Dewi Example' })
  await act(m, 'doc.save', { kind: 'refill_job', subject: 'fill', data: { sku: bottle.sku, bottle_brand: 'own', bottle_ml: 30, condition: 'good', owner_confirmed: true, source_lot: liquid.id, bottle_lot: 'B1', measured_ul: 30000, loss_ul: 0, inspection: 'pass' } })
  await m.goto(x.base + '/staff/visits?part=refills'); await m.getByRole('button', { name: 'Finish refill' }).waitFor(); assert.deepEqual(await sound(m, 'a refill to finish'), []); await shot(m, 'finish')
  await act(safe, 'lot.hold', { id: liquid.id, reason: 'Check' }); await act(safe, 'doc.move', { id: ok, rev: 1, to: 'suspended', reason: 'Supplier changed' })
  await m.reload(); await m.getByText('This liquid’s lot was stopped').waitFor(); assert.equal(await m.getByRole('button', { name: 'Finish refill' }).count(), 0); assert.deepEqual(await sound(m, 'a stopped liquid'), []); await shot(m, 'stopped')
  await m.goto(x.base + '/staff/visits'); const s = m.locator('section', { hasText: 'Dewi Example' }).last(); await s.getByText('Refill not approved').waitFor(); assert.equal(await s.getByRole('button', { name: 'Book a visitor', exact: true }).count(), 0); assert.deepEqual(await sound(m, 'the times'), []); await shot(m, 'visits')
  await m.goto(x.base + '/staff'); await m.getByText('Refill times without an approval').first().waitFor(); assert.deepEqual(await sound(m, 'the start page'), []); await shot(m, 'today')
})
