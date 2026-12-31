// A shopper whose bag was filled before tax stopped the sale reads why it can't be ordered, keeps the bag, and is not led to the checkout again.
import test, { after, before } from 'node:test'
import assert from 'node:assert/strict'
import { site, small, sound } from '../lib/screens.ts'
import type { Site } from '../lib/screens.ts'

let x: Site
before(async () => { x = await site() }); after(() => x?.close())
type Row = Record<string, any>
const act = async (p: any, op: string, input: Row): Promise<Row> => { const a = await p.evaluate(async ([op, input]: any) => { const r = await fetch('/api/v1/staff/do/' + op, { method: 'POST', headers: { 'content-type': 'application/json', 'x-rona': '1', 'idempotency-key': crypto.randomUUID() }, body: JSON.stringify(input) }), got = await r.json(); return r.ok ? got : { error: got } }, [op, input]); assert.ok(!a.error, op + ' ' + JSON.stringify(a.error)); return a }
const today = () => new Date(Date.now() + 7 * 3600000).toISOString().slice(0, 10), shot = async (p: any, name: string) => { if (process.env.SHOTS) await p.screenshot({ path: `${process.env.SHOTS}${name}.png` }) }

for (const [m, size] of [['id', undefined], ['my', small]] as const) test(`[R043] ${m}: a bag filled before tax stopped the sale is kept, and says why it can't be ordered`, async () => {
  const f = await x.staff('finance', m.toUpperCase(), '/staff'), p = await x.page(size ?? {}); await p.goto(`${x.base}/${m}/en/scent/pagi`); await p.locator('main h1').first().waitFor()
  const stores = p.locator('main select').first(), add = p.getByRole('button', { name: 'Add to bag' }).first(); for (const o of await stores.locator('option').allInnerTexts()) { await stores.selectOption({ label: o }); if (await add.isEnabled()) break } await add.click()
  await p.goto(`${x.base}/${m}/en/bag`); const on = p.locator('main a[href$="/checkout"]').first(); await on.waitFor()
  const d = await act(f, 'doc.save', { kind: 'tax', subject: 'cosmetic', data: { tax_class: 'cosmetic', label: 'Next rate', rate_bp: 1200, inclusive: true, starts: today(), invoice: 'Example', evidence: ['Example'] } })
  await on.click(); await p.getByText('One product in your bag cannot be ordered at the moment.', { exact: false }).first().waitFor(); assert.deepEqual(await sound(p, 'checkout while tax stops the sale'), []); await shot(p, m + '-taxcheckout')
  await p.goto(`${x.base}/${m}/en/bag`); await p.getByText('Ordering is paused. Your bag is kept.').waitFor(); assert.match(await p.locator('main').innerText(), /Pagi/); assert.equal(await p.locator('main a[href$="/checkout"]').count(), 0); assert.deepEqual(await sound(p, 'a bag while ordering is paused'), []); await shot(p, m + '-taxbag')
  // Once the new rule is given up, the same bag can be ordered.
  await act(f, 'doc.move', { id: d.id, rev: 1, to: 'retired', reason: 'Wrong day' }); await p.reload(); await p.locator('main a[href$="/checkout"]').first().waitFor()
})
