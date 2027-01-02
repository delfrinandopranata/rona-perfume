// The buyer closed a purchase order, and then the supplier sends the goods after all.
import test, { after, before } from 'node:test'
import assert from 'node:assert/strict'
import { setLang, site, small, sound } from '../lib/screens.ts'
import type { Site } from '../lib/screens.ts'

let x: Site
before(async () => { x = await site() }); after(() => x?.close())
type Row = Record<string, any>
const words = ['Buka lagi pesanan', 'Buka semula pesanan', 'Open order again'] as const
const view = (p: any, path: string): Promise<Row> => p.evaluate(async (u: string) => (await fetch('/api/v1/staff/' + u)).json(), path), shot = async (p: any, name: string) => { if (process.env.SHOTS) await p.screenshot({ path: `${process.env.SHOTS}${name}.png` }) }
async function act(p: any, op: string, input: Row) { const a = await p.evaluate(async ([op, input]: any) => { const r = await fetch('/api/v1/staff/do/' + op, { method: 'POST', headers: { 'content-type': 'application/json', 'x-rona': '1', 'idempotency-key': crypto.randomUUID() }, body: JSON.stringify(input) }), got = await r.json(); return r.ok ? got : { error: got } }, [op, input]); assert.ok(!a.error, op + ' ' + JSON.stringify(a.error)); return a }
for (const [market, size, lang] of [['ID', undefined, 0], ['MY', small, 1], ['MY', small, 2]] as const) test(`${market} ${lang}: a closed order is opened again`, async () => {
  const p = await x.staff('buyer', market, '/staff', size), items = (await view(p, 'catalogue')).items as Row[], sup = ((await view(p, 'purchasing')).suppliers as Row[]).find(s => s.state === 'approved' && items.some(i => i.house_id === s.house && i.kind !== 'kit'))!, k = items.find(i => i.house_id === sup.house && i.kind !== 'kit')!; await setLang(p, lang)
  const { id } = await act(p, 'po.save', { supplier: sup.id, lines: [{ sku: k.id, ordered: 12 + lang, unit_cost: 1000, min_units: 1, schedule: [] }] }); await act(p, 'po.close', { id, reason: 'No more comes' })
  const number = (await view(p, 'purchasing')).orders.find((o: Row) => o.id === id).number; await p.goto(x.base + '/staff/partners'); await p.locator('main details:not(details details) > summary').last().click(); const go = p.getByRole('button', { name: words[lang], exact: true }).first(), d = p.locator('dialog[open]').last(); await go.scrollIntoViewIfNeeded(); assert.deepEqual(await sound(p, 'the closed orders'), []); await shot(p, `reo-${lang}-a`)
  await go.click(); await d.getByText(new RegExp(number)).waitFor(); await d.getByRole('textbox').first().fill('The rest comes after all'); assert.deepEqual(await sound(p, 'the form'), []); await shot(p, `reo-${lang}-b`)
  const r = p.waitForResponse((r: any) => r.url().includes('/do/po.reopen')); await d.locator('button[type=submit]').click(); assert.equal((await r).status(), 200); await d.waitFor({ state: 'detached' }); assert.equal((await view(p, 'purchasing')).orders.find((o: Row) => o.id === id).state, 'open')
})
