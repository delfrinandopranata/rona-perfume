// Whoever sent a request for a second person takes it back on the page of approvals.
import test, { after, before } from 'node:test'
import assert from 'node:assert/strict'
import { setLang, site, small, sound } from '../lib/screens.ts'
import type { Site } from '../lib/screens.ts'

let x: Site
before(async () => { x = await site() }); after(() => x?.close())
type Row = Record<string, any>
const send = (p: any, op: string, input: Row): Promise<Row> => p.evaluate(async ([op, input]: any) => (await fetch('/api/v1/staff/do/' + op, { method: 'POST', headers: { 'content-type': 'application/json', 'x-rona': '1', 'idempotency-key': crypto.randomUUID() }, body: JSON.stringify(input) })).json(), [op, input])
const view = (p: any, path: string): Promise<Row> => p.evaluate(async (u: string) => (await fetch('/api/v1/staff/' + u)).json(), path), shot = async (p: any, name: string) => { if (process.env.SHOTS) await p.screenshot({ path: `${process.env.SHOTS}${name}.png`, fullPage: true }) }

for (const [market, size, lang, said] of [['ID', undefined, 0, { back: 'Tarik permintaan', done: 'Permintaan ditarik. Tidak ada yang berubah.', state: 'dicabut' }], ['MY', small, 2, { back: 'Take back this request', done: 'Request taken back. Nothing was changed.', state: 'withdrawn' }]] as const) test(`[R007] ${market}: a request sent by mistake is taken back`, async () => {
  const f = await x.staff('finance', market, '/staff', size), o = await x.staff('owner', market, '/staff', size); await setLang(f, lang); await setLang(o, lang)
  const p = ((await view(f, 'prices')).items as Row[]).find(i => i.code === 'S01')!, input = { sku: p.id ?? p.sku, amount: market === 'ID' ? 90000 : 3200, reason: 'Wrong key' }, a = await send(f, 'price.set', input); assert.ok(a.pending, JSON.stringify(a)); assert.equal((await send(f, 'price.set', input)).code, 'ASKED')
  await o.goto(x.base + '/staff/approvals'); await o.locator('main tr').filter({ hasText: 'S01' }).getByRole('button').first().click(); await o.getByRole('dialog').getByRole('textbox').waitFor(); assert.equal(await o.getByRole('button', { name: said.back }).count(), 0, 'not for the person who answers')
  await f.goto(x.base + '/staff/approvals'); await f.locator('main tr').filter({ hasText: 'S01' }).getByRole('button').first().click(); const b = f.getByRole('dialog').getByRole('button', { name: said.back, exact: true }); await b.waitFor(); assert.deepEqual(await sound(f, 'my own request'), []); await shot(f, market + '-takeback')
  await b.click(); await f.getByText(said.done).first().waitFor(); await f.locator('main tr').filter({ hasText: 'S01' }).getByText(said.state, { exact: true }).first().waitFor(); assert.equal((await view(f, 'approvals')).items.find((r: Row) => r.id === a.pending).state, 'withdrawn'); assert.deepEqual(await sound(f, 'after taking it back'), []); await shot(f, market + '-takenback')
})
