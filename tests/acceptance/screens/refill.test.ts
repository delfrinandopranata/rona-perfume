// A refilled bottle in a recall: its owner's order, and a finished record without a way to rewrite it, on a laptop and a phone.
import test, { after, before } from 'node:test'
import assert from 'node:assert/strict'
import { setLang, site, small, sound } from '../lib/screens.ts'
import type { Site } from '../lib/screens.ts'

let x: Site
before(async () => { x = await site() }); after(() => x?.close())
type Row = Record<string, any>
const shot = async (p: any, name: string) => { if (process.env.SHOTS) await p.screenshot({ path: `${process.env.SHOTS}${name}.png`, fullPage: true }) }
const act = async (p: any, op: string, input: Row): Promise<Row> => { const a = await p.evaluate(async ([op, input]: any) => { const r = await fetch('/api/v1/staff/do/' + op, { method: 'POST', headers: { 'content-type': 'application/json', 'x-rona': '1', 'idempotency-key': crypto.randomUUID() }, body: JSON.stringify(input) }), got = await r.json(); return r.ok ? got : { error: got } }, [op, input]); assert.ok(!a.error, op + ' ' + JSON.stringify(a.error)); return a }
const view = (p: any, path: string): Promise<Row> => p.evaluate(async (u: string) => (await fetch('/api/v1/staff/' + u)).json(), path)

for (const [market, size] of [['ID', undefined], ['MY', small]] as const) test(`[R091 R103] ${market}: a recall leads from a refilled bottle to the order of its owner`, async () => {
  const m = await x.staff('manager', market, '/staff', size), s = await x.staff('safety', market, '/staff', size), w = await x.staff('warehouse', market, '/staff'), studio = await x.staff('studio', market, '/staff'); await setLang(m, 2); await setLang(s, 2)
  const agreed = async (p: any, kind: string, subject: string, data: Row) => { const d = await act(p, 'doc.save', { kind, subject, data }); await act(p, 'doc.move', { id: d.id, rev: 1, to: 'review', reason: 'Ready' }); await act(s, 'doc.move', { id: d.id, rev: 1, to: 'approved', reason: 'Read' }) }
  const range = (await view(m, 'catalogue')).items as Row[], bottle = range.find(k => k.code === 'S01')!, liquid = range.find(k => k.code === 'R01')!, at = (await view(m, 'me')).grants[0].location
  const till = await x.staff('cashier', market, '/staff'), sh = await act(till, 'shift.open', { till: (await view(till, 'till')).tills[0].id, float: 1000000 }), lines = [{ sku: bottle.id, qty: 1 }], price = (await view(till, 'price?lines=' + encodeURIComponent(JSON.stringify(lines)))).total, sold = await act(till, 'pos.sale', { shift: sh.id, lines, expect: price, tenders: [{ kind: 'cash', amount: price }] }), order = ((await view(m, 'orders')).items as Row[]).find(o => o.id === sold.id)!
  await agreed(m, 'refill', bottle.id, { market, manufacturer_ok: true, process: 'Example', safety_ok: true, location: at, evidence: ['Example'], expires: '2031-01-01' })
  const lot = await act(w, 'lot.receive', { location: at, sku: liquid.id, code: 'LIQ-9', ownership: 'own', unit_cost: 3, expiry: '2030-01-01', good: 400, damaged: 0 }); await agreed(studio, 'lotfile', lot.id, { batch: 'X', quality: 'pass', retention_sample: 'S', packaging_copy: 'P', documents: ['Example'] }); await act(s, 'lot.release', { id: lot.id, reason: 'Complete' })
  const fill = async (bottle_lot: string, more: Row = {}) => { const d = await act(m, 'doc.save', { kind: 'refill_job', data: { sku: bottle.id, bottle_brand: 'own', bottle_ml: 30, condition: 'good', owner_confirmed: true, source_lot: lot.id, bottle_lot, measured_ul: 30000, loss_ul: 0, inspection: 'pass', ...more } }); await act(m, 'refill.finish', { job: d.id, rev: 1, location: at, pass: true, reason: 'Inspected' }) }
  assert.ok(order, 'an order to name'); await fill('ENG-7', { receipt: order.number }); await fill('ENG-8')
  await m.goto(x.base + '/staff/visits?part=refills'); await m.locator('main tbody tr, main li').filter({ hasText: 'Pagi 30 ml' }).first().getByRole('button').first().click(); const d = m.locator('dialog[open]').last(); await d.getByText('Number on the bottle').waitFor(); assert.equal(await d.getByRole('button', { name: /^Edit/ }).count(), 0); assert.deepEqual(await sound(m, 'a finished refill'), []); await shot(m, market + '-refill')
  const r = await act(s, 'recall.open', { lot: lot.id, reason: 'Wrong oil' }); await s.goto(x.base + '/staff/recalls/' + r.id); await s.getByText('ENG-7').waitFor(); await s.getByText('Owner not recorded').waitFor(); assert(!/dc_/.test(await s.locator('main').innerText())); assert.deepEqual(await sound(s, 'the recall'), []); await shot(s, market + '-recall')
  assert.equal(await s.getByRole('link', { name: 'Owner: order ' + order.number }).getAttribute('href'), '/staff/orders/' + order.id)
  // The recalled liquid can't be poured any more, so what the two refills used up has to be bought again.
  const b = await x.staff('buyer', market, '/staff', size); await setLang(b, market === 'ID' ? 0 : 2); await b.goto(x.base + '/staff/transfers?part=reorder'); const row = b.getByRole('row').filter({ hasText: 'R01' }), named = market === 'ID' ? 'Pagi 1 ml isi ulang' : 'Pagi 1 ml refill'
  await row.first().getByText('60 × ' + named).waitFor(); assert.match(await row.last().innerText(), new RegExp(named + ' · R01')); assert.deepEqual(await sound(b, 'what to buy with liquid'), []); await shot(b, market + '-liquid')
})
