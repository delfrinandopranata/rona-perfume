// An order without a delivery day: the page says so, and one step gives the day to everything that has none.
import test, { after, before } from 'node:test'
import assert from 'node:assert/strict'
import { setLang, site, small, sound } from '../lib/screens.ts'
import type { Site } from '../lib/screens.ts'

let x: Site
before(async () => { x = await site() }); after(() => x?.close())
type Row = Record<string, any>
const view = (p: any, path: string): Promise<Row> => p.evaluate(async (u: string) => (await fetch('/api/v1/staff/' + u)).json(), path)
const act = async (p: any, op: string, input: Row): Promise<Row> => { const [ok, a] = await p.evaluate(async ([op, input]: any) => { const r = await fetch('/api/v1/staff/do/' + op, { method: 'POST', headers: { 'content-type': 'application/json', 'x-rona': '1', 'idempotency-key': crypto.randomUUID() }, body: JSON.stringify(input) }); return [r.ok, await r.json()] }, [op, input]); assert.ok(ok, op + ' ' + JSON.stringify(a)); return a }

for (const [market, size, tz] of [['ID', undefined, 'Asia/Jakarta'], ['MY', small, 'Asia/Kuala_Lumpur']] as const) test(`${market}: a delivery day for an order that has none`, async () => {
  const day = (n: number) => new Date(Date.now() + n * 86400000).toLocaleDateString('en-CA', { timeZone: tz }), p = await x.staff('buyer', market, '/staff', size), { suppliers } = await view(p, 'purchasing') as { suppliers: Row[] }, s = suppliers.find(s => s.state === 'approved')!, goods = (await view(p, 'catalogue')).items as Row[], skus = [goods.find(k => k.house_id === s.house)!, goods.find(k => k.house_kind === 'own' && k.kind === 'bottle')!]
  const po = await act(p, 'po.save', { supplier: s.id, terms: '30 days', lines: [{ sku: skus[0].id, ordered: 12, min_units: 6, unit_cost: 700 }, { sku: skus[1].id, ordered: 5, unit_cost: 900, schedule: [{ day: day(3), units: 5 }] }] }), order = async () => ((await view(p, 'purchasing')).orders as Row[]).find(o => o.id === po.id)!
  for (const [lang, none, add] of [[0, 'Tanpa tanggal tiba', 'Isi tanggal tiba'], [1, 'Tanpa tarikh tiba', 'Isi tarikh tiba'], [2, 'No delivery day', 'Add delivery day']] as const) {
    await setLang(p, lang); await p.goto(x.base + '/staff/partners'); await p.locator('main').getByText(none).first().waitFor(); await p.locator('main').getByRole('button', { name: add }).first().waitFor(); assert.deepEqual(await sound(p, 'orders ' + lang), []); if (process.env.SHOTS) await p.screenshot({ path: `${process.env.SHOTS}${market}-orders-${lang}.png` })
  }
  const was = await order(), box = p.getByRole('dialog'), mine = p.locator('section', { has: p.getByRole('heading', { name: new RegExp(was.number) }) }).last()
  await mine.getByRole('button', { name: 'Add delivery day' }).click(); await box.locator('input[type=date]').fill(day(9)); assert.deepEqual(await sound(p, 'day'), []); if (process.env.SHOTS) await p.screenshot({ path: `${process.env.SHOTS}${market}-day.png` }); await box.locator('button[type=submit]').click(); await box.waitFor({ state: 'detached' }).catch(() => box.waitFor({ state: 'hidden' }))
  const is = await order(); assert.equal(is.rev, was.rev + 1); assert.equal(is.terms, '30 days'); const at = (id: string) => is.lines.find((l: Row) => l.sku === id); assert.deepEqual([at(skus[0].id).ordered, at(skus[0].id).min_units, at(skus[0].id).unit_cost, at(skus[0].id).schedule], [12, 6, 700, [{ day: day(9), units: 12, left: 12 }]]); assert.deepEqual(at(skus[1].id).schedule, [{ day: day(3), units: 5, left: 5 }], 'a day that was promised stays')
  assert.match(is.versions[0].reason + is.versions.at(-1).reason, /Add delivery day/); assert.equal(await mine.getByRole('button', { name: 'Add delivery day' }).count(), 0)
})
