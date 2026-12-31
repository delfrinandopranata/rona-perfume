// A refill names the store that has the bottle: who works in two stores chooses it, a store sees only its own.
import test, { after, before } from 'node:test'
import assert from 'node:assert/strict'
import { setLang, site, small, sound } from '../lib/screens.ts'
import type { Site } from '../lib/screens.ts'

let x: Site
before(async () => { x = await site() }); after(() => x?.close())
type Row = Record<string, any>
const act = async (p: any, op: string, input: Row): Promise<Row> => { const a = await p.evaluate(async ([op, input]: any) => { const r = await fetch('/api/v1/staff/do/' + op, { method: 'POST', headers: { 'content-type': 'application/json', 'x-rona': '1', 'idempotency-key': crypto.randomUUID() }, body: JSON.stringify(input) }), got = await r.json(); return r.ok ? got : { error: got } }, [op, input]); assert.ok(!a.error, op + ' ' + JSON.stringify(a.error)); return a }
const view = (p: any, path: string): Promise<Row> => p.evaluate(async (u: string) => (await fetch('/api/v1/staff/' + u)).json(), path), shot = async (p: any, name: string) => { if (process.env.SHOTS) await p.screenshot({ path: `${process.env.SHOTS}${name}.png`, fullPage: true }) }

for (const [market, size, lang] of [['ID', undefined, 0], ['MY', small, 1], ['ID', small, 2]] as const) test(`[R103] ${market} ${lang}: a refill record names its store`, async () => {
  const w = await x.staff('warehouse', market, '/staff', size), m = await x.staff('manager', market, '/staff', size); await setLang(w, lang); await setLang(m, lang)
  const range = (await view(w, 'catalogue')).items as Row[], bottle = range.find(k => k.code === 'S01')!, liquid = range.find(k => k.code === 'R01')!, own = (await view(m, 'me')).grants[0].location, places = (await view(w, 'organisation')).locations as Row[], here = places.find(l => l.id === own)!, other = places.find(l => l.id !== own)!
  const lot = await act(w, 'lot.receive', { location: own, sku: liquid.id, code: 'LIQ-' + lang, ownership: 'own', unit_cost: 3, expiry: '2030-01-01', good: 100, damaged: 0 })
  const put = (location: string, bottle_lot: string) => act(w, 'doc.save', { kind: 'refill_job', data: { location, sku: bottle.id, bottle_brand: 'own', bottle_ml: 30, condition: 'good', owner_confirmed: true, source_lot: lot.id, bottle_lot, measured_ul: 30000, loss_ul: 0, inspection: 'pass' } })
  await put(own, 'HERE-' + lang); await put(other.id, 'THERE-' + lang)
  // Somebody of two stores sees both, with the store beside each, and says where a new bottle is.
  const o = await x.staff('owner', market, '/staff'), person = (await view(await x.staff('adviser', market, '/staff'), 'me')).staff; await act(o, 'staff.grants', { id: person, grants: ['adviser@' + own, 'adviser@' + other.id], reason: 'Two stores' })
  const a = await x.staff('adviser', market, '/staff', size); await setLang(a, lang); await a.goto(x.base + '/staff/visits?part=refills'); await a.getByText('THERE-' + lang).first().waitFor(); assert.match(await a.locator('main').innerText(), new RegExp(other.name)); assert.deepEqual(await sound(a, 'refills of two stores'), []); await shot(a, `${market}${lang}-refills`)
  await a.getByRole('button', { name: ['Berkas baru', 'Rekod baharu', 'New record'][lang]!, exact: true }).click(); const place = a.getByRole('dialog').getByRole('combobox').first(); assert.match(await place.innerText(), new RegExp(here.name)); assert.deepEqual(await sound(a, 'a new refill'), []); await shot(a, `${market}${lang}-newrefill`)
  await m.goto(x.base + '/staff/visits?part=refills'); await m.getByText('HERE-' + lang).first().waitFor(); assert.equal(await m.getByText('THERE-' + lang).count(), 0, 'the bottle of another store')
  await m.getByRole('button', { name: ['Berkas baru', 'Rekod baharu', 'New record'][lang]!, exact: true }).click(); assert.ok(!(await m.getByRole('dialog').innerText()).includes(other.name)); await shot(m, `${market}${lang}-ownrefill`)
})
